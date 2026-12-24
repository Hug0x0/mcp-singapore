import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { withDeadline } from '../src/deadline.js';
import { requestContext, recordSource } from '../src/context.js';
import type { Provenance } from '../src/context.js';
import { csvRows } from '../src/dataset-rows.js';
import { ExportPool } from '../src/exports.js';
import { HttpClient } from '../src/http.js';
import { addTool } from '../src/tools.js';
const { runWithReport } = await import('../scripts/report.mjs' as string);

const collect = async (text: string, required: string[] = []) => { const rows = []; for await (const row of csvRows(Buffer.from(text), required)) rows.push(row); return rows; };
const settled = () => delay(5);

// Operation deadline (#55)
test('operation deadline stops work that ignores its signal and aborts the shared signal', async () => {
  let signal: AbortSignal | undefined;
  await assert.rejects(withDeadline(undefined, (operation, current) => { signal = current; return operation(() => delay(500)); }, 20), { code: 'OPERATION_TIMEOUT' });
  assert.equal(signal!.aborted, true);
});
test('operation deadline spans several short steps', async () => {
  let steps = 0;
  await assert.rejects(withDeadline(undefined, operation => operation(async () => { for (;;) { await delay(15, undefined, { signal: requestContext.getStore()!.signal }); steps++; } }), 60), { code: 'OPERATION_TIMEOUT' });
  assert.ok(steps >= 1 && steps < 5);
});
test('operation deadline reaches HTTP requests and rate-limit waits', async () => {
  const stuck = new HttpClient((_url, options) => new Promise((_, reject) => options!.signal!.addEventListener('abort', () => reject(Error('aborted')), { once: true })));
  await assert.rejects(withDeadline(undefined, operation => operation(() => stuck.get('https://data.gov.sg/test')), 20), { code: 'OPERATION_TIMEOUT' });
  const paced = new HttpClient(async () => Response.json({ ok: true }));
  await assert.rejects(withDeadline(undefined, operation => operation(async () => { await paced.get('https://data.gov.sg/a', { intervalMs: 5000 }); await paced.get('https://data.gov.sg/b', { intervalMs: 5000 }); }), 40), { code: 'OPERATION_TIMEOUT' });
});
test('operation deadline interrupts CSV parsing', async () => {
  const large = Buffer.from('a,b\n' + '1,2\n'.repeat(400000));
  let rows = 0;
  await assert.rejects(withDeadline(undefined, operation => operation(async () => { for await (const _ of csvRows(large)) rows++; }), 15), { code: 'OPERATION_TIMEOUT' });
  assert.ok(rows < 400000);
});
test('client cancellation stays distinct from a deadline, and the signal ends with the call', async () => {
  const caller = new AbortController();
  const operation = withDeadline(caller.signal, run => run(() => delay(500)), 1000);
  caller.abort();
  await assert.rejects(operation, { code: 'CANCELLED' });
  let signal: AbortSignal | undefined;
  assert.equal(await withDeadline(undefined, (run, current) => { signal = current; return run(() => 42); }, 1000), 42);
  assert.equal(signal!.aborted, true);
});
test('a tool reports CANCELLED or failure without any partial data', async () => {
  const server = new McpServer({ name: 'test', version: '1' });
  addTool(server, 'late', 'Test tool', {}, async () => { throw Object.assign(new Error('partial 123')); });
  const client = new Client({ name: 'test', version: '1' });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a); await client.connect(b);
  const result = await client.callTool({ name: 'late', arguments: {} });
  assert.equal(result.isError, true);
  assert.equal((result.structuredContent as Record<string, unknown>).data, undefined);
  assert.ok(!JSON.stringify(result).includes('partial 123'));
  await client.close(); await server.close();
});

// Shared exports (#59)
function gate() {
  const state = { calls: 0, aborted: 0, open: (_: Buffer) => {} };
  const load = () => { state.calls++; const signal = requestContext.getStore()!.signal!; return new Promise<Buffer>((resolve, reject) => { state.open = resolve; signal.addEventListener('abort', () => { state.aborted++; reject(Error('aborted')); }, { once: true }); }); };
  return { state, load };
}
const subscriber = (pool: ExportPool, id = 'x') => { const controller = new AbortController(); const sources: Provenance[] = []; return { controller, sources, result: requestContext.run({ signal: controller.signal, sources }, () => pool.get(id)) }; };

