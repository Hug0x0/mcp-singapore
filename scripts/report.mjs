import { writeFile } from 'node:fs/promises';

export function buildReport(mode,results,now=new Date().toISOString()){
 const counts={pass:0,fail:0,skipped:0,pending:0};for(const r of results){if(!(r.status in counts))throw Error('Unknown verification status');counts[r.status]++;}
 return{tested_at:now,mode,summary:counts,results,untested:results.filter(r=>r.status==='skipped').map(r=>({tool:r.tool,reason:r.reason})),incomplete:results.filter(r=>r.status==='pending').map(r=>r.tool)};
}

/**
 * Writes a "running" report before any setup, then the final one, so an earlier report can never
 * stand for this run. Setup and protocol failures are recorded and make the run fail.
 */
export async function runWithReport({ mode, path, run, describe = String }) {
  const results = [];
  const save = report => writeFile(path, JSON.stringify(report, null, 2) + '\n');
  const started_at = new Date().toISOString();
  await save({ ...buildReport(mode, results, started_at), status: 'running', started_at });
  let setup_error;
  try { await run(results); } catch (error) { setup_error = describe(error); }
  const report = buildReport(mode, results);
  const failed = setup_error !== undefined || !results.length || report.summary.fail > 0 || report.summary.pending > 0;
  const final = { ...report, status: failed ? 'failed' : report.summary.pass ? 'passed' : 'skipped', started_at, ...(setup_error === undefined ? {} : { setup_error }) };
  await save(final);
  return final;
}
