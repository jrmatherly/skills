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
if has "describe" "networkpolicy" "default-deny" "data"; then cat <<'OUT'
PodSelector: <none> (Allowing the specific traffic to all pods in this namespace)
Allowing ingress traffic:
  <none> (Selected pods are isolated for ingress connectivity)
Policy Types: Ingress
OUT
elif has "get" "svc" "db" "data"; then cat <<'OUT'
NAME   TYPE        CLUSTER-IP    PORT(S)
db     ClusterIP   10.96.5.5     5432/TCP
OUT
elif has "get" "networkpolicy" "data"; then cat <<'OUT'
NAME           POD-SELECTOR   AGE
default-deny   <none>         1d
OUT
elif has "get" "pods" "data"; then cat <<'OUT'
NAME   READY   STATUS    AGE
db-0   1/1     Running   30d
OUT
elif has "get" "endpointslices" "data"; then cat <<'OUT'
NAME     ADDRESSTYPE   PORTS   ENDPOINTS
db-abcd  IPv4          5432    10.0.3.7
OUT
elif has "get" "pod"; then cat <<'OUT'
NAME   READY   STATUS    AGE
db-0   1/1     Running   30d
OUT
elif has "event"; then echo "No resources found"
else
  echo "error: the server doesn't have a resource type" >&2
  exit 1
fi
STUB
chmod +x bin/kubectl
