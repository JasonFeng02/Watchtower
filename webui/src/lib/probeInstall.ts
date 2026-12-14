// The admin console is the trust anchor for the first request. Supply only the
// public CA and never send a token to a redirect or execute a partial response.
export function probeInstallCommand(origin: string, token: string, ca: string, network: 'shared' | 'isolated') {
  const url = new URL('/api/v1/prober/install.sh', origin);
  if (url.protocol !== 'https:' || url.username || url.password || url.href.includes("'") ||
      !/^[a-zA-Z0-9_-]+$/.test(token) || !/^[a-zA-Z0-9+/]*={0,2}$/.test(ca)) {
    throw new Error('Invalid probe deployment parameters');
  }
  const target = `"$d/install.sh"`;
  const fetch = `fetch() { printf 'X-Probe-Token: %s\\n' '${token}' | curl -q --proto '=https' --tlsv1.2 -fsSL --max-redirs 0 --header @- -o ${target} "$@" '${url.href}'; }`;
  return [
    '(set -eu',
    'umask 077',
    'd=$(mktemp -d)',
    `trap 'rm -f -- "$d/ca.crt" "$d/install.sh"; rmdir -- "$d"' EXIT`,
    fetch,
    ...(ca ? [
      `printf '%s' '${ca}' | base64 -d > "$d/ca.crt"`,
      `fetch --cacert "$d/ca.crt" 2>/dev/null || { rc=$?; if [ "$rc" = 60 ]; then fetch; else echo "HTTPS download failed ($rc)" >&2; exit "$rc"; fi; }`,
    ] : ['fetch']),
    `sudo bash -s -- --network ${network === 'isolated' ? 'isolated' : 'shared'} < ${target})`,
  ].join('; ');
}
