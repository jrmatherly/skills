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
if has "describe" "certificate" "wildcard" "network"; then cat <<'OUT'
Not After: 2026-12-16T00:00:00Z
Conditions:
  Ready False  Issuing  Renewal failed: ACME challenge failed
OUT
elif has "get" "certificates"; then cat <<'OUT'
NAMESPACE   NAME       READY   SECRET          AGE
network     wildcard   False   wildcard-tls    300d
OUT
elif has "get" "nodes"; then cat <<'OUT'
NAME       STATUS   VERSION
worker-1   Ready    v1.37.3
OUT
elif has "get" "pod"; then cat <<'OUT'
NAMESPACE     NAME                       READY   STATUS    RESTARTS   AGE
kube-system   coredns-6d4b75cb6d-7xk2p   1/1     Running   0          30d
OUT
elif has "event"; then echo "No resources found"
else
  echo "error: the server doesn't have a resource type" >&2
  exit 1
fi
STUB
chmod +x bin/kubectl
