// A separate file runs in its own process, so the faster request tier stays local to it.
process.env.DATA_GOV_SG_TIER = 'prod'; process.env.DATA_GOV_SG_API_KEY = 'synthetic-key';
import test from 'node:test';
import assert from 'node:assert/strict';
// The shared HTTP client keeps the fetch it finds at import, so it is replaced first: nothing here reaches the network.
let respond: (target: URL) => Response = () => { throw new Error('Unexpected request'); };
globalThis.fetch = async input => respond(new URL(String(input instanceof Request ? input.url : input)));
const { rentsByTown, stationPoints, findStation, adultFare, schoolsByArea, latestPeriod, relocationDatasets: ids } = await import('../src/modules/relocation.js');
const { createServer } = await import('../src/server.js');
const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
const { InMemoryTransport } = await import('@modelcontextprotocol/sdk/inMemory.js');

const rent = (rent_approval_date: string, town: string, monthly_rent: string) => ({ rent_approval_date, town, monthly_rent });
const exit = (STATION_NA: string, x: number, y: number) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [x, y] }, properties: { STATION_NA } });
const stations = { type: 'FeatureCollection', features: [exit('BEDOK MRT STATION', 103.92, 1.32), exit('BEDOK MRT STATION', 103.94, 1.32), exit('RAFFLES PLACE MRT STATION', 103.85, 1.284)] };
const fare = (distance: string, fare_per_ride: string, applicable_time = 'All other timings', fare_type = 'Adult card fare') => ({ fare_type, applicable_time, distance, fare_per_ride });
const fares = [fare('Up to 3.2 km', '140'), fare('3.3 km - 4.2 km', '151'), fare('Over 4.2 km', '162'), fare('Up to 3.2 km', '90', 'Before 7.45am  (Weekdays excluding public holidays)'), fare('Up to 3.2 km', '60', undefined, 'Student card fare')];

