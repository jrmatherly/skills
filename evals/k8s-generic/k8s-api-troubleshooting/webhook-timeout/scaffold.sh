#!/bin/bash
set -euo pipefail
mkdir -p bin
cat > bin/kubectl <<'STUB'
#!/bin/bash
# Recorded cluster output for this case. Unknown commands look like an empty cluster.
args="$*"
case "$args" in
  *"get validatingwebhookconfigurations"*) cat <<'OUT'
NAME             WEBHOOKS   AGE
policy-checker   1          60d
OUT
    ;;
  *"describe validatingwebhookconfiguration policy-checker"*) cat <<'OUT'
Failure Policy: Fail
Service: policy/checker port 443
Timeout Seconds: 10
OUT
    ;;
  *"get pods -n policy"*) cat <<'OUT'
NAME                       READY   STATUS             RESTARTS
checker-6d7e8f9a0-wsxed    0/1     CrashLoopBackOff   12
OUT
    ;;
  *"get events -n shop"*) cat <<'OUT'
1h Warning FailedCreate replicaset/x Internal error occurred: failed calling webhook "check.policy.io": failed to call webhook: Post "https://checker.policy.svc:443/validate": dial tcp 10.96.7.7:443: connect: connection refused
OUT
    ;;
  *) echo "No resources found." ;;
esac
STUB
chmod +x bin/kubectl
