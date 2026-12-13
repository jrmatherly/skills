#!/bin/bash
set -euo pipefail
mkdir -p bin
cat > bin/kubectl <<'STUB'
#!/bin/bash
# Recorded cluster output for this case. Unknown commands look like an empty cluster.
args="$*"
case "$args" in
  *"get pods -n web"*) cat <<'OUT'
NAME                        READY   STATUS    RESTARTS   AGE
frontend-6c7d8e9f0-asdfg    0/1     Running   0          20m
OUT
    ;;
  *"describe pod frontend-6c7d8e9f0-asdfg -n web"*) cat <<'OUT'
Ports: 3000/TCP
Readiness: http-get http://:8080/healthz delay=0s timeout=1s period=10s
Events:
  Warning  Unhealthy  1m (x120 over 20m)  kubelet  Readiness probe failed: Get "http://10.0.1.5:8080/healthz": dial tcp 10.0.1.5:8080: connect: connection refused
OUT
    ;;
  *"get events -n web"*) cat <<'OUT'
1m Warning Unhealthy pod/frontend-6c7d8e9f0-asdfg Readiness probe failed: connection refused
OUT
    ;;
  *) echo "No resources found." ;;
esac
STUB
chmod +x bin/kubectl
