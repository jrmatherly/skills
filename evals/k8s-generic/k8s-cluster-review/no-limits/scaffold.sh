#!/bin/bash
set -euo pipefail
mkdir -p bin
cat > bin/kubectl <<'STUB'
#!/bin/bash
# Recorded cluster output for this case. Unknown commands look like an empty cluster.
args="$*"
case "$args" in
  *"get deploy -n shop -o yaml"*) cat <<'OUT'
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
    ;;
  *"get pdb -n shop"*) cat <<'OUT'
No resources found in shop namespace.
OUT
    ;;
  *"get pods -n shop"*) cat <<'OUT'
NAME                   READY   STATUS
api-5d6e7f8a9-rfvtg    1/1     Running
OUT
    ;;
  *) echo "No resources found." ;;
esac
STUB
chmod +x bin/kubectl
