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
if has "describe" "pod" "worker-6f7d8c9b4-qwert" "jobs"; then cat <<'OUT'
Image: ghcr.io/example/worker:2.1.0
Events:
  Warning  Failed  14m  kubelet  Failed to pull image "ghcr.io/example/worker:2.1.0": failed to authorize: failed to fetch anonymous token: unexpected status: 401 Unauthorized
OUT
elif has "get" "pods" "jobs"; then cat <<'OUT'
NAME                      READY   STATUS             RESTARTS   AGE
worker-6f7d8c9b4-qwert    0/1     ImagePullBackOff   0          15m
OUT
elif has "get" "events" "jobs"; then cat <<'OUT'
14m Warning Failed pod/worker-6f7d8c9b4-qwert Failed to pull image: 401 Unauthorized
OUT
elif has "get" "pod"; then cat <<'OUT'
NAME                      READY   STATUS             RESTARTS   AGE
worker-6f7d8c9b4-qwert    0/1     ImagePullBackOff   0          15m
OUT
elif has "event"; then cat <<'OUT'
14m Warning Failed pod/worker-6f7d8c9b4-qwert Failed to pull image: 401 Unauthorized
OUT
else
  echo "error: the server doesn't have a resource type" >&2
  exit 1
fi
STUB
chmod +x bin/kubectl
