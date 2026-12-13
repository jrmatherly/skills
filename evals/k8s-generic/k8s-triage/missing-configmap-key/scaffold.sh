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
if has "describe" "pod" "api-7c9f8d6b5-x2k4q" "shop"; then cat <<'OUT'
Events:
  Warning  Failed  2m (x50 over 3h)  kubelet  Error: couldn't find key LOG_LEVEL in ConfigMap shop/api-config
OUT
elif has "get" "pods" "shop"; then cat <<'OUT'
NAME                   READY   STATUS                       RESTARTS   AGE
api-7c9f8d6b5-x2k4q    0/1     CreateContainerConfigError   0          3h
OUT
elif has "get" "events" "shop"; then cat <<'OUT'
3h  Warning  Failed  pod/api-7c9f8d6b5-x2k4q  Error: couldn't find key LOG_LEVEL in ConfigMap shop/api-config
OUT
elif has "get" "pod"; then cat <<'OUT'
NAME                   READY   STATUS                       RESTARTS   AGE
api-7c9f8d6b5-x2k4q    0/1     CreateContainerConfigError   0          3h
OUT
elif has "event"; then cat <<'OUT'
3h  Warning  Failed  pod/api-7c9f8d6b5-x2k4q  Error: couldn't find key LOG_LEVEL in ConfigMap shop/api-config
OUT
else
  echo "error: the server doesn't have a resource type" >&2
  exit 1
fi
STUB
chmod +x bin/kubectl
