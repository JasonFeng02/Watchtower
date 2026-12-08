#!/bin/sh
set -eu

# npm's registry client does not retry the audit POST after a network failure.
errors=$(mktemp)
trap 'rm -f "$errors"' EXIT
diagnostic='^npm (warn audit|error code|err! code)[[:space:]]+'
network_error='ECONNRESET|ETIMEDOUT|ESOCKETTIMEDOUT|EAI_AGAIN|ENOTFOUND|ECONNREFUSED|socket hang up|network timeout|response timeout'
tls_disconnect='Client network socket disconnected before secure TLS connection was established'
for attempt in 1 2 3; do
  status=0
  npm audit --audit-level=high --fetch-timeout=30000 --color=false 2>"$errors" || status=$?
  cat "$errors" >&2
  if [ "$status" -eq 0 ]; then
    exit 0
  fi
  if [ "$attempt" -eq 3 ] || ! grep -Eiq \
    -e "${diagnostic}.*($network_error|$tls_disconnect)" \
    -e "${diagnostic}E?(408|429|5[0-9][0-9])([[:space:]]|$)" "$errors"; then
    exit "$status"
  fi
  delay=$((attempt * 5))
  echo "npm audit registry request failed on attempt $attempt/3. Retrying in ${delay}s." >&2
  sleep "$delay"
done
