import { readFile } from 'node:fs/promises';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { addTool, normalize } from '../tools.js';
import { metadata, queryDataset, snapshot } from '../clients/datagov.js';
import { queryShape } from './catalog.js';
import { queryGeoJson } from './geojson-query.js';
import { periodBounds, periodKey } from '../periods.js';
import { ApiError } from '../http.js';
import type { Dataset } from '../types.js';

/**
 * layout "periods_as_columns": one row per series and one column per period.
 * default_sort: order used when the caller gives none, so the newest rows come first.
 */
export interface CuratedDataset extends Dataset {
  key: string; topic: string; layout?: 'periods_as_columns'; default_sort?: string; default_fields?: string[]; hint?: string;
}
export const curated: CuratedDataset[] = JSON.parse(await readFile(new URL('../../data/curated.json', import.meta.url), 'utf8'));
const topicAliases:Record<string,string>={property:'housing',business:'economy',jobs:'employment',healthcare:'health',travel:'tourism',maps:'geography'};
export function resolveTopic(topic?:string){if(!topic)return undefined;const value=topicAliases[normalize(topic)]??normalize(topic);if(!curated.some(d=>d.topic===value))throw new ApiError('Unknown topic; consult singapore://topics or omit topic for the list',400,undefined,'INVALID_ARGUMENT');return value;}

/** Keeps label columns and the newest period columns, so a table with hundreds of months stays readable. */
export function selectPeriods(names: string[], latest: number, from?: string, to?: string) {
  const { lower, upper } = periodBounds(from, to);
  const labels = names.filter(name => name !== '_id' && periodKey(name) === null);
  const periods = names.flatMap(name => { const key = periodKey(name); return key === null ? [] : [{ name, key }]; }).sort((a, b) => b.key - a.key);
  // An upper bound given as a year or a quarter includes every period inside it.
  const span = !to ? 0 : /^\s*\d{4}\s*$/.test(to) ? 11 : /q/i.test(to) ? 2 : 0;
  const matching = periods.filter(p => (lower === null || p.key >= lower) && (upper === null || p.key <= upper + span));
  const chosen = matching.slice(0, latest);
  return {
    fields: [...labels, ...chosen.map(p => p.name)],
    periods: { returned: chosen.length, matching: matching.length, omitted: matching.length - chosen.length, first_available: periods.at(-1)?.name ?? null, last_available: periods[0]?.name ?? null },
  };
}

export function historicalWarning(coverageEnd: unknown, now = Date.now()): string[] {
  const end = typeof coverageEnd === 'string' ? Date.parse(coverageEnd) : NaN;
  return now - end > 2 * 365 * 86400000 ? [`Historical series: observations end on ${String(coverageEnd).slice(0, 10)}. Do not present them as current.`] : [];
}

const periodShape = {
  latest_periods: z.number().int().min(1).max(48).default(12).describe('Newest period columns to return'),
  from_period: z.string().max(20).optional().describe('YYYY, YYYY Qn or YYYY-MM'),
  to_period: z.string().max(20).optional(),
};

export function registerCurated(server: McpServer) {
  addTool(server, 'singapore_list_curated_datasets', 'Browse curated datasets and tool names by topic. Includes coverage dates: some series are historical. The full catalog is searchable separately.', { topic: z.string().max(100).optional() }, ({ topic }) => ({ source_url: snapshot.source, catalog_snapshot_at: snapshot.retrieved_at, data: curated.filter(d => !topic || d.topic===resolveTopic(topic)).map(d => ({ ...d, tool: `singapore_query_${d.key}` })) }));
  const { dataset_id: unused, ...shape } = queryShape;
  for (const dataset of curated) {
    const { dataset_id, layout, default_sort, default_fields, hint, ...catalogEntry } = dataset;
    const catalog_metadata = { ...catalogEntry, dataset_id };
    const name = `singapore_query_${dataset.key}`;
    const intro = `Query ${dataset.title} (${dataset.agency}). Topic: ${dataset.topic}.${hint ? ` ${hint}` : ''}`;
    if (layout === 'periods_as_columns') {
      addTool(server, name, `${intro} One row per series, one column per period: returns the newest periods unless a range or explicit fields are given. Row labels can start with spaces that show hierarchy, so match them with q (e.g. {"DataSeries":"Food"}) rather than filters.`, { ...shape, ...periodShape }, async ({ latest_periods, from_period, to_period, ...args }) => {
        const meta = await metadata(dataset_id);
        const selection = args.fields ? undefined : selectPeriods(meta.data.fields.map(f => f.name), latest_periods, from_period, to_period);
        const result = await queryDataset({ ...args, dataset_id, fields: args.fields ?? selection!.fields });
        return { ...result, data: { ...result.data, ...(selection ? { periods: selection.periods } : {}) }, catalog_metadata, warnings: [...result.warnings, ...historicalWarning(result.metadata.coverage_end), ...(selection && !selection.periods.returned ? ['No period column matches the requested range.'] : [])] };
      });
      continue;
    }
    addTool(server, name, `${intro} Inspect dataset ${dataset_id} first for filter fields. Supports exact filters, column text search, fields, sort and pagination.${default_sort ? ' Newest rows first by default.' : ''} Returns source coverage from the bundled catalog; fetch metadata for current coverage.`, shape, async (args) => {
      const params = { ...args, dataset_id, sort: args.sort ?? default_sort };
      const result = dataset.format === 'GEOJSON' ? await queryGeoJson(params, default_fields) : await queryDataset(params);
      return { ...result, catalog_metadata, warnings: [...result.warnings, ...historicalWarning(result.metadata.coverage_end)] };
    });
  }
}
