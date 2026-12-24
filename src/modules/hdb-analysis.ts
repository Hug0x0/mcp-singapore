import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { addTool } from '../tools.js';
import { ApiError } from '../http.js';
import { datasetBuffer } from '../exports.js';
import { csvRows } from '../dataset-rows.js';
import { parseNumber, quantile } from '../data-utils.js';
import { metadata, queryDataset } from '../clients/datagov.js';
import { queryShape } from './catalog.js';
import type { Row } from '../types.js';

export interface HdbFilters { towns: string[]; flat_type?: string; from_month: string; to_month: string; group_by?: 'interval' | 'year' }

/** Official resale files. Their month ranges do not overlap, so no transaction is counted twice. */
export const hdbSources = [
  { period: '1990-1999', dataset_id: 'd_ebc5ab87086db484f88045b47411ebc5', from: '1990-01', to: '1999-12', date_basis: 'approval' },
  { period: '2000-2012', dataset_id: 'd_43f493c6c50d54243cc1eab0df142d6a', from: '2000-01', to: '2012-02', date_basis: 'approval' },
  { period: '2012-2014', dataset_id: 'd_2d5ff9ea31397b66239f245f57751537', from: '2012-03', to: '2014-12', date_basis: 'registration' },
  { period: '2015-2016', dataset_id: 'd_ea9ed51da2787afaf8e51f827c304208', from: '2015-01', to: '2016-12', date_basis: 'registration' },
  { period: '2017-present', dataset_id: 'd_8b84c4ee58e3cfc0ece0d773c8ca6abc', from: '2017-01', to: '9999-12', date_basis: 'registration' },
] as const;
export function planHdbSources(from: string, to: string) { return hdbSources.filter(source => source.from <= to && source.to >= from); }

const hdbColumns = ['month', 'town', 'flat_type', 'floor_area_sqm', 'resale_price'] as const;

// Older files write "MULTI GENERATION", newer ones "MULTI-GENERATION".
const flatType = (value: unknown) => String(value).toUpperCase().replace(/-/g, ' ').trim();

export async function analyseHdb(rows: AsyncIterable<Row>, filters: HdbFilters) {
  if (filters.from_month > filters.to_month) throw new ApiError('from_month must not be after to_month', 400, undefined, 'INVALID_ARGUMENT');
  const towns = new Set(filters.towns.map(t => t.toUpperCase()));
  const wantedType = filters.flat_type ? flatType(filters.flat_type) : undefined;
  const groups = new Map<string, { town: string; flat_type: string; year?: string; prices: number[]; sqm: number[]; matched: number; invalid_price: number; invalid_area: number }>();
  let scanned = 0;
  for await (const row of rows) {
    scanned++;
    const town = String(row.town).toUpperCase(), type = flatType(row.flat_type), month = String(row.month);
    if (!towns.has(town) || wantedType && type !== wantedType || month < filters.from_month || month > filters.to_month) continue;
    const year = filters.group_by === 'year' ? month.slice(0, 4) : undefined;
    const key = `${town}|${type}|${year ?? ''}`;
    let group = groups.get(key);
    if (!group) { group = { town, flat_type: type, year, prices: [], sqm: [], matched: 0, invalid_price: 0, invalid_area: 0 }; groups.set(key, group); }
    group.matched++;
    const price = parseNumber(row.resale_price), area = parseNumber(row.floor_area_sqm);
    if (price === null || price < 0) { group.invalid_price++; continue; }
    group.prices.push(price);
    if (area === null || area <= 0) group.invalid_area++; else group.sqm.push(price / area);
  }
  const result = [...groups.values()].sort((a, b) => a.town.localeCompare(b.town) || a.flat_type.localeCompare(b.flat_type) || (a.year ?? '').localeCompare(b.year ?? '')).map(g => {
    g.prices.sort((a, b) => a - b); g.sqm.sort((a, b) => a - b);
    return { town: g.town, flat_type: g.flat_type, ...(g.year ? { year: g.year } : {}), matched_transactions: g.matched, valid_prices: g.prices.length, excluded_invalid_price: g.invalid_price, excluded_invalid_area_for_sqm: g.invalid_area, median_price_sgd: quantile(g.prices, 0.5), q1_price_sgd: quantile(g.prices, 0.25), q3_price_sgd: quantile(g.prices, 0.75), median_price_per_sqm_sgd: quantile(g.sqm, 0.5), valid_price_per_sqm: g.sqm.length };
  });
  return { groups: result, rows_scanned: scanned, complete: true, currency: 'SGD', filters, method: `Full exported CSV scan; groups separated by town and flat type${filters.group_by === 'year' ? ' and calendar year' : ''}; linear-interpolated sample quantiles; no inflation or quality adjustment.` };
}

