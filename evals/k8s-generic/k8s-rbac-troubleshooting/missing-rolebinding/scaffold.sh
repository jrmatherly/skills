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
if has "auth" "can-i" "list" "pods" "shop"; then cat <<'OUT'
no
OUT
elif has "describe" "rolebinding" "app-readers" "shop"; then cat <<'OUT'
Role: Kind Role Name pod-reader
Subjects:
  ServiceAccount  exporter  shop
OUT
elif has "logs" "deploy/exporter" "monitoring"; then cat <<'OUT'
pods is forbidden: User "system:serviceaccount:monitoring:exporter" cannot list resource "pods" in API group "" in the namespace "shop"
OUT
elif has "get" "rolebinding" "shop"; then cat <<'OUT'
NAME          ROLE              AGE
app-readers   Role/pod-reader   10d
OUT
elif has "get" "pod"; then cat <<'OUT'
NAMESPACE     NAME                       READY   STATUS    RESTARTS   AGE
kube-system   coredns-6d4b75cb6d-7xk2p   1/1     Running   0          30d
OUT
elif has "event"; then echo "No resources found"
else
  echo "error: the server doesn't have a resource type" >&2
  exit 1
fi
STUB
chmod +x bin/kubectl
