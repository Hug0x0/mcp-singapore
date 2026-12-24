import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { addTool } from '../tools.js';
import { ApiError } from '../errors.js';
import { datasetBuffer } from '../exports.js';
import { queryDataset } from '../clients/datagov.js';
import type { Query } from '../clients/datagov.js';
import { parseNumber, quantile } from '../data-utils.js';
import { periodKey } from '../periods.js';
import { distanceKm } from './transport.js';
import { geoPoints } from './nearby.js';
import type { Row } from '../types.js';

export const relocationDatasets = {
  rents: 'd_c9f57187485a850908655db0e8cfe651',
  income: 'd_9cd9c40f22a4e45cac8f8b9d895fd5ce',
  spending: 'd_7a24e1f85969c45ad68a89f7acf4e7a8',
  electricity: 'd_61eac3cdb086814af485dcc682b75ae9',
  water: 'd_f979ebe9adca8ac412a60d3f59b40f98',
  fares: 'd_2ca29f673b89e0cfddbb7c74516fa4d3',
  stations: 'd_b39d3a0871985372d7e1637193335da5',
  schools: 'd_688b934f82c1059ed0a6993d2a829089',
} as const;

/** One MRT station stands for each HDB town, and MOE names some areas differently. Tengah has no open station yet. */
export const towns: Record<string, { station: string | null; school_areas: string[] }> = {
  'ANG MO KIO': { station: 'ANG MO KIO', school_areas: ['ANG MO KIO'] },
  BEDOK: { station: 'BEDOK', school_areas: ['BEDOK'] },
  BISHAN: { station: 'BISHAN', school_areas: ['BISHAN'] },
  'BUKIT BATOK': { station: 'BUKIT BATOK', school_areas: ['BUKIT BATOK'] },
  'BUKIT MERAH': { station: 'REDHILL', school_areas: ['BUKIT MERAH'] },
  'BUKIT PANJANG': { station: 'BUKIT PANJANG', school_areas: ['BUKIT PANJANG'] },
  'BUKIT TIMAH': { station: 'BEAUTY WORLD', school_areas: ['BUKIT TIMAH'] },
  CENTRAL: { station: 'CHINATOWN', school_areas: ['CENTRAL'] },
  'CHOA CHU KANG': { station: 'CHOA CHU KANG', school_areas: ['CHOA CHU KANG'] },
  CLEMENTI: { station: 'CLEMENTI', school_areas: ['CLEMENTI'] },
  GEYLANG: { station: 'ALJUNIED', school_areas: ['GEYLANG'] },
  HOUGANG: { station: 'HOUGANG', school_areas: ['HOUGANG'] },
  'JURONG EAST': { station: 'JURONG EAST', school_areas: ['JURONG EAST'] },
  'JURONG WEST': { station: 'BOON LAY', school_areas: ['JURONG WEST'] },
  'KALLANG/WHAMPOA': { station: 'BOON KENG', school_areas: ['KALLANG', 'NOVENA'] },
  'MARINE PARADE': { station: 'MARINE PARADE', school_areas: ['MARINE PARADE'] },
  'PASIR RIS': { station: 'PASIR RIS', school_areas: ['PASIR RIS'] },
  PUNGGOL: { station: 'PUNGGOL', school_areas: ['PUNGGOL'] },
  QUEENSTOWN: { station: 'QUEENSTOWN', school_areas: ['QUEENSTOWN'] },
  SEMBAWANG: { station: 'SEMBAWANG', school_areas: ['SEMBAWANG'] },
  SENGKANG: { station: 'SENGKANG', school_areas: ['SENG KANG'] },
  SERANGOON: { station: 'SERANGOON', school_areas: ['SERANGOON'] },
  TAMPINES: { station: 'TAMPINES', school_areas: ['TAMPINES'] },
  TENGAH: { station: null, school_areas: ['TENGAH'] },
  'TOA PAYOH': { station: 'TOA PAYOH', school_areas: ['TOA PAYOH'] },
  WOODLANDS: { station: 'WOODLANDS', school_areas: ['WOODLANDS'] },
  YISHUN: { station: 'YISHUN', school_areas: ['YISHUN'] },
};

