import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = async (path: string) => JSON.parse(await readFile(new URL(`../${path}`, import.meta.url), 'utf8'));

test('registry entry matches the npm package', async () => {
  const [pkg, server] = await Promise.all([read('package.json'), read('server.json')]);
  assert.equal(server.name, pkg.mcpName);
  assert.equal(server.version, pkg.version);
  assert.deepEqual(server.packages.map((p: Record<string, unknown>) => [p.identifier, p.version]), [[pkg.name, pkg.version]]);
  assert.ok(server.description.length <= 100);
  assert.ok(server.packages[0].environmentVariables.every((v: Record<string, unknown>) => v.isSecret === true && v.isRequired === false && !('value' in v) && !('default' in v)));
});