test('cancelling the first caller of a shared export does not fail the second', async () => {
  const { state, load } = gate(); const pool = new ExportPool(load);
  const first = subscriber(pool), second = subscriber(pool);
  first.controller.abort();
  await assert.rejects(first.result, { code: 'CANCELLED' });
  assert.equal(state.aborted, 0);
  state.open(Buffer.from('ok'));
  assert.equal(String(await second.result), 'ok');
  assert.equal(state.calls, 1);
});
test('a shared export stops only when nobody waits, then a new caller starts afresh', async () => {
  const { state, load } = gate(); const pool = new ExportPool(load);
  const first = subscriber(pool), second = subscriber(pool);
  first.controller.abort(); await assert.rejects(first.result, { code: 'CANCELLED' });
  second.controller.abort(); await assert.rejects(second.result, { code: 'CANCELLED' });
  assert.equal(state.aborted, 1);
  const third = subscriber(pool); await settled();
  state.open(Buffer.from('new'));
  assert.equal(String(await third.result), 'new');
  assert.equal(state.calls, 2);
});
test('every caller of a shared export receives its sources, and results are cached', async () => {
  let calls = 0;
  const pool = new ExportPool(async () => { calls++; recordSource({ source_url: 'https://data.gov.sg/step', fetched_at: 'now', cache_hit: false, age_seconds: 0 }); await settled(); return Buffer.from('ok'); });
  const both = [subscriber(pool), subscriber(pool)];
  await Promise.all(both.map(caller => caller.result));
  for (const caller of both) assert.deepEqual(caller.sources.map(s => s.source_url), ['https://data.gov.sg/step', 'https://data.gov.sg/datasets/x/view']);
  const later = subscriber(pool); await later.result;
  assert.equal(later.sources[0].cache_hit, true);
  assert.equal(calls, 1);
});
test('a failed export reaches every caller, is not cached, and concurrency stays bounded', async () => {
  let calls = 0;
  const pool = new ExportPool(async () => { calls++; await settled(); throw new Error('provider'); }, undefined, 1);
  const both = [subscriber(pool), subscriber(pool)], other = subscriber(pool, 'y');
  await assert.rejects(other.result, { code: 'QUEUE_FULL' });
  for (const caller of both) await assert.rejects(caller.result, /provider/);
  await assert.rejects(subscriber(pool).result, /provider/);
  assert.equal(calls, 2);
});

// CSV headers (#62)
test('duplicate, blank and missing CSV headers are refused before any row', async () => {
  for (const [text, required, message] of [
    ['a,b,a\n1,2,3\n', [], /duplicate column headers: a/],
    ['a, a \n1,2\n', [], /duplicate/],
    ['a,,c\n1,2,3\n', [], /blank column header/],
    ['a," "\n1,2\n', [], /blank column header/],
    ['town,month\nX,2026-01\n', ['town', 'resale_price'], /missing required columns: resale_price/],
    ['', ['town'], /empty/],
  ] as [string, string[], RegExp][]) {
    const seen: unknown[] = [];
    await assert.rejects(async () => { for await (const row of csvRows(Buffer.from(text), required)) seen.push(row); }, (error: { code?: string; message?: string }) => error.code === 'INVALID_RESPONSE' && message.test(error.message ?? ''), JSON.stringify(text));
    assert.equal(seen.length, 0);
  }
});
test('byte-order marks and quoted header cells satisfy required headers', async () => {
  assert.deepEqual(await collect('\ufeff"town","price, SGD"\nX,1\n', ['town', 'price, SGD']), [{ town: 'X', 'price, SGD': '1' }]);
});

// Verification reports (#100)
test('verification reports replace an old success before setup and record its failure', async () => {
  const path = join(await mkdtemp(join(tmpdir(), 'mcp-singapore-report-')), 'report.json');
  await writeFile(path, JSON.stringify({ status: 'passed', summary: { pass: 54 } }));
  const read = async () => JSON.parse(await readFile(path, 'utf8'));
  let during: Record<string, unknown> = {};
  await runWithReport({ mode: 'core', path, run: async () => { during = await read(); throw Error('no server'); }, describe: () => 'setup failed' });
  assert.equal(during.status, 'running');
  const failed = await read();
  assert.deepEqual([failed.status, failed.setup_error, failed.summary.pass], ['failed', 'setup failed', 0]);
  const run = (status: string) => runWithReport({ mode: 'core', path, run: async (results: unknown[]) => { results.push({ tool: 't', status }); } });
  assert.equal((await run('pass')).status, 'passed');
  assert.equal((await run('fail')).status, 'failed');
  assert.equal((await run('pending')).status, 'failed');
  assert.equal((await run('skipped')).status, 'skipped');
  assert.equal((await runWithReport({ mode: 'core', path, run: async () => {} })).status, 'failed');
});
test('the verification workflow never uploads the committed report', async () => {
  const workflow = await readFile(new URL('../.github/workflows/live-smoke.yml', import.meta.url), 'utf8');
  assert.ok(!workflow.includes('docs/live-verification.json'));
  assert.equal(workflow.match(/live-verification\.json/g)?.length, 2);
});
