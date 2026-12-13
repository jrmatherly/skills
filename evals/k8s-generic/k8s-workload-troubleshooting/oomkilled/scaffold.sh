#!/bin/bash
set -euo pipefail
mkdir -p bin
cat > bin/kubectl <<'STUB'
#!/bin/bash
# Recorded cluster output for this case. A request matches when every token
# of an entry starts a word in it, in any order; anything else fails like a real
# kubectl asked for an unknown resource.
args=" ${*//deployment\//deploy/} "
has() { for t in "$@"; do [[ "$args" == *" $t"* ]] || return 1; done; }
if has "describe" "pod" "cache-7b8c9d6f5-zxcvb" "web"; then cat <<'OUT'
Last State:     Terminated
  Reason:       OOMKilled
  Exit Code:    137
Limits:
  memory: 256Mi
OUT
elif has "get" "pods" "web"; then cat <<'OUT'
NAME                     READY   STATUS    RESTARTS      AGE
cache-7b8c9d6f5-zxcvb    1/1     Running   14 (2m ago)   1h
OUT
elif has "get" "events" "web"; then cat <<'OUT'
2m Warning BackOff pod/cache-7b8c9d6f5-zxcvb Back-off restarting failed container
OUT
elif has "get" "pod"; then cat <<'OUT'
NAME                     READY   STATUS    RESTARTS      AGE
cache-7b8c9d6f5-zxcvb    1/1     Running   14 (2m ago)   1h
OUT
elif has "event"; then cat <<'OUT'
2m Warning BackOff pod/cache-7b8c9d6f5-zxcvb Back-off restarting failed container
OUT
else
  echo "error: the server doesn't have a resource type" >&2
  exit 1
fi
STUB
chmod +x bin/kubectl
