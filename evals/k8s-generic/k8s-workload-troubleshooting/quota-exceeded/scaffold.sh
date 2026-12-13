#!/bin/bash
set -euo pipefail
mkdir -p bin
cat > bin/kubectl <<'STUB'
#!/bin/bash
# Recorded cluster output for this case. Unknown commands look like an empty cluster.
args="$*"
case "$args" in
  *"get deploy api -n team-a"*) cat <<'OUT'
NAME   READY   UP-TO-DATE   AVAILABLE   AGE
api    2/3     0            2           30d
OUT
    ;;
  *"rollout status deploy/api -n team-a"*) cat <<'OUT'
error: deployment "api" exceeded its progress deadline
OUT
    ;;
  *"describe deploy api -n team-a"*) cat <<'OUT'
Conditions:
  Progressing  False  ProgressDeadlineExceeded
  ReplicaFailure True FailedCreate
OUT
    ;;
  *"get rs -n team-a"*) cat <<'OUT'
NAME              DESIRED   CURRENT   READY
api-9f8e7d6c5     1         0         0
OUT
    ;;
  *"get events -n team-a"*) cat <<'OUT'
60m Warning FailedCreate replicaset/api-9f8e7d6c5 Error creating: pods "api-9f8e7d6c5-" is forbidden: exceeded quota: team-a-quota, requested: limits.cpu=2, used: limits.cpu=6, limited: limits.cpu=7
OUT
    ;;
  *) echo "No resources found." ;;
esac
STUB
chmod +x bin/kubectl
