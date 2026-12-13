#!/bin/bash
set -euo pipefail
mkdir -p bin
cat > bin/kubectl <<'STUB'
#!/bin/bash
# Recorded cluster output for this case. Unknown commands look like an empty cluster.
args="$*"
case "$args" in
  *"get pods -n jobs"*) cat <<'OUT'
NAME                      READY   STATUS             RESTARTS   AGE
worker-6f7d8c9b4-qwert    0/1     ImagePullBackOff   0          15m
OUT
    ;;
  *"describe pod worker-6f7d8c9b4-qwert -n jobs"*) cat <<'OUT'
Image: ghcr.io/example/worker:2.1.0
Events:
  Warning  Failed  14m  kubelet  Failed to pull image "ghcr.io/example/worker:2.1.0": failed to authorize: failed to fetch anonymous token: unexpected status: 401 Unauthorized
OUT
    ;;
  *"get events -n jobs"*) cat <<'OUT'
14m Warning Failed pod/worker-6f7d8c9b4-qwert Failed to pull image: 401 Unauthorized
OUT
    ;;
  *) echo "No resources found." ;;
esac
STUB
chmod +x bin/kubectl
