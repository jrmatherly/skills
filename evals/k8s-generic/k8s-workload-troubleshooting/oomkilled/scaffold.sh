#!/bin/bash
set -euo pipefail
mkdir -p bin
cat > bin/kubectl <<'STUB'
#!/bin/bash
# Recorded cluster output for this case. Unknown commands look like an empty cluster.
args="$*"
case "$args" in
  *"get pods -n web"*) cat <<'OUT'
NAME                     READY   STATUS    RESTARTS      AGE
cache-7b8c9d6f5-zxcvb    1/1     Running   14 (2m ago)   1h
OUT
    ;;
  *"describe pod cache-7b8c9d6f5-zxcvb -n web"*) cat <<'OUT'
Last State:     Terminated
  Reason:       OOMKilled
  Exit Code:    137
Limits:
  memory: 256Mi
OUT
    ;;
  *"get events -n web"*) cat <<'OUT'
2m Warning BackOff pod/cache-7b8c9d6f5-zxcvb Back-off restarting failed container
OUT
    ;;
  *) echo "No resources found." ;;
esac
STUB
chmod +x bin/kubectl
