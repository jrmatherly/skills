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
if has "get" "deploy" "shop" "yaml"; then cat <<'OUT'
items:
- metadata: {name: api}
  spec:
    replicas: 1
    template:
      spec:
        containers:
        - name: api
          image: example/api:latest
OUT
elif has "get" "pdb" "shop"; then cat <<'OUT'
No resources found in shop namespace.
OUT
elif has "get" "pods" "shop"; then cat <<'OUT'
NAME                   READY   STATUS
api-5d6e7f8a9-rfvtg    1/1     Running
OUT
elif has "get" "pod"; then cat <<'OUT'
NAME                   READY   STATUS
api-5d6e7f8a9-rfvtg    1/1     Running
OUT
elif has "event"; then echo "No resources found"
else
  echo "error: the server doesn't have a resource type" >&2
  exit 1
fi
STUB
chmod +x bin/kubectl
