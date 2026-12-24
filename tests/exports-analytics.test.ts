import { setImmediate as flush } from 'node:timers/promises';
import test from'node:test';import assert from'node:assert/strict';import{normalizeExport,validateExportUrl,readTrustedExport}from'../src/exports.js';import{convertCoordinates}from'../src/geo.js';import{csvRows}from'../src/dataset-rows.js';import{analyseHdb}from'../src/modules/hdb-analysis.js';import{geoPoints,nearbyResults}from'../src/modules/nearby.js';
const id='d_8b84c4ee58e3cfc0ece0d773c8ca6abc';const trusted=`https://s3.ap-southeast-1.amazonaws.com/table-downloads-ingest.data.gov.sg/${id}/file.csv?X-Amz-Signature=public-export-link`;
test('export lifecycle distinguishes pending, complete, failed and unknown',()=>{assert.equal(normalizeExport({data:{message:'started'}},'initiate').state,'initiated');assert.equal(normalizeExport({data:{status:'DOWNLOAD_IN_PROGRESS'}},'poll').state,'pending');assert.equal(normalizeExport({data:{status:'DOWNLOAD_SUCCESS',url:trusted}},'poll').state,'ready');assert.equal(normalizeExport({data:{url:trusted}},'poll').state,'ready');assert.equal(normalizeExport({data:{status:'DOWNLOAD_FAILED'}},'poll').state,'failed');assert.throws(()=>normalizeExport({data:{status:'unexpected'}},'poll'));});
test('trusted exports bind both host and dataset path and reject redirects',async()=>{assert.equal(validateExportUrl(trusted,id).hostname,'s3.ap-southeast-1.amazonaws.com');assert.ok(validateExportUrl(`https://s3.ap-southeast-1.amazonaws.com/blobs.data.gov.sg/${id}.geojson`,id));for(const u of ['http://s3.ap-southeast-1.amazonaws.com/file','https://example.com/'+id,trusted.replace(id,'d_00000000000000000000000000000000')])assert.throws(()=>validateExportUrl(u,id));await assert.rejects(readTrustedExport(id,trusted,async(_input,opts)=>{assert.equal(opts?.redirect,'error');return new Response('x'.repeat(11));},10),/budget/);});
test('SVY21 conversion agrees with SLA projection origin and round trips',()=>{const point=convertCoordinates('SVY21',28001.642,38744.572);assert.ok(Math.abs(point.x-103.83333333333333)<1e-9);assert.ok(Math.abs(point.y-1.3666666666666667)<1e-9);const back=convertCoordinates('WGS84',point.x,point.y);assert.ok(Math.abs(back.x-28001.642)<1e-6);assert.throws(()=>convertCoordinates('WGS84',1.3,103.8));});
test('CSV parser handles quoted commas, newlines and BOM without numeric coercion',async()=>{const rows=[];for await(const r of csvRows(Buffer.from('\ufeffname,price\n"a,b",100\n"multi\nline",na\n')))rows.push(r);assert.equal(rows[0].name,'a,b');assert.equal(rows[1].price,'na');assert.equal(rows[1].name,'multi\nline');});
test('HDB aggregates full input with known quartiles and explicit exclusions',async()=>{async function* rows(){for(const price of ['100','200','300','400','na'])yield{town:'A',flat_type:'4 ROOM',month:'2025-01',floor_area_sqm:'10',resale_price:price};yield{town:'B',flat_type:'4 ROOM',month:'2025-01',floor_area_sqm:'0',resale_price:'100'};}const result=await analyseHdb(rows(),{towns:['A','B'],from_month:'2025-01',to_month:'2025-02'});assert.equal(result.rows_scanned,6);assert.equal(result.groups[0].median_price_sgd,250);assert.equal(result.groups[0].q1_price_sgd,175);assert.equal(result.groups[0].excluded_invalid_price,1);assert.equal(result.groups[1].median_price_per_sqm_sgd,null);});
test('GeoJSON rejects projected points and sorts validated nearby results',()=>{const points=geoPoints({type:'FeatureCollection',features:[{geometry:{type:'Point',coordinates:[103.8,1.3]},properties:{name:'near'}},{geometry:{type:'Point',coordinates:[103.81,1.3]},properties:{name:'far'}},{geometry:{type:'Point',coordinates:[30000,30000]},properties:{}}]});assert.equal(points.length,2);const result=nearbyResults(points,1.3,103.8,2);assert.equal(result[0].distance_km,0);assert.throws(()=>geoPoints({type:'FeatureCollection',crs:{properties:{name:'EPSG:3414'}},features:[]}));});
test('CSV iterator handles quoted fields crossing stream chunk boundaries',async()=>{const label='x'.repeat(66000)+'\nsecond line';const rows=[];for await(const row of csvRows(Buffer.from('name,price\n"'+label+'",100\n')))rows.push(row);assert.equal(rows.length,1);assert.equal(rows[0].name,label);});
test('download cancellation is identified while reading a streaming export',async()=>{const{requestContext}=await import('../src/context.js');const ac=new AbortController();await requestContext.run({signal:ac.signal,sources:[]},async()=>{const operation=readTrustedExport(id,trusted,async(_u,options)=>new Response(new ReadableStream({start(controller){controller.enqueue(new Uint8Array([1]));options?.signal?.addEventListener('abort',()=>controller.error(Error('aborted')),{once:true});}})));setTimeout(()=>ac.abort(),5);await assert.rejects(operation,(e:unknown)=>typeof e==='object'&&e!==null&&'code'in e&&e.code==='CANCELLED');});});

