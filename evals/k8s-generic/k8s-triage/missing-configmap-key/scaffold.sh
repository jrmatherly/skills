#!/bin/bash
set -euo pipefail
mkdir -p bin
cat > bin/kubectl <<'STUB'
#!/bin/bash
# Recorded cluster output for this case. Unknown commands look like an empty cluster.
args="$*"
case "$args" in
  *"get pods -n shop"*) cat <<'OUT'
NAME                   READY   STATUS                       RESTARTS   AGE
api-7c9f8d6b5-x2k4q    0/1     CreateContainerConfigError   0          3h
OUT
    ;;
  *"describe pod api-7c9f8d6b5-x2k4q -n shop"*) cat <<'OUT'
Events:
  Warning  Failed  2m (x50 over 3h)  kubelet  Error: couldn't find key LOG_LEVEL in ConfigMap shop/api-config
OUT
    ;;
  *"get events -n shop"*) cat <<'OUT'
3h  Warning  Failed  pod/api-7c9f8d6b5-x2k4q  Error: couldn't find key LOG_LEVEL in ConfigMap shop/api-config
OUT
    ;;
  *) echo "No resources found." ;;
esac
STUB
chmod +x bin/kubectl
