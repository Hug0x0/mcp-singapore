import test from 'node:test';
import assert from 'node:assert/strict';
import { curated, historicalWarning, selectPeriods } from '../src/modules/curated.js';
import { queryRows } from '../src/modules/geojson-query.js';
import { analyseHdb, hdbSources, planHdbSources } from '../src/modules/hdb-analysis.js';
import { describeFields, snapshot, sortWarning } from '../src/clients/datagov.js';
import { validateResponse } from '../src/contracts.js';
import { routeQuestion } from '../src/modules/discovery.js';
import { periodKey } from '../src/periods.js';

const page = { limit: 20, offset: 0 };

test('period columns: compact month and quarter names are ordered', () => {
  assert.equal(periodKey('2026Nov'), periodKey('2026-11'));
  assert.equal(periodKey('20263Q'), periodKey('2026-Q3'));
  assert.equal(periodKey('DataSeries'), null);
  assert.equal(periodKey('20265Q'), null);
});

test('wide tables return the newest periods and report what was omitted', () => {
  const names = ['_id', 'DataSeries', '2026Jan', '2025Dec', '2026Feb', '2024Dec'];
  const latest = selectPeriods(names, 2);
  assert.deepEqual(latest.fields, ['DataSeries', '2026Feb', '2026Jan']);
  assert.deepEqual(latest.periods, { returned: 2, matching: 4, omitted: 2, first_available: '2024Dec', last_available: '2026Feb' });
  assert.deepEqual(selectPeriods(names, 12, '2025', '2025').fields, ['DataSeries', '2025Dec']);
  assert.deepEqual(selectPeriods(names, 12, '2026-01', '2026 Q1').fields, ['DataSeries', '2026Feb', '2026Jan']);
  assert.equal(selectPeriods(names, 12, '2030').periods.returned, 0);
  assert.throws(() => selectPeriods(names, 12, '2026', '2025'));
});

test('ended series are flagged as historical', () => {
  const now = Date.parse('2026-12-24');
  assert.match(historicalWarning('2019-12-31T08:00:00+08:00', now)[0], /2019-12-31/);
  assert.deepEqual(historicalWarning('2026-06-30', now), []);
  assert.deepEqual(historicalWarning(undefined, now), []);
});

test('column projections accept empty provider field descriptors and restore names', () => {
  const body = { success: true, result: { resource_id: 'd', fields: [{}, {}], records: [{ month: '2026-12', price: '1' }], total: 1 } };
  assert.doesNotThrow(() => validateResponse(new URL('https://data.gov.sg/api/action/datastore_search'), body));
  const known = [{ name: 'month', type: 'text' }, { name: 'price', type: 'numeric' }];
  assert.deepEqual(describeFields({ ...body.result, limit: 1 }, ['month', 'price'], known).fields, [{ id: 'month', type: 'text' }, { id: 'price', type: 'numeric' }]);
  const complete = { ...body.result, limit: 1, fields: [{ id: 'month', type: 'text' }] };
  assert.equal(describeFields(complete, undefined, known), complete);
});

test('sorting on a quarter column typed numeric is reported, valid sorts are not', () => {
  const result = { resource_id: 'd', fields: [{ id: 'quarter', type: 'numeric' }, { id: 'units', type: 'numeric' }], records: [{ quarter: '1975-Q1', units: '10' }], total: 1, limit: 1 };
  assert.match(sortWarning(result, 'quarter desc')[0], /_id desc/);
  assert.deepEqual(sortWarning(result, 'units desc'), []);
  assert.deepEqual(sortWarning(result), []);
});

test('GeoJSON rows support filters, text search, projection, sorting and pagination', () => {
  const rows = [{ NAME: 'Bedok A', STALLS: 9 }, { NAME: 'Bedok B', STALLS: 40 }, { NAME: 'Tekka', STALLS: null }];
  const found = queryRows(rows, { ...page, q: { NAME: 'bedok' }, sort: 'STALLS desc', fields: ['NAME'], limit: 1 });
  assert.deepEqual(found.records, [{ NAME: 'Bedok B' }]);
  assert.deepEqual([found.total, found.has_more, found.next_offset], [2, true, 1]);
  assert.equal(queryRows(rows, { ...page, filters: { STALLS: '9' } }).total, 1);
  assert.equal(queryRows(rows, { ...page, sort: 'STALLS desc' }).records.at(-1)!.NAME, 'Tekka');
  assert.throws(() => queryRows(rows, { ...page, filters: { missing: 'x' } }), /Unknown dataset fields/);
});

test('HDB source plan covers 1990 onwards without overlap or gap', () => {
  const index = (month: string) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5));
  for (let i = 1; i < hdbSources.length; i++) assert.equal(index(hdbSources[i].from), index(hdbSources[i - 1].to) + 1);
  for (const source of hdbSources) assert.ok(snapshot.datasets.some(d => d.dataset_id === source.dataset_id && d.format === 'CSV'));
  assert.deepEqual(planHdbSources('2012-02', '2012-03').map(s => s.period), ['2000-2012', '2012-2014']);
  assert.deepEqual(planHdbSources('2026-01', '2026-02').map(s => s.period), ['2017-present']);
  assert.equal(planHdbSources('1980-01', '1989-12').length, 0);
});

test('HDB history groups by year and unifies flat type spellings', async () => {
  async function* rows() {
    yield { town: 'A', flat_type: 'MULTI GENERATION', month: '1999-05', floor_area_sqm: '100', resale_price: '100000' };
    yield { town: 'A', flat_type: 'MULTI-GENERATION', month: '2020-05', floor_area_sqm: '100', resale_price: '300000' };
  }
  const filters = { towns: ['a'], flat_type: 'multi-generation', from_month: '1990-01', to_month: '2026-12' };
  const yearly = await analyseHdb(rows(), { ...filters, group_by: 'year' });
  assert.deepEqual(yearly.groups.map(g => [g.year, g.median_price_sgd]), [['1999', 100000], ['2020', 300000]]);
  const whole = await analyseHdb(rows(), filters);
  assert.deepEqual(whole.groups.map(g => [g.matched_transactions, g.median_price_sgd]), [[2, 200000]]);
});

test('replaced sources are current and new topics are routed', () => {
  for (const key of ['hotel_statistics', 'recycling_rates', 'private_property_prices']) assert.ok(curated.find(d => d.key === key)!.coverage_end! >= '2025-12', key);
  const tools = (question: string) => routeQuestion(question).flatMap(r => r.tools);
  assert.ok(tools('How much is a COE?').includes('singapore_query_coe_results'));
  assert.ok(tools('What is the inflation rate?').includes('singapore_query_consumer_prices'));
  assert.ok(tools('Which industries have job vacancies?').includes('singapore_query_job_vacancies'));
  assert.ok(tools('What is the electricity tariff per kWh?').includes('singapore_query_electricity_tariffs'));
  assert.ok(tools('Private condo rents').includes('singapore_query_private_rental_index'));
});
