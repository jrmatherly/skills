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
if has "describe" "pod" "frontend-6c7d8e9f0-asdfg" "web"; then cat <<'OUT'
Ports: 3000/TCP
Readiness: http-get http://:8080/healthz delay=0s timeout=1s period=10s
Events:
  Warning  Unhealthy  1m (x120 over 20m)  kubelet  Readiness probe failed: Get "http://10.0.1.5:8080/healthz": dial tcp 10.0.1.5:8080: connect: connection refused
OUT
elif has "get" "pods" "web"; then cat <<'OUT'
NAME                        READY   STATUS    RESTARTS   AGE
frontend-6c7d8e9f0-asdfg    0/1     Running   0          20m
OUT
elif has "get" "events" "web"; then cat <<'OUT'
1m Warning Unhealthy pod/frontend-6c7d8e9f0-asdfg Readiness probe failed: connection refused
OUT
elif has "get" "pod"; then cat <<'OUT'
NAME                        READY   STATUS    RESTARTS   AGE
frontend-6c7d8e9f0-asdfg    0/1     Running   0          20m
OUT
elif has "event"; then cat <<'OUT'
1m Warning Unhealthy pod/frontend-6c7d8e9f0-asdfg Readiness probe failed: connection refused
OUT
else
  echo "error: the server doesn't have a resource type" >&2
  exit 1
fi
STUB
chmod +x bin/kubectl
