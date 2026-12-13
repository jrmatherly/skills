#!/bin/bash
set -euo pipefail
mkdir -p bin
cat > bin/kubectl <<'STUB'
#!/bin/bash
# Recorded cluster output for this case. Unknown commands look like an empty cluster.
args="$*"
case "$args" in
  *"logs deploy/exporter -n monitoring"*) cat <<'OUT'
pods is forbidden: User "system:serviceaccount:monitoring:exporter" cannot list resource "pods" in API group "" in the namespace "shop"
OUT
    ;;
  *"auth can-i list pods -n shop --as=system:serviceaccount:monitoring:exporter"*) cat <<'OUT'
no
OUT
    ;;
  *"get rolebinding -n shop"*) cat <<'OUT'
NAME          ROLE              AGE
app-readers   Role/pod-reader   10d
OUT
    ;;
  *"describe rolebinding app-readers -n shop"*) cat <<'OUT'
Role: Kind Role Name pod-reader
Subjects:
  ServiceAccount  exporter  shop
OUT
    ;;
  *) echo "No resources found." ;;
esac
STUB
chmod +x bin/kubectl
