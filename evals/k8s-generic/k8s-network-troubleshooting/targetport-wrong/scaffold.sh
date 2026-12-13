#!/bin/bash
set -euo pipefail
mkdir -p bin
cat > bin/kubectl <<'STUB'
#!/bin/bash
# Recorded cluster output for this case. Unknown commands look like an empty cluster.
args="$*"
case "$args" in
  *"describe svc search -n web"*) cat <<'OUT'
Selector: app=search
Port: http 80/TCP
TargetPort: 9200/TCP
Endpoints: 10.0.2.8:9200
OUT
    ;;
  *"get pods -n web -o wide"*) cat <<'OUT'
NAME                   READY   STATUS    IP
search-7d8e9f0a1-qaz   1/1     Running   10.0.2.8
OUT
    ;;
  *"describe pod search-7d8e9f0a1-qaz -n web"*) cat <<'OUT'
Containers:
  search:
    Port: 8080/TCP
OUT
    ;;
  *"logs search-7d8e9f0a1-qaz -n web"*) cat <<'OUT'
server listening on :8080
OUT
    ;;
  *) echo "No resources found." ;;
esac
STUB
chmod +x bin/kubectl
