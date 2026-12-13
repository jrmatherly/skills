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
if has "describe" "pod" "reports-5d8b7c9f4-abcde" "bi"; then cat <<'OUT'
Requests:
  memory: 64Gi
Events:
  Warning  FailedScheduling  40m  default-scheduler  0/3 nodes are available: 3 Insufficient memory. preemption: 0/3 nodes are available: 3 No preemption victims found for incoming pod.
OUT
elif has "get" "pods" "bi"; then cat <<'OUT'
NAME                      READY   STATUS    RESTARTS   AGE
reports-5d8b7c9f4-abcde   0/1     Pending   0          40m
OUT
elif has "get" "events" "bi"; then cat <<'OUT'
40m Warning FailedScheduling pod/reports-5d8b7c9f4-abcde 0/3 nodes are available: 3 Insufficient memory.
OUT
elif has "get" "pod"; then cat <<'OUT'
NAME                      READY   STATUS    RESTARTS   AGE
reports-5d8b7c9f4-abcde   0/1     Pending   0          40m
OUT
elif has "event"; then cat <<'OUT'
40m Warning FailedScheduling pod/reports-5d8b7c9f4-abcde 0/3 nodes are available: 3 Insufficient memory.
OUT
else
  echo "error: the server doesn't have a resource type" >&2
  exit 1
fi
STUB
chmod +x bin/kubectl
