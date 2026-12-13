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
if has "describe" "node" "worker-2"; then cat <<'OUT'
Conditions:
  DiskPressure  True  KubeletHasDiskPressure  kubelet has disk pressure
Taints: node.kubernetes.io/disk-pressure:NoSchedule
Events:
  Warning  EvictionThresholdMet  5m  kubelet  Attempting to reclaim ephemeral-storage
OUT
elif has "get" "nodes"; then cat <<'OUT'
NAME       STATUS   ROLES    AGE   VERSION
worker-1   Ready    <none>   90d   v1.37.3
worker-2   Ready    <none>   90d   v1.37.3
OUT
elif has "get" "events"; then cat <<'OUT'
5m Warning Evicted pod/logs-abc The node was low on resource: ephemeral-storage.
OUT
elif has "event"; then cat <<'OUT'
5m Warning Evicted pod/logs-abc The node was low on resource: ephemeral-storage.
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
