#!/bin/bash
set -euo pipefail
mkdir -p bin
cat > bin/kubectl <<'STUB'
#!/bin/bash
# Recorded cluster output for this case. Unknown commands look like an empty cluster.
args="$*"
case "$args" in
  *"get nodes"*) cat <<'OUT'
NAME       STATUS                     ROLES    AGE   VERSION
worker-1   Ready,SchedulingDisabled   <none>   90d   v1.37.3
worker-2   Ready                      <none>   90d   v1.37.3
OUT
    ;;
  *"describe node worker-1"*) cat <<'OUT'
Unschedulable: true
Taints: node.kubernetes.io/unschedulable:NoSchedule
Annotations: maintenance-by: ops
OUT
    ;;
  *"get events -A"*) cat <<'OUT'
2d Normal NodeNotSchedulable node/worker-1 Node worker-1 status is now: NodeNotSchedulable
OUT
    ;;
  *) echo "No resources found." ;;
esac
STUB
chmod +x bin/kubectl