const month = z.string().regex(/^\d{4}-(?:0[1-9]|1[0-2])$/);
const historical = hdbSources.slice(0, -1);

export function registerHdbAnalysis(server: McpServer) {
  addTool(server, 'singapore_compare_hdb_prices', 'Compare HDB resale prices across towns over any month interval since January 1990, using entire official CSV exports (64 MiB maximum each). Set group_by to "year" for a price history. Selects the right official files for the interval; long intervals read several and take longer. Does not extrapolate from a Datastore page. Exports may still be processing: retry on EXPORT_PENDING.', {
    towns: z.array(z.string().min(1).max(80)).min(1).max(5), flat_type: z.string().max(30).optional(), from_month: month, to_month: month, group_by: z.enum(['interval', 'year']).default('interval'),
  }, async (filters) => {
    if (filters.from_month > filters.to_month) throw new ApiError('Invalid month interval', 400, undefined, 'INVALID_ARGUMENT');
    const plan = planHdbSources(filters.from_month, filters.to_month);
    if (!plan.length) throw new ApiError('HDB resale records start in 1990-01', 400, undefined, 'INVALID_ARGUMENT');
    const sources: Row[] = []; const warnings = new Set<string>();
    // Read one file while the next one downloads: a full history needs five exports.
    const load = (index: number) => { const buffer = plan[index] ? datasetBuffer(plan[index].dataset_id) : undefined; buffer?.catch(() => undefined); return buffer; };
    async function* rows() {
      let next = load(0);
      for (const [index, source] of plan.entries()) {
        const current = next!;
        next = load(index + 1);
        const meta = await metadata(source.dataset_id);
        sources.push({ dataset_id: source.dataset_id, dataset_url: `https://data.gov.sg/datasets/${source.dataset_id}/view`, date_basis: source.date_basis, source_updated_at: meta.data.lastUpdatedAt, coverage_start: meta.data.coverageStart, coverage_end: meta.data.coverageEnd });
        if (source.to === '9999-12') for (const warning of meta.warnings) warnings.add(warning);
        for await (const row of csvRows(await current, hdbColumns)) if (String(row.month) >= source.from && String(row.month) <= source.to) yield row;
      }
    }
    const data = await analyseHdb(rows(), filters);
    if (filters.from_month < '1990-01') warnings.add('No official records before 1990-01; earlier months are not covered.');
    if (new Set(plan.map(s => s.date_basis)).size > 1) warnings.add('Months before 2012-03 use the approval date and later months the registration date.');
    warnings.add('Descriptive comparison: flat age, floor and other attributes differ. These aggregates are not property valuations.');
    const latest = sources.at(-1)!;
    return { source_url: String(latest.dataset_url), data, metadata: { source_updated_at: latest.source_updated_at, coverage_start: sources[0].coverage_start, coverage_end: latest.coverage_end, sources }, warnings: [...warnings] };
  });
  const { dataset_id: unused, ...shape } = queryShape;
  addTool(server, 'singapore_query_hdb_resale_history', 'Query individual HDB resale transactions from 1990 to 2016, one official file per period. For 2017 onwards use query_hdb_resale; for medians or a price history use compare_hdb_prices. remaining_lease exists only in 2015-2016. Newest rows first by default.', {
    period: z.enum(historical.map(s => s.period) as [string, ...string[]]).describe('2000-2012 ends in February 2012; 2012-2014 starts in March 2012'), ...shape,
  }, async ({ period, ...args }) => {
    const source = historical.find(s => s.period === period)!;
    const result = await queryDataset({ ...args, dataset_id: source.dataset_id, sort: args.sort ?? 'month desc' });
    return { ...result, metadata: { ...result.metadata, date_basis: source.date_basis }, warnings: ['Historical transactions: do not present these prices as current.'] };
  });
}
