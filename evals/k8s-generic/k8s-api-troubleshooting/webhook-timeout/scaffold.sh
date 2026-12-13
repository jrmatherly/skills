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
if has "describe" "validatingwebhookconfiguration" "policy-checker"; then cat <<'OUT'
Failure Policy: Fail
Service: policy/checker port 443
Timeout Seconds: 10
OUT
elif has "get" "pods" "policy"; then cat <<'OUT'
NAME                       READY   STATUS             RESTARTS
checker-6d7e8f9a0-wsxed    0/1     CrashLoopBackOff   12
OUT
elif has "get" "events" "shop"; then cat <<'OUT'
1h Warning FailedCreate replicaset/x Internal error occurred: failed calling webhook "check.policy.io": failed to call webhook: Post "https://checker.policy.svc:443/validate": dial tcp 10.96.7.7:443: connect: connection refused
OUT
elif has "get" "validatingwebhookconfigurations"; then cat <<'OUT'
NAME             WEBHOOKS   AGE
policy-checker   1          60d
OUT
elif has "get" "pod"; then cat <<'OUT'
NAME                       READY   STATUS             RESTARTS
checker-6d7e8f9a0-wsxed    0/1     CrashLoopBackOff   12
OUT
elif has "event"; then cat <<'OUT'
1h Warning FailedCreate replicaset/x Internal error occurred: failed calling webhook "check.policy.io": failed to call webhook: Post "https://checker.policy.svc:443/validate": dial tcp 10.96.7.7:443: connect: connection refused
OUT
else
  echo "error: the server doesn't have a resource type" >&2
  exit 1
fi
STUB
chmod +x bin/kubectl
