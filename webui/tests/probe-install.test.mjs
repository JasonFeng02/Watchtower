import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:https';
import { promisify } from 'node:util';
import { transformWithEsbuild } from 'vite';

const exec = promisify(execFile);
const source = await readFile(new URL('../src/lib/probeInstall.ts', import.meta.url), 'utf8');
const { code } = await transformWithEsbuild(source, 'probeInstall.ts', { loader: 'ts' });
const { probeInstallCommand } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);

test('deployment command rejects untrusted shell data and HTTP', () => {
  for (const args of [['http://example.test', 'token', ''], ['https://a.test', "token'", ''], ['https://a.test', 'token', '$(false)']]) {
    assert.throws(() => probeInstallCommand(...args, 'shared'));
  }
});

test('private HTTPS bootstrap uses only the supplied CA, refuses redirects and cleans up', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'probe-web-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const args = ['req', '-x509', '-nodes', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:P-256', '-days', '1', '-subj', '/CN=test', '-addext', 'subjectAltName=IP:127.0.0.1'];
  for (const id of ['local','other']) {
    await exec('openssl', [...args, '-keyout', id+'.key', '-out', id+'.crt'], { cwd: dir });
  }
  const cert = await readFile(join(dir, 'local.crt'));
  let redirect = false;
  const requests = [];
  const server = createServer({ cert, key: await readFile(join(dir, 'local.key')) }, (req, res) => {
    requests.push([req.url, req.headers['x-probe-token']]);
    if (redirect) res.writeHead(302, { Location: '/unexpected' });
    res.end('printf "test-install:%s" "$2"');
  });
  await new Promise((resolve,reject)=>server.once('error', reject).listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  const origin = `https://127.0.0.1:${server.address().port}`;
  const run = (root, mode='shared') => {
    const command = probeInstallCommand(origin, 'test-token', root.toString('base64'), mode);
    assert.doesNotMatch(command, /--insecure|\s-k\b/);
    // Run only the local test response, never call sudo or install anything.
    return exec('bash', ['-c', `sudo() { "$@"; }; ${command}`], { env: {...process.env, TMPDIR:dir, NO_PROXY:'127.0.0.1'} });
  };
  const original = await readdir(dir);
  assert.equal((await run(cert)).stdout, 'test-install:shared');
  assert.equal((await run(cert,'isolated')).stdout, 'test-install:isolated');
  await assert.rejects(run(await readFile(join(dir, 'other.crt'))));
  redirect = true;
  await assert.rejects(run(cert));
  assert.deepEqual(requests, Array(3).fill(['/api/v1/prober/install.sh','test-token']));
  assert.deepEqual(await readdir(dir),original);
});
