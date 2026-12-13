#!/bin/bash
set -euo pipefail
mkdir -p bin
cat > bin/kubectl <<'STUB'
#!/bin/bash
# Recorded cluster output for this case. Unknown commands look like an empty cluster.
args="$*"
case "$args" in
  *"get nodes"*) cat <<'OUT'
NAME       STATUS   ROLES    AGE   VERSION
worker-1   Ready    <none>   90d   v1.37.3
worker-2   Ready    <none>   90d   v1.37.3
OUT
    ;;
  *"describe node worker-2"*) cat <<'OUT'
Conditions:
  DiskPressure  True  KubeletHasDiskPressure  kubelet has disk pressure
Taints: node.kubernetes.io/disk-pressure:NoSchedule
Events:
  Warning  EvictionThresholdMet  5m  kubelet  Attempting to reclaim ephemeral-storage
OUT
    ;;
  *"get events -A"*) cat <<'OUT'
5m Warning Evicted pod/logs-abc The node was low on resource: ephemeral-storage.
OUT
    ;;
  *) echo "No resources found." ;;
esac
STUB
chmod +x bin/kubectl