const LOW_SAMPLE = 10;
const SOFT_LIMIT_MS = 35000; // Many MCP clients give up after 60 seconds: answer with what is known before that.
const REFERENCE_TTL_MS = 3600000; // Tariffs, surveys and school lists change monthly at most.
const RENT_ROWS = 5000; // Largest page the provider accepts; it holds four full months of the most common flat type.
const round = (value: number, digits = 0) => { const f = 10 ** digits; return Math.round(value * f) / f; };
const invalidResponse = (message: string) => new ApiError(message, undefined, undefined, 'INVALID_RESPONSE');
const invalidArgument = (message: string) => new ApiError(message, 400, undefined, 'INVALID_ARGUMENT');

/** Rows arrive newest first. A month cut by the page limit is dropped, so every month kept is complete. */
export function rentsByTown(rows: Row[], total: number, months: number, maxRent?: number) {
  const present = [...new Set(rows.map(row => String(row.rent_approval_date)))].filter(value => /^\d{4}-\d{2}$/.test(value)).sort().reverse();
  const complete = rows.length < total ? present.slice(0, -1) : present;
  const used = complete.slice(0, months);
  if (!used.length) throw invalidResponse('No complete month of rental approvals was returned');
  const groups = new Map<string, number[]>();
  let invalid = 0;
  for (const row of rows) {
    if (!used.includes(String(row.rent_approval_date))) continue;
    const rent = parseNumber(row.monthly_rent);
    if (rent === null || rent <= 0) { invalid++; continue; }
    const town = String(row.town).toUpperCase().trim();
    const list = groups.get(town);
    if (list) list.push(rent); else groups.set(town, [rent]);
  }
  const result = [...groups].map(([town, rents]) => {
    rents.sort((a, b) => a - b);
    return {
      town, median_rent_sgd: quantile(rents, 0.5)!, q1_rent_sgd: quantile(rents, 0.25)!, q3_rent_sgd: quantile(rents, 0.75)!, approvals: rents.length, low_sample: rents.length < LOW_SAMPLE,
      ...(maxRent === undefined ? {} : { share_within_max_rent_percent: round(rents.filter(rent => rent <= maxRent).length / rents.length * 100) }),
    };
  });
  return { towns: result, months: used.reverse(), invalid_rents: invalid };
}

/** Averages the exits of each station. */
export function stationPoints(body: unknown) {
  const exits = new Map<string, { latitude: number; longitude: number }[]>();
  for (const point of geoPoints(body)) {
    const name = String((point.properties as Row).STATION_NA ?? '').toUpperCase().replace(/ (?:MRT|LRT) STATION$/, '').trim();
    if (!name) continue;
    const list = exits.get(name) ?? [];
    list.push({ latitude: Number(point.latitude), longitude: Number(point.longitude) });
    exits.set(name, list);
  }
  const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
  return new Map([...exits].map(([name, list]) => [name, { latitude: mean(list.map(p => p.latitude)), longitude: mean(list.map(p => p.longitude)) }]));
}

export function findStation(points: Map<string, { latitude: number; longitude: number }>, name: string) {
  const wanted = name.toUpperCase().replace(/\s+(?:(?:MRT|LRT)(?:\s+STATION)?|STATION)$/, '').trim();
  const point = points.get(wanted);
  if (point) return { name: wanted, ...point };
  const close = [...points.keys()].filter(key => key.includes(wanted) || wanted.includes(key)).slice(0, 5);
  throw invalidArgument(`Unknown MRT or LRT station: ${wanted.slice(0, 60)}.${close.length ? ` Did you mean ${close.join(', ')}?` : ' Use the official English station name.'}`);
}

