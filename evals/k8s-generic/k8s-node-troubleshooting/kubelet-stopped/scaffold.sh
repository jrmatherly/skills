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
if has "describe" "node" "worker-3"; then cat <<'OUT'
Conditions:
  Ready  Unknown  NodeStatusUnknown  Kubelet stopped posting node status.
Taints: node.kubernetes.io/unreachable:NoExecute
OUT
elif has "get" "nodes"; then cat <<'OUT'
NAME       STATUS     ROLES    AGE   VERSION
worker-3   NotReady   <none>   90d   v1.37.3
OUT
elif has "get" "events"; then cat <<'OUT'
10m Normal NodeNotReady node/worker-3 Node worker-3 status is now: NodeNotReady
OUT
elif has "event"; then cat <<'OUT'
10m Normal NodeNotReady node/worker-3 Node worker-3 status is now: NodeNotReady
OUT
elif has "get" "pod"; then cat <<'OUT'
NAMESPACE     NAME                       READY   STATUS    RESTARTS   AGE
kube-system   coredns-6d4b75cb6d-7xk2p   1/1     Running   0          30d
OUT
else
  echo "error: the server doesn't have a resource type" >&2
  exit 1
fi
STUB
chmod +x bin/kubectl
