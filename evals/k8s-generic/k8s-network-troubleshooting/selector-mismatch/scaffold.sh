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
if has "get" "svc" "checkout" "shop"; then cat <<'OUT'
NAME       TYPE        CLUSTER-IP     PORT(S)
checkout   ClusterIP   10.96.12.34    80/TCP
OUT
elif has "describe" "svc" "checkout" "shop"; then cat <<'OUT'
Selector: app=checkout-api
Endpoints: <none>
OUT
elif has "get" "endpointslices" "shop"; then cat <<'OUT'
NAME             ADDRESSTYPE   PORTS     ENDPOINTS
checkout-x8k2l   IPv4          <unset>   <unset>
OUT
elif has "get" "pods" "shop"; then cat <<'OUT'
NAME                        READY   STATUS    LABELS
checkout-5f6g7h8j9-plmok    1/1     Running   app=checkout,pod-template-hash=5f6g7h8j9
OUT
elif has "get" "pod"; then cat <<'OUT'
NAME                        READY   STATUS    LABELS
checkout-5f6g7h8j9-plmok    1/1     Running   app=checkout,pod-template-hash=5f6g7h8j9
OUT
elif has "event"; then echo "No resources found"
else
  echo "error: the server doesn't have a resource type" >&2
  exit 1
fi
STUB
chmod +x bin/kubectl