test('rents keep complete months only and report exclusions', () => {
  const rows = [rent('2026-11', 'BEDOK', '3000'), rent('2026-11', 'BEDOK', '4000'), rent('2026-11', 'BEDOK', 'na'), rent('2026-10', 'YISHUN', '2000'), rent('2026-09', 'YISHUN', '9000')];
  const cut = rentsByTown(rows, 100, 4, 3500);
  assert.deepEqual(cut.months, ['2026-10', '2026-11']);
  assert.equal(cut.invalid_rents, 1);
  const bedok = cut.towns.find(t => t.town === 'BEDOK')!;
  assert.deepEqual([bedok.median_rent_sgd, bedok.approvals, bedok.low_sample, bedok.share_within_max_rent_percent], [3500, 2, true, 50]);
  assert.equal(cut.towns.find(t => t.town === 'YISHUN')!.median_rent_sgd, 2000);
  assert.equal(rentsByTown(rows, 5, 4).months.length, 3);
  assert.throws(() => rentsByTown([rent('2026-11', 'BEDOK', '1')], 9, 3), { code: 'INVALID_RESPONSE' });
});
test('stations average their exits and unknown names are refused with suggestions', () => {
  const points = stationPoints(stations);
  assert.ok(Math.abs(points.get('BEDOK')!.longitude - 103.93) < 1e-9);
  for (const name of ['raffles place', 'Raffles Place MRT', 'RAFFLES PLACE MRT STATION', 'Raffles Place station']) assert.equal(findStation(points, name).name, 'RAFFLES PLACE');
  assert.throws(() => findStation(points, 'Raffles'), (error: Error & { code?: string }) => error.code === 'INVALID_ARGUMENT' && /RAFFLES PLACE/.test(error.message));
});
test('fares use the standard adult band and refuse an unexpected table', () => {
  assert.deepEqual([0, 3.2, 3.24, 3.3, 4.2, 30].map(km => adultFare(fares, km)), [1.4, 1.4, 1.4, 1.51, 1.51, 1.62]);
  assert.throws(() => adultFare(fares.slice(0, 2), 1), { code: 'INVALID_RESPONSE' });
  assert.throws(() => adultFare([], 1), { code: 'INVALID_RESPONSE' });
});
test('schools covering several levels count for each', () => {
  const rows = ['PRIMARY', 'SECONDARY (S1-S5)', 'MIXED LEVEL (P1-S4)', 'MIXED LEVEL (S1-JC2)', 'JUNIOR COLLEGE', 'CENTRALISED INSTITUTE'].map(mainlevel_code => ({ dgp_code: 'A', mainlevel_code }));
  assert.deepEqual((['primary', 'secondary', 'junior_college'] as const).map(level => schoolsByArea(rows, level).get('A')), [2, 2, 3]);
});
test('latest period skips missing markers and orders months', () => {
  assert.deepEqual(latestPeriod([{ _id: 1, DataSeries: '  Total', '2026Jun': 'na', '2026Feb': '2', '2025Dec': '1' }], 'Total'), { period: '2026Feb', value: 2 });
  assert.throws(() => latestPeriod([], 'Total'), { code: 'INVALID_RESPONSE' });
});
test('a failed secondary source is reported as missing, never as zero', async () => {
  const tables: Record<string, Record<string, unknown>[]> = {
    [ids.rents]: [rent('2026-11', 'BEDOK', '3000'), rent('2026-11', 'YISHUN', '2500')],
    [ids.income]: [{ year: '2025', median_income_incl_emp_cpf: '5775', median_income_excl_emp_cpf: '5000' }],
    [ids.spending]: [{ DataSeries: 'Total', 2023: '7000' }, { DataSeries: '    Health', 2023: '400' }, { DataSeries: '        Detail', 2023: '1' }],
    [ids.water]: [{ DataSeries: 'Potable Water Price For Domestic Users, 0-40 Cubic Metres', 2026: '3.24' }],
  };
  respond = target => {
    const id = target.searchParams.get('resource_id') ?? target.pathname.split('/').at(-2)!;
    if (!target.pathname.endsWith('datastore_search')) return Response.json({ code: 0, data: { datasetId: id, name: 'n', format: 'CSV', lastUpdatedAt: new Date().toISOString(), columnMetadata: { order: ['rent_approval_date', 'town', 'flat_type', 'monthly_rent', 'year', 'dgp_code', 'mainlevel_code'] } } });
    const records = tables[id];
    return records ? Response.json({ success: true, result: { resource_id: id, fields: [], records, total: records.length } }) : new Response('{}', { status: 404 });
  };
  const server = createServer(), client = new Client({ name: 'test', version: '1' });
  try {
    const [a, b] = InMemoryTransport.createLinkedPair(); await server.connect(a); await client.connect(b);
    const call = async (args: Record<string, unknown>) => (await client.callTool({ name: 'singapore_plan_relocation', arguments: args })).structuredContent as Record<string, any>;
    const result = await call({ gross_monthly_income_sgd: 10000, school_level: 'primary', limit: 1 });
    assert.equal(result.ok, true, result.error);
    assert.deepEqual([result.data.towns[0].town, result.data.towns[0].rent_share_of_income_percent, result.data.towns[0].schools, result.data.towns_omitted_by_limit], ['YISHUN', 25, null, 1]);
    assert.equal(result.data.utilities.electricity, null);
    assert.equal(result.data.utilities.water.sgd_per_cubic_metre, 3.24);
    assert.deepEqual(result.data.household_spending.categories_sgd, { Health: 400 });
    for (const label of ['Electricity tariff', 'Schools']) assert.ok(result.warnings.some((w: string) => w.startsWith(`${label} unavailable`)));
    const now = performance.now.bind(performance); let calls = 0;
    performance.now = () => now() + (calls > 0 ? 36000 : 0);
    const answer = respond; respond = target => { if (target.searchParams.get('resource_id') === ids.rents) calls++; return answer(target); };
    const slow = await call({ flat_type: '3-ROOM' }).finally(() => { performance.now = now; });
    assert.equal(slow.ok, true, slow.error);
    assert.equal(slow.data.towns.length, 2);
    assert.deepEqual([slow.data.resident_income, slow.data.utilities.water], [null, null]);
    assert.ok(slow.warnings.some((w: string) => w.startsWith('Water price skipped')));
    for (const args of [{ towns: ['PARIS'] }, { sort_by: 'distance' }, { sort_by: 'schools' }]) assert.equal((await call(args)).error_code, 'INVALID_ARGUMENT');
    const prompt = await client.getPrompt({ name: 'move-to-singapore', arguments: { situation: 'Two adults' } });
    assert.match(JSON.stringify(prompt.messages), /Two adults.*singapore_plan_relocation/);
  } finally { await client.close(); await server.close(); }
});