/** Adult card fare for a distance, outside the cheaper weekday period before 7.45am. */
export function adultFare(rows: Row[], km: number): number {
  const bands = rows.filter(row => row.fare_type === 'Adult card fare' && row.applicable_time === 'All other timings').map(row => {
    const text = String(row.distance), numbers = text.match(/\d+(?:\.\d+)?/g) ?? [];
    return { upper: /^over/i.test(text) ? Infinity : Number(numbers.at(-1)), cents: parseNumber(row.fare_per_ride) };
  }).sort((a, b) => a.upper - b.upper);
  const band = bands.find(entry => round(km, 1) <= entry.upper);
  if (!band || band.cents === null || bands.at(-1)!.upper !== Infinity || bands.some(entry => Number.isNaN(entry.upper))) throw invalidResponse('Unexpected MRT fare table');
  return band.cents / 100;
}

const levels = { primary: /PRIMARY|\(P1/, secondary: /SECONDARY|\(S1/, junior_college: /JUNIOR COLLEGE|JC|CENTRALISED/ } as const;
export function schoolsByArea(rows: Row[], level: keyof typeof levels) {
  const counts = new Map<string, number>();
  for (const row of rows) if (levels[level].test(String(row.mainlevel_code))) counts.set(String(row.dgp_code), (counts.get(String(row.dgp_code)) ?? 0) + 1);
  return counts;
}

/** Newest non-missing value of a row whose columns are periods. */
export function latestPeriod(rows: Row[], series: string): { period: string; value: number } {
  const row = rows.find(entry => String(entry.DataSeries).trim() === series);
  const found = Object.entries(row ?? {}).map(([period, value]) => ({ period, key: periodKey(period), value: parseNumber(value) })).filter((entry): entry is { period: string; key: number; value: number } => entry.key !== null && entry.value !== null).sort((a, b) => b.key - a.key)[0];
  if (!found) throw invalidResponse(`Series not found: ${series}`);
  return { period: found.period, value: found.value };
}

const flatTypes = ['1-ROOM', '2-ROOM', '3-ROOM', '4-ROOM', '5-ROOM', 'EXECUTIVE'] as const;
const interrupted = new Set(['CANCELLED', 'OPERATION_TIMEOUT', 'INVALID_ARGUMENT']);

export function registerRelocation(server: McpServer) {
  addTool(server, 'singapore_plan_relocation', 'Compare Singapore towns for someone moving there, in one call: recent HDB whole-flat rents by town, share of income, straight-line distance and lowest standard MRT fare to a workplace, school counts, typical resident income, household spending and utility tariffs. Uses official data only. Covers HDB flats, not condominiums or room rentals, and does not decide visa, HDB rental or school eligibility.', {
    flat_type: z.enum(flatTypes).default('4-ROOM').describe('HDB flat type; a 4-ROOM flat has three bedrooms and a living room'),
    gross_monthly_income_sgd: z.number().positive().max(1000000).optional().describe('Gross monthly household income, to compute the rent share'),
    max_rent_sgd: z.number().positive().max(100000).optional().describe('Adds the share of recent rentals at or below this rent; does not remove towns'),
    work_station: z.string().min(2).max(80).optional().describe('MRT or LRT station nearest to work, such as "Raffles Place"'),
    trips_per_month: z.number().int().min(1).max(200).default(44).describe('One-way MRT trips used for the monthly fare'),
    school_level: z.enum(['primary', 'secondary', 'junior_college']).optional().describe('Counts MOE schools of this level; international schools are not in the data'),
    towns: z.array(z.string().min(1).max(40)).min(1).max(27).optional().describe('HDB towns to compare; all towns by default'),
    sort_by: z.enum(['rent', 'distance', 'schools']).default('rent'),
    months: z.number().int().min(1).max(4).default(3).describe('Complete recent months of rental approvals'),
    limit: z.number().int().min(1).max(27).default(10),
  }, async args => {
    if (args.sort_by === 'distance' && !args.work_station) throw invalidArgument('sort_by distance needs work_station');
    if (args.sort_by === 'schools' && !args.school_level) throw invalidArgument('sort_by schools needs school_level');
    const wanted = args.towns?.map(town => town.toUpperCase().trim());
    const unknown = wanted?.filter(town => !towns[town]);
    if (unknown?.length) throw invalidArgument(`Unknown HDB towns: ${unknown.join(', ').slice(0, 200)}. Use: ${Object.keys(towns).join(', ')}`);

    const warnings = new Set<string>(); const sources: Row[] = [];
    const read = async (dataset_id: string, query: Partial<Query> = {}) => {
      const result = await queryDataset({ limit: 1000, offset: 0, ...query, dataset_id }, REFERENCE_TTL_MS);
      sources.push({ dataset_id, dataset_url: result.dataset_url, source_updated_at: result.metadata.source_updated_at, coverage_end: result.metadata.coverage_end });
      return result.data;
    };
    const readAll = async (dataset_id: string, query: Partial<Query> = {}) => {
      const page = await read(dataset_id, query);
      if (page.records.length < page.total) throw invalidResponse('Dataset grew beyond the supported size');
      return page.records;
    };
    // A failed secondary source leaves its section null with a warning; rents are the core and must succeed.
    const startedAt = performance.now();
    const optional = async <T>(label: string, work: () => Promise<T>): Promise<T | null> => {
      if (performance.now() - startedAt > SOFT_LIMIT_MS) { warnings.add(`${label} skipped: the provider is slow right now. This part is missing, not zero; call again shortly.`); return null; }
      try { return await work(); } catch (error) {
        if (error instanceof ApiError && interrupted.has(error.code)) throw error;
        warnings.add(`${label} unavailable: ${error instanceof ApiError ? error.message : 'unexpected data'}. This part is missing, not zero.`);
        return null;
      }
    };

    const stationsPromise = args.work_station ? optional('Station positions', async () => {
      const points = stationPoints(JSON.parse((await datasetBuffer(relocationDatasets.stations)).toString('utf8')));
      sources.push({ dataset_id: relocationDatasets.stations, dataset_url: `https://data.gov.sg/datasets/${relocationDatasets.stations}/view` });
      return { points, work: findStation(points, args.work_station!) };
    }) : Promise.resolve(null);
    stationsPromise.catch(() => undefined);

    // Datastore reads are rate limited, so they run one after the other.
    const rentPage = await read(relocationDatasets.rents, { filters: { flat_type: args.flat_type }, fields: ['rent_approval_date', 'town', 'monthly_rent'], sort: 'rent_approval_date desc', limit: RENT_ROWS });
    const rents = rentsByTown(rentPage.records, rentPage.total, args.months, args.max_rent_sgd);
    const stations = await stationsPromise;
    const fares = stations && await optional('MRT fares', () => readAll(relocationDatasets.fares));
    const schoolCounts = args.school_level ? await optional('Schools', async () => schoolsByArea(await readAll(relocationDatasets.schools, { fields: ['dgp_code', 'mainlevel_code'] }), args.school_level!)) : null;
    const income = await optional('Resident income', async () => {
      const [row] = (await read(relocationDatasets.income, { sort: 'year desc', limit: 1 })).records;
      const including = parseNumber(row?.median_income_incl_emp_cpf), excluding = parseNumber(row?.median_income_excl_emp_cpf);
      if (including === null || excluding === null) throw invalidResponse('Unexpected income table');
      return { year: String(row.year), median_including_employer_cpf_sgd: including, median_excluding_employer_cpf_sgd: excluding, population: 'Full-time employed residents (citizens and permanent residents)' };
    });
    const spending = await optional('Household spending', async () => {
      const rows = await readAll(relocationDatasets.spending);
      const { period, value } = latestPeriod(rows, 'Total');
      const categories = Object.fromEntries(rows.filter(row => /^ {4}\S/.test(String(row.DataSeries)) && parseNumber(row[period]) !== null).map(row => [String(row.DataSeries).trim(), parseNumber(row[period])]));
      return { survey_year: period, average_per_household_sgd: value, categories_sgd: categories, population: 'Average resident household, all sizes and incomes' };
    });
    const electricity = await optional('Electricity tariff', async () => {
      const { period, value } = latestPeriod(await readAll(relocationDatasets.electricity), 'Low Tension Supplies - Domestic');
      return { period, cents_per_kwh: value, gst_included: false };
    });
    const water = await optional('Water price', async () => {
      const { period, value } = latestPeriod(await readAll(relocationDatasets.water), 'Potable Water Price For Domestic Users, 0-40 Cubic Metres');
      return { period, sgd_per_cubic_metre: value, applies_to: 'First 40 cubic metres a month, taxes on water included' };
    });

    const compared = rents.towns.filter(entry => !wanted || wanted.includes(entry.town)).map(entry => {
      const place = towns[entry.town];
      const from = stations && place?.station ? stations.points.get(place.station) : undefined;
      const km = stations && from ? distanceKm(from.latitude, from.longitude, stations.work.latitude, stations.work.longitude) : null;
      const fare = km !== null && fares ? adultFare(fares, km) : null;
      return {
        ...entry,
        ...(args.gross_monthly_income_sgd ? { rent_share_of_income_percent: round(entry.median_rent_sgd / args.gross_monthly_income_sgd * 100, 1) } : {}),
        ...(args.work_station ? { reference_station: place?.station ?? null, straight_line_km: km === null ? null : round(km, 1), standard_fare_from_sgd: fare, monthly_fares_from_sgd: fare === null ? null : round(fare * args.trips_per_month, 2) } : {}),
        ...(args.school_level ? { schools: schoolCounts && place ? place.school_areas.reduce((sum, area) => sum + (schoolCounts.get(area) ?? 0), 0) : null } : {}),
      };
    });
    const value = (entry: Row) => args.sort_by === 'distance' ? entry.straight_line_km as number | null : args.sort_by === 'schools' ? (entry.schools === null ? null : -(entry.schools as number)) : entry.median_rent_sgd as number;
    compared.sort((a, b) => Number(a.low_sample) - Number(b.low_sample) || (value(a) ?? Infinity) - (value(b) ?? Infinity) || a.median_rent_sgd - b.median_rent_sgd || a.town.localeCompare(b.town));

    const absent = (wanted ?? Object.keys(towns)).filter(town => !compared.some(entry => entry.town === town));
    if (absent.length) warnings.add(`No ${args.flat_type} rental approval in these months for: ${absent.join(', ')}.`);
    if (rents.months.length < args.months) warnings.add(`Only ${rents.months.length} complete months were available.`);
    if (rents.invalid_rents) warnings.add(`${rents.invalid_rents} approvals without a usable rent were excluded.`);
    if (compared.some(entry => entry.low_sample)) warnings.add(`Towns marked low_sample have fewer than ${LOW_SAMPLE} approvals and are listed last.`);
    warnings.add('Rents are declared by flat owners for whole HDB flats. Condominium and single-room rents are not covered.');
    if (args.work_station) warnings.add('Distances are straight lines between stations. Real trips are longer and can cost more, so fares are starting points; travel time is not estimated. Weekday trips before 7.45am cost less.');
    if (args.school_level) warnings.add('School counts cover MOE schools in the matching planning area, not vacancies or admission rules. International schools are absent.');
    if (income && args.gross_monthly_income_sgd) warnings.add('The income figures describe one worker, not a household, and exclude foreigners.');
    warnings.add('Check visa, HDB rental and school admission rules with MOM, HDB and MOE: this data does not contain them.');
    return {
      source_url: `https://data.gov.sg/datasets/${relocationDatasets.rents}/view`,
      data: {
        currency: 'SGD', flat_type: args.flat_type, rental_months: rents.months, sorted_by: args.sort_by, ...(stations ? { work_station: stations.work.name, trips_per_month: args.trips_per_month } : {}),
        towns: compared.slice(0, args.limit), towns_compared: compared.length, towns_omitted_by_limit: Math.max(0, compared.length - args.limit),
        resident_income: income, household_spending: spending, utilities: { electricity, water },
        method: 'Medians and quartiles of all approvals in the listed complete months, linear interpolation. Shares use the median rent.',
      },
      metadata: { sources }, warnings: [...warnings],
    };
  });
}
