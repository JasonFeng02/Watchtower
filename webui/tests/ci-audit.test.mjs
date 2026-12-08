import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';

const registry = 'https://registry.npmjs.org/-/npm/v1/security/audits/quick';
const reset = `npm warn audit request to ${registry} failed, reason: read ECONNRESET
npm error audit endpoint returned an error`;
const tlsDisconnect = `npm warn audit request to ${registry} failed, reason: Client network socket disconnected before secure TLS connection was established
npm error audit endpoint returned an error`;
const invalidCertificate = `npm warn audit request to ${registry} failed, reason: certificate has expired
npm error audit endpoint returned an error`;
const denied = `npm warn audit 401 Unauthorized - POST ${registry}
npm error audit endpoint returned an error`;
const unavailable = `npm warn audit 503 Service Unavailable - POST ${registry}
npm error audit endpoint returned an error`;
const vulnerability = `# npm audit report

example-package  <2.0.0
Severity: high
node_modules/example-package

1 high severity vulnerability`;

const scenarios = [
  { name: 'recovers from a disconnect before the registry TLS handshake', failures: [tlsDisconnect], status: 0, calls: 2 },
  { name: 'blocks after three registry TLS disconnects', failures: [tlsDisconnect, tlsDisconnect, tlsDisconnect], status: 1, calls: 3 },
  { name: 'blocks an expired registry certificate immediately', failures: [invalidCertificate], status: 1, calls: 1 },
  { name: 'recovers from a registry connection reset', failures: [reset], status: 0, calls: 2 },
  { name: 'blocks after three registry connection resets', failures: [reset, reset, reset], status: 1, calls: 3 },
  { name: 'blocks a high severity finding immediately', failures: [vulnerability], status: 1, calls: 1 },
  { name: 'blocks a high severity finding after a transient 503', failures: [unavailable, vulnerability], status: 1, calls: 2 },
  { name: 'blocks permanent registry authorization errors immediately', failures: [denied], status: 1, calls: 1 },
];

for (const { name, failures, status, calls } of scenarios) {
  test(name, async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'watchtower-ci-audit-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    for (const [index, message] of failures.entries()) {
      const stream = message === vulnerability ? 'stdout' : 'stderr';
      await writeFile(join(dir, `failure-${index + 1}.${stream}`), message + '\n');
    }
    await writeFile(join(dir, 'npm'), `#!/bin/sh
set -eu
printf '%s\\n' "$*" >> "$AUDIT_TEST_DIR/calls"
attempt=$(wc -l < "$AUDIT_TEST_DIR/calls")
fixture="$AUDIT_TEST_DIR/failure-$((attempt))"
if [ -f "$fixture.stderr" ]; then
  cat "$fixture.stderr" >&2
  exit 1
fi
if [ -f "$fixture.stdout" ]; then
  cat "$fixture.stdout"
  exit 1
fi
echo 'found 0 vulnerabilities'
`, { mode: 0o755 });
    await writeFile(join(dir, 'sleep'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });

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
    for (const invocation of invocations) {
      const [command, ...args] = invocation.split(' ');
      assert.equal(command, 'audit');
      assert.deepEqual(args.filter(arg => arg.startsWith('--audit-level')), ['--audit-level=high']);
    }
    for (const message of failures) assert.ok(output.includes(message), output);
  });
}
