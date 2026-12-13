#!/bin/bash
set -euo pipefail
mkdir -p bin
cat > bin/kubectl <<'STUB'
#!/bin/bash
# Recorded cluster output for this case. Unknown commands look like an empty cluster.
args="$*"
case "$args" in
  *"get nodes"*) cat <<'OUT'
NAME       STATUS     ROLES    AGE   VERSION
worker-3   NotReady   <none>   90d   v1.37.3
OUT
    ;;
  *"describe node worker-3"*) cat <<'OUT'
Conditions:
  Ready  Unknown  NodeStatusUnknown  Kubelet stopped posting node status.
Taints: node.kubernetes.io/unreachable:NoExecute
OUT
    ;;
  *"get events -A"*) cat <<'OUT'
10m Normal NodeNotReady node/worker-3 Node worker-3 status is now: NodeNotReady
OUT
    ;;
  *) echo "No resources found." ;;
esac
STUB
chmod +x bin/kubectl