const retryFixtureId = 'd_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const retryFixtureUrl = new URL(
  '/table-downloads-ingest.data.gov.sg/' + retryFixtureId + '/fictional.csv',
  trusted,
).href;

test('storage 429 and 503 respect Retry-After and recover the complete CSV', { timeout: 8000 }, async () => {
  const attempts: number[] = [];
  const signals: (AbortSignal | null | undefined)[] = [];
  const cancelled: number[] = [];
  let secondDelay = 0;
  const csv = Buffer.from('\ufeffname,value\r\n"fictional, site",18\r\n');
  const statuses = [429, 503];
  const success = new Response(new Uint8Array(csv));
  const result = await readTrustedExport(retryFixtureId, retryFixtureUrl, async (input, init) => {
    assert.equal(String(input), retryFixtureUrl);
    assert.equal(init?.redirect, 'error');
    const attempt = attempts.length;
    attempts.push(performance.now());
    signals.push(init?.signal);
    if (attempt >= statuses.length) return success;
    const now = Date.now();
    const retryDate = new Date(Math.ceil(now / 1000) * 1000 + 1000);
    if (attempt === 1) secondDelay = retryDate.getTime() - now;
    return new Response(new ReadableStream({
      cancel() { cancelled.push(statuses[attempt]); },
    }), { status: statuses[attempt], headers: { 'Retry-After': attempt ? retryDate.toUTCString() : '1' } });
  });

  assert.deepEqual(result, csv);
  assert.equal(attempts.length, 3);
  assert.ok(attempts[1] - attempts[0] >= 975, 'Delta-seconds Retry-After was not honored');
  assert.ok(attempts[2] - attempts[1] >= secondDelay - 25, 'HTTP-date Retry-After was not honored');
  assert.ok(signals[0] && signals.every(signal => signal === signals[0]));
  assert.deepEqual(cancelled, [429, 503]);
  assert.equal(success.body!.locked, false);
});

test('cancellation during the retry wait stops before another attempt', async () => {
  const { requestContext } = await import('../src/context.js');
  const controller = new AbortController();
  let calls = 0;
  let discarded = false;
  await requestContext.run({ signal: controller.signal, sources: [] }, async () => {
    const operation = readTrustedExport(retryFixtureId, retryFixtureUrl, async () => {
      calls++;
      return new Response(new ReadableStream({
        cancel() { discarded = true; },
      }), { status: 503, headers: { 'Retry-After': '2' } });
    });
    void operation.catch(() => {});
    await flush();
    assert.equal(discarded, true);
    controller.abort();
    await assert.rejects(operation, { code: 'CANCELLED' });
    assert.equal(calls, 1);
  });
});

test('a mismatched dataset path and an already-cancelled read never fetch', async () => {
  const { requestContext } = await import('../src/context.js');
  let calls = 0;
  const fetcher: typeof fetch = async () => { calls++; throw new Error('Unexpected fetch'); };
  const other = retryFixtureUrl.replace(retryFixtureId, 'd_bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb');
  await assert.rejects(readTrustedExport(retryFixtureId, other, fetcher), { code: 'INVALID_ARGUMENT' });

  const controller = new AbortController();
  controller.abort();
  const operation = requestContext.run({ signal: controller.signal, sources: [] },
    () => readTrustedExport(retryFixtureId, retryFixtureUrl, fetcher));
  await assert.rejects(operation, { code: 'CANCELLED' });
  assert.equal(calls, 0);
});

test('permanent export HTTP responses stop after one attempt', async () => {
  for (const status of [403, 404, 501]) {
    let calls = 0;
    let discarded = false;
    await assert.rejects(readTrustedExport(retryFixtureId, retryFixtureUrl, async () => {
      calls++;
      return new Response(new ReadableStream({
        cancel() { discarded = true; },
      }), { status, headers: { 'Retry-After': '0' } });
    }), { status, retryAfterSeconds: undefined });
    assert.equal(calls, 1);
    assert.equal(discarded, true);
  }
});

test('a Retry-After that exceeds the remaining deadline returns without waiting', async (t) => {
  let elapsed = 0;
  t.mock.method(performance, 'now', () => elapsed);
  let calls = 0;
  const result = readTrustedExport(retryFixtureId, retryFixtureUrl, async () => {
    calls++;
    elapsed = 59_500;
    return new Response(null, { status: 429, headers: { 'Retry-After': '1' } });
  });
  await assert.rejects(result, { status: 429, retryAfterSeconds: 1 });
  assert.equal(calls, 1);
});

test('temporary storage failures use at most three attempts', async () => {
  let calls = 0;
  await assert.rejects(readTrustedExport(retryFixtureId, retryFixtureUrl, async () => {
    calls++;
    return new Response(null, { status: 503, headers: { 'Retry-After': '0' } });
  }), { status: 503 });
  assert.equal(calls, 3);
});

test('a successful retry still cancels an oversized export', async () => {
  let calls = 0;
  let cancelled = false;
  const exportBody = new Response(new ReadableStream({
    start(controller) { controller.enqueue(new Uint8Array(12)); },
    cancel() { cancelled = true; },
  }));
  await assert.rejects(readTrustedExport(retryFixtureId, retryFixtureUrl, async () => {
    if (++calls === 1) return new Response(null, { status: 503, headers: { 'Retry-After': '0' } });
    return exportBody;
  }, 8), { code: 'OUTPUT_TOO_LARGE' });
  assert.equal(calls, 2);
  assert.equal(cancelled, true);
  assert.equal(exportBody.body!.locked, false);
});
