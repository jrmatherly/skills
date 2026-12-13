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
if has "describe" "svc" "search" "web"; then cat <<'OUT'
Selector: app=search
Port: http 80/TCP
TargetPort: 9200/TCP
Endpoints: 10.0.2.8:9200
OUT
elif has "get" "pods" "web" "wide"; then cat <<'OUT'
NAME                   READY   STATUS    IP
search-7d8e9f0a1-qaz   1/1     Running   10.0.2.8
OUT
elif has "describe" "pod" "search-7d8e9f0a1-qaz" "web"; then cat <<'OUT'
Containers:
  search:
    Port: 8080/TCP
OUT
elif has "logs" "search-7d8e9f0a1-qaz" "web"; then cat <<'OUT'
server listening on :8080
OUT
elif has "get" "pod"; then cat <<'OUT'
NAME                   READY   STATUS    IP
search-7d8e9f0a1-qaz   1/1     Running   10.0.2.8
OUT
elif has "event"; then echo "No resources found"
else
  echo "error: the server doesn't have a resource type" >&2
  exit 1
fi
STUB
chmod +x bin/kubectl
