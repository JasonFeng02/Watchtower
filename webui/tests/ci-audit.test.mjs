import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';

const registry = 'https://registry.npmjs.org/-/npm/v1/security/advisories/bulk';
const emptyReason = {
  stdout: 'undefined',
  stderr: `npm warn audit request to ${registry} failed, reason:
npm error audit endpoint returned an error`,
};
const reset = `npm warn audit request to ${registry} failed, reason: read ECONNRESET
npm error audit endpoint returned an error`;
const timeout = `npm warn audit request to ${registry} failed, reason: Timeout connecting to host \`registry.npmjs.org:443\`
npm error audit endpoint returned an error`;
const requestTimeout = `npm warn audit network timeout at: ${registry}
npm error audit endpoint returned an error`;
const invalidTree = {
  stdout: 'Invalid package tree',
  stderr: `npm warn audit 400 Bad Request - POST ${registry} - Invalid package tree
npm error audit endpoint returned an error`,
};
const tlsDisconnect = `npm warn audit request to ${registry} failed, reason: Client network socket disconnected before secure TLS connection was established
npm error audit endpoint returned an error`;
const invalidCertificate = `npm warn audit request to ${registry} failed, reason: certificate has expired
npm error audit endpoint returned an error`;
const denied = `npm warn audit 401 Unauthorized - POST ${registry}
npm error audit endpoint returned an error`;
const unavailable = `npm warn audit 503 Service Unavailable - POST ${registry}
npm error audit endpoint returned an error`;
const vulnerability = { stdout: `# npm audit report

example-package  <2.0.0
Severity: high
node_modules/example-package

1 high severity vulnerability` };

const scenarios = [
  { name: 'recovers when npm omits the reason for the registry audit request failure', failures: [emptyReason], status: 0, calls: 2 },
  { name: 'blocks after three registry audit failures with no reason', failures: [emptyReason, emptyReason, emptyReason], status: 1, calls: 3 },
  { name: 'blocks a high severity finding after an audit failure with no reason', failures: [emptyReason, vulnerability], status: 1, calls: 2 },
  { name: 'blocks an unclassified audit endpoint error immediately', failures: ['npm error audit endpoint returned an error'], status: 1, calls: 1 },
  { name: 'recovers from a bulk advisory request timeout', failures: [timeout], status: 0, calls: 2 },
  { name: 'recovers when the bulk advisory endpoint exceeds the fetch timeout', failures: [requestTimeout], status: 0, calls: 2 },
  { name: 'recovers on the last attempt after two bulk request timeouts', failures: [requestTimeout, requestTimeout], status: 0, calls: 3 },
  { name: 'reports an incomplete audit after three bulk request timeouts', failures: [requestTimeout, requestTimeout, requestTimeout], status: 1, calls: 3, incomplete: true },
  { name: 'blocks a high severity finding after two bulk request timeouts', failures: [requestTimeout, requestTimeout, vulnerability], status: 1, calls: 3 },
  { name: 'blocks after three bulk advisory request timeouts', failures: [timeout, timeout, timeout], status: 1, calls: 3 },
  { name: 'blocks a bulk advisory 400 Invalid package tree immediately', failures: [invalidTree], status: 1, calls: 1 },
  { name: 'recovers from a disconnect before the registry TLS handshake', failures: [tlsDisconnect], status: 0, calls: 2 },
  { name: 'blocks after three registry TLS disconnects', failures: [tlsDisconnect, tlsDisconnect, tlsDisconnect], status: 1, calls: 3 },
  { name: 'blocks an expired registry certificate immediately', failures: [invalidCertificate], status: 1, calls: 1 },
  { name: 'recovers from a registry connection reset', failures: [reset], status: 0, calls: 2 },
  { name: 'blocks after three registry connection resets', failures: [reset, reset, reset], status: 1, calls: 3 },
  { name: 'blocks a high severity finding immediately', failures: [vulnerability], status: 1, calls: 1 },
  { name: 'blocks a high severity finding after a transient 503', failures: [unavailable, vulnerability], status: 1, calls: 2 },
  { name: 'blocks permanent registry authorization errors immediately', failures: [denied], status: 1, calls: 1 },
];

for (const { name, failures, status, calls, incomplete } of scenarios) {
  test(name, async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'watchtower-ci-audit-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const fixtures = failures.map(failure => typeof failure === 'string' ? { stderr: failure } : failure);
    for (const [index, fixture] of fixtures.entries()) {
      for (const [stream, message] of Object.entries(fixture)) {
        await writeFile(join(dir, `failure-${index + 1}.${stream}`), message + '\n');
      }
    }
    await writeFile(join(dir, 'npm'), `#!/bin/sh
set -eu
printf '%s\\n' "$*" >> "$AUDIT_TEST_DIR/calls"
attempt=$(wc -l < "$AUDIT_TEST_DIR/calls")
fixture="$AUDIT_TEST_DIR/failure-$((attempt))"
if [ -f "$fixture.stdout" ] || [ -f "$fixture.stderr" ]; then
  if [ -f "$fixture.stdout" ]; then cat "$fixture.stdout"; fi
  if [ -f "$fixture.stderr" ]; then cat "$fixture.stderr" >&2; fi
  exit 1
fi
echo 'found 0 vulnerabilities'
`, { mode: 0o755 });
    await writeFile(join(dir, 'delays'), '');
    await writeFile(join(dir, 'sleep'), '#!/bin/sh\necho "$1" >> "$AUDIT_TEST_DIR/delays"\n', { mode: 0o755 });

    const result = spawnSync('sh', ['scripts/ci-audit.sh'], {
      cwd: new URL('../', import.meta.url),
      env: {
        ...process.env,
        PATH: dir + delimiter + process.env.PATH,
        AUDIT_TEST_DIR: dir,
      },
      encoding: 'utf8',
      timeout: 5000,
    });
    assert.ifError(result.error);
    const output = result.stdout + result.stderr;
    assert.equal(result.status, status, output);
    const invocations = (await readFile(join(dir, 'calls'), 'utf8')).trim().split('\n');
    assert.equal(invocations.length, calls, output);
    const delays = (await readFile(join(dir, 'delays'), 'utf8')).split('\n').filter(Boolean);
    assert.deepEqual(delays, ['5', '10'].slice(0, calls - 1), output);
    if (incomplete) assert.match(result.stderr, /npm audit could not complete after 3 registry request failures/);
    if (status === 0 || failures.includes(vulnerability)) assert.doesNotMatch(result.stderr, /npm audit could not complete/);
    for (const [index, invocation] of invocations.entries()) {
      const [command, ...args] = invocation.split(' ');
      assert.equal(command, 'audit');
      assert.deepEqual(args.filter(arg => arg.startsWith('--audit-level')), ['--audit-level=high']);
      assert.deepEqual(args.filter(arg => arg.startsWith('--fetch-timeout')), [`--fetch-timeout=${[30000, 60000, 120000][index]}`]);
    }
    for (const fixture of fixtures) {
      if (fixture.stdout) assert.ok(result.stdout.includes(fixture.stdout), output);
      if (fixture.stderr) assert.ok(result.stderr.includes(fixture.stderr), output);
    }
  });
}
