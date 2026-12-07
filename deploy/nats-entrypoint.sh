#!/bin/sh
# Validate generated identities before reloading; run without a Docker socket.
set -eu

auth_file=${NATS_AUTH_FILE:-/etc/nats/auth/authorization.conf}
if [ ! -r "$auth_file" ]; then
    echo "NATS authorization include is missing or unreadable: $auth_file" >&2
    exit 1
fi

# NATS parses environment references as config values. Quote digit-leading
# hex secrets (e.g. 3e1...) so the broker reads the exact password string.
case ${NATS_AUTH_TOKEN-} in
    *[!0123456789abcdefABCDEF]*) ;;
    [0-9]*) export NATS_AUTH_TOKEN="\"$NATS_AUTH_TOKEN\"" ;;
esac

if [ "$#" -eq 0 ]; then
    set -- nats-server --config /etc/nats/nats.conf
fi
for arg do
    if [ "$arg" = "-t" ]; then
        exec "$@"
    fi
done

previous=$(cksum "$auth_file")
"$@" -t
"$@" &
server_pid=$!
watcher_pid=

reload() {
    if "$@" -t >/dev/null 2>&1; then
        kill -HUP "$server_pid" 2>/dev/null || true
    else
        echo "NATS configuration validation failed; keeping active authorization" >&2
    fi
}
trap '
    trap - TERM INT HUP
    kill -TERM "$server_pid" 2>/dev/null || true
    kill -TERM "$watcher_pid" 2>/dev/null || true
    wait "$server_pid" 2>/dev/null || true
    wait "$watcher_pid" 2>/dev/null || true
    exit 0
' TERM INT
# External HUP is handled by the same validation path as generated file changes.
trap 'reload "$@"' HUP

(
    while kill -0 "$server_pid" 2>/dev/null; do
        sleep 1
        current=$(cksum "$auth_file" 2>/dev/null) || continue
        if [ "$current" != "$previous" ]; then
            reload "$@"
            # Retry only after another file change, so a bad include cannot flood logs.
            previous=$current
        fi
    done
) &
watcher_pid=$!

status=0
while kill -0 "$server_pid" 2>/dev/null; do
    status=0
    wait "$server_pid" || status=$?
done
kill -TERM "$watcher_pid" 2>/dev/null || true
wait "$watcher_pid" 2>/dev/null || true
exit "$status"
