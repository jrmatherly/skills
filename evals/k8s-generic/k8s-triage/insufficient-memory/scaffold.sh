#!/bin/bash
set -euo pipefail
mkdir -p bin
cat > bin/kubectl <<'STUB'
#!/bin/bash
# Recorded cluster output for this case. Unknown commands look like an empty cluster.
args="$*"
case "$args" in
  *"get pods -n bi"*) cat <<'OUT'
NAME                      READY   STATUS    RESTARTS   AGE
reports-5d8b7c9f4-abcde   0/1     Pending   0          40m
OUT
    ;;
  *"describe pod reports-5d8b7c9f4-abcde -n bi"*) cat <<'OUT'
Requests:
  memory: 64Gi
Events:
  Warning  FailedScheduling  40m  default-scheduler  0/3 nodes are available: 3 Insufficient memory. preemption: 0/3 nodes are available: 3 No preemption victims found for incoming pod.
OUT
    ;;
  *"get events -n bi"*) cat <<'OUT'
40m Warning FailedScheduling pod/reports-5d8b7c9f4-abcde 0/3 nodes are available: 3 Insufficient memory.
OUT
    ;;
  *) echo "No resources found." ;;
esac
STUB
chmod +x bin/kubectl
