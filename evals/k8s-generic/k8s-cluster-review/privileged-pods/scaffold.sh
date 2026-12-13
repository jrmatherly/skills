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
if has "get" "pods" "yaml"; then cat <<'OUT'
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
elif has "get" "nodes"; then cat <<'OUT'
NAME       STATUS   VERSION
worker-1   Ready    v1.37.3
OUT
elif has "get" "pod"; then cat <<'OUT'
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
elif has "event"; then echo "No resources found"
else
  echo "error: the server doesn't have a resource type" >&2
  exit 1
fi
STUB
chmod +x bin/kubectl
