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
if has "auth" "can-i" "list" "secrets"; then cat <<'OUT'
no
OUT
elif has "logs" "job/backup" "ops"; then cat <<'OUT'
secrets is forbidden: User "system:serviceaccount:ops:backup" cannot list resource "secrets" in API group "" at the cluster scope
OUT
elif has "get" "rolebinding" "ops"; then cat <<'OUT'
NAME            ROLE                        AGE
secret-lister   ClusterRole/secret-lister   3d
OUT
elif has "get" "clusterrolebinding"; then cat <<'OUT'
NAME            ROLE                        AGE
cluster-admin   ClusterRole/cluster-admin   900d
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
