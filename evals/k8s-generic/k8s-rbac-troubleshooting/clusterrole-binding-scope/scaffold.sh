#!/bin/bash
set -euo pipefail
mkdir -p bin
cat > bin/kubectl <<'STUB'
#!/bin/bash
# Recorded cluster output for this case. Unknown commands look like an empty cluster.
args="$*"
case "$args" in
  *"logs job/backup -n ops"*) cat <<'OUT'
secrets is forbidden: User "system:serviceaccount:ops:backup" cannot list resource "secrets" in API group "" at the cluster scope
OUT
    ;;
  *"get rolebinding -n ops"*) cat <<'OUT'
NAME            ROLE                        AGE
secret-lister   ClusterRole/secret-lister   3d
OUT
    ;;
  *"get clusterrolebinding"*) cat <<'OUT'
NAME            ROLE                        AGE
cluster-admin   ClusterRole/cluster-admin   900d
OUT
    ;;
  *"auth can-i list secrets -A --as=system:serviceaccount:ops:backup"*) cat <<'OUT'
no
OUT
    ;;
  *) echo "No resources found." ;;
esac
STUB
chmod +x bin/kubectl
