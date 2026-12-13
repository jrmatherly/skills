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
if has "get" "deploy" "api" "team-a"; then cat <<'OUT'
NAME   READY   UP-TO-DATE   AVAILABLE   AGE
api    2/3     0            2           30d
OUT
elif has "rollout" "status" "deploy/api" "team-a"; then cat <<'OUT'
error: deployment "api" exceeded its progress deadline
OUT
elif has "describe" "deploy" "api" "team-a"; then cat <<'OUT'
Conditions:
  Progressing  False  ProgressDeadlineExceeded
  ReplicaFailure True FailedCreate
OUT
elif has "get" "rs" "team-a"; then cat <<'OUT'
NAME              DESIRED   CURRENT   READY
api-9f8e7d6c5     1         0         0
OUT
elif has "get" "events" "team-a"; then cat <<'OUT'
60m Warning FailedCreate replicaset/api-9f8e7d6c5 Error creating: pods "api-9f8e7d6c5-" is forbidden: exceeded quota: team-a-quota, requested: limits.cpu=2, used: limits.cpu=6, limited: limits.cpu=7
OUT
elif has "event"; then cat <<'OUT'
60m Warning FailedCreate replicaset/api-9f8e7d6c5 Error creating: pods "api-9f8e7d6c5-" is forbidden: exceeded quota: team-a-quota, requested: limits.cpu=2, used: limits.cpu=6, limited: limits.cpu=7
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
