import { datasetBuffer } from '../exports.js';
import { ApiError } from '../http.js';
import { metadata, validateColumns } from '../clients/datagov.js';
import type { Query } from '../clients/datagov.js';
import { normalize, pagination } from '../tools.js';
import { geoPoints } from './nearby.js';
import type { Row } from '../types.js';

/** Applies the datastore query options (filters, q, fields, sort, pages) to in-memory rows. */
export function queryRows(rows: Row[], params: Omit<Query, 'dataset_id'>, defaultFields?: string[]) {
  const names = [...new Set(rows.flatMap(row => Object.keys(row)))];
  if (rows.length) validateColumns({ ...params, dataset_id: '' }, names);
  const text = (value: unknown) => String(value ?? '');
  const matches = rows.filter(row =>
    Object.entries(params.filters ?? {}).every(([name, value]) => text(row[name]) === value) &&
    Object.entries(params.q ?? {}).every(([name, value]) => normalize(text(row[name])).includes(normalize(value))));
  const order = (params.sort ?? '').split(',').map(part => part.trim()).filter(Boolean).map(part => {
    const [, name, direction] = part.match(/^(.*?)(?:\s+(asc|desc))?$/i)!;
    return { name, sign: direction?.toLowerCase() === 'desc' ? -1 : 1 };
  });
  matches.sort((a, b) => {
    for (const { name, sign } of order) {
      const x = a[name], y = b[name];
      if (x === y) continue;
      if (x === null || x === undefined) return 1;
      if (y === null || y === undefined) return -1;
      const result = typeof x === 'number' && typeof y === 'number' ? x - y : text(x).localeCompare(text(y), 'en');
      if (result) return result * sign;
    }
    return 0;
  });
  const fields = params.fields ?? defaultFields?.filter(name => names.includes(name)) ?? names;
  const records = matches.slice(params.offset, params.offset + params.limit)
    .map(row => Object.fromEntries(fields.map(name => [name, row[name] ?? null])));
  return {
    fields: names.map(id => ({ id })), records, total: matches.length, limit: params.limit, offset: params.offset,
    ...pagination(matches.length, params.offset, records.length),
  };
}

export async function queryGeoJson(params: Query, defaultFields?: string[]) {
  const meta = await metadata(params.dataset_id);
  const buffer = await datasetBuffer(params.dataset_id);
  let body: { features?: unknown[] };
  try { body = JSON.parse(buffer.toString('utf8')); } catch { throw new ApiError('Invalid GeoJSON export', undefined, undefined, 'INVALID_RESPONSE'); }
  const points = geoPoints(body);
  const rows = points.map(point => ({ ...(point.properties as Row), latitude: point.latitude, longitude: point.longitude }));
  const omitted = (body.features?.length ?? 0) - points.length;
  const page = `https://data.gov.sg/datasets/${params.dataset_id}/view`;
  return {
    source_url: page, dataset_url: page,
    data: { dataset_id: params.dataset_id, ...queryRows(rows, params, defaultFields) },
    metadata: { source_updated_at: meta.data.lastUpdatedAt, coverage_start: meta.data.coverageStart, coverage_end: meta.data.coverageEnd },
    warnings: [...meta.warnings, ...(omitted ? [`${omitted} features without a usable point location were omitted.`] : [])],
  };
}
