#!/bin/bash
set -euo pipefail
mkdir -p bin
cat > bin/kubectl <<'STUB'
#!/bin/bash
# Recorded cluster output for this case. Unknown commands look like an empty cluster.
args="$*"
case "$args" in
  *"get networkpolicy -n data"*) cat <<'OUT'
NAME           POD-SELECTOR   AGE
default-deny   <none>         1d
OUT
    ;;
  *"describe networkpolicy default-deny -n data"*) cat <<'OUT'
PodSelector: <none> (Allowing the specific traffic to all pods in this namespace)
Allowing ingress traffic:
  <none> (Selected pods are isolated for ingress connectivity)
Policy Types: Ingress
OUT
    ;;
  *"get pods -n data"*) cat <<'OUT'
NAME   READY   STATUS    AGE
db-0   1/1     Running   30d
OUT
    ;;
  *"get svc db -n data"*) cat <<'OUT'
NAME   TYPE        CLUSTER-IP    PORT(S)
db     ClusterIP   10.96.5.5     5432/TCP
OUT
    ;;
  *"get endpointslices -n data"*) cat <<'OUT'
NAME     ADDRESSTYPE   PORTS   ENDPOINTS
db-abcd  IPv4          5432    10.0.3.7
OUT
    ;;
  *) echo "No resources found." ;;
esac
STUB
chmod +x bin/kubectl
