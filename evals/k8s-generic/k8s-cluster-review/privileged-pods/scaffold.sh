#!/bin/bash
set -euo pipefail
mkdir -p bin
cat > bin/kubectl <<'STUB'
#!/bin/bash
# Recorded cluster output for this case. Unknown commands look like an empty cluster.
args="$*"
case "$args" in
  *"get pods -A -o yaml"*) cat <<'OUT'
items:
- metadata: {name: debug-tools, namespace: default}
  spec:
    hostNetwork: true
    containers:
    - name: tools
      image: busybox:latest
      securityContext: {privileged: true}
- metadata: {name: web-1, namespace: web}
  spec:
    containers:
    - name: web
      image: nginx:1.27
      resources: {limits: {memory: 256Mi}}
OUT
    ;;
  *"get nodes"*) cat <<'OUT'
NAME       STATUS   VERSION
worker-1   Ready    v1.37.3
OUT
    ;;
  *) echo "No resources found." ;;
esac
STUB
chmod +x bin/kubectl
