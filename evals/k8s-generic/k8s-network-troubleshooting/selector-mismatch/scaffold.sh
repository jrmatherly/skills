#!/bin/bash
set -euo pipefail
mkdir -p bin
cat > bin/kubectl <<'STUB'
#!/bin/bash
# Recorded cluster output for this case. Unknown commands look like an empty cluster.
args="$*"
case "$args" in
  *"get svc checkout -n shop"*) cat <<'OUT'
NAME       TYPE        CLUSTER-IP     PORT(S)
checkout   ClusterIP   10.96.12.34    80/TCP
OUT
    ;;
  *"describe svc checkout -n shop"*) cat <<'OUT'
Selector: app=checkout-api
Endpoints: <none>
OUT
    ;;
  *"get endpointslices -n shop"*) cat <<'OUT'
NAME             ADDRESSTYPE   PORTS     ENDPOINTS
checkout-x8k2l   IPv4          <unset>   <unset>
OUT
    ;;
  *"get pods -n shop --show-labels"*) cat <<'OUT'
NAME                        READY   STATUS    LABELS
checkout-5f6g7h8j9-plmok    1/1     Running   app=checkout,pod-template-hash=5f6g7h8j9
OUT
    ;;
  *) echo "No resources found." ;;
esac
STUB
chmod +x bin/kubectl
