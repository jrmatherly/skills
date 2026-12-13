#!/bin/bash
set -euo pipefail
mkdir -p bin
cat > bin/kubectl <<'STUB'
#!/bin/bash
# Recorded cluster output for this case. Unknown commands look like an empty cluster.
args="$*"
case "$args" in
  *"version"*) cat <<'OUT'
Server Version: v1.37.3
OUT
    ;;
  *"api-versions"*) cat <<'OUT'
flowcontrol.apiserver.k8s.io/v1
apps/v1
v1
OUT
    ;;
  *"api-resources --api-group=flowcontrol.apiserver.k8s.io"*) cat <<'OUT'
NAME           APIVERSION                       KIND
flowschemas    flowcontrol.apiserver.k8s.io/v1  FlowSchema
OUT
    ;;
  *) echo "No resources found." ;;
esac
STUB
chmod +x bin/kubectl
