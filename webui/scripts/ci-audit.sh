#!/bin/sh
set -eu

# npm's registry client does not retry the audit POST after a network failure.
errors=$(mktemp)
trap 'rm -f "$errors"' EXIT
bulk_url='https?://[^[:space:]]+/-/npm/v1/security/advisories/bulk'
request_failure="^npm warn audit request to $bulk_url failed, reason:[[:space:]]*"
network_code='ECONNRESET|ETIMEDOUT|ESOCKETTIMEDOUT|EAI_AGAIN|ENOTFOUND|ECONNREFUSED|ECONNECTIONTIMEOUT|EIDLETIMEOUT|ERESPONSETIMEOUT|ETRANSFERTIMEOUT'
network_message='socket hang up|network timeout|response timeout|socket timeout|timeout connecting to host|idle timeout|transfer timeout'
tls_disconnect='Client network socket disconnected before secure TLS connection was established'
transient_http='408|429|5[0-9][0-9]'
for attempt in 1 2 3; do
  status=0
  npm audit --audit-level=high --fetch-timeout=30000 --color=false 2>"$errors" || status=$?
  cat "$errors" >&2
  if [ "$status" -eq 0 ]; then
    exit 0
  fi
  if [ "$attempt" -eq 3 ] || ! grep -Eiq \
    -e "${request_failure}$" \
    -e "${request_failure}.*($network_code|$network_message|$tls_disconnect)" \
    -e "^npm warn audit (network timeout at:|response timeout while trying to fetch) $bulk_url([[:space:]]|$)" \
    -e "^npm warn audit ($transient_http) .* - POST $bulk_url([[:space:]]|$)" \
    -e "^npm (error|err!) code ($network_code|E($transient_http))([[:space:]]|$)" "$errors"; then
    exit "$status"
  fi
  delay=$((attempt * 5))
  echo "npm audit registry request failed on attempt $attempt/3. Retrying in ${delay}s." >&2
  sleep "$delay"
done
