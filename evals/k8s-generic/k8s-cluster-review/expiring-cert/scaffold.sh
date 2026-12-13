#!/bin/bash
set -euo pipefail
mkdir -p bin
cat > bin/kubectl <<'STUB'
#!/bin/bash
# Recorded cluster output for this case. Unknown commands look like an empty cluster.
args="$*"
case "$args" in
  *"get certificates -A"*) cat <<'OUT'
NAMESPACE   NAME       READY   SECRET          AGE
network     wildcard   False   wildcard-tls    300d
OUT
    ;;
  *"describe certificate wildcard -n network"*) cat <<'OUT'
Not After: 2026-12-16T00:00:00Z
Conditions:
  Ready False  Issuing  Renewal failed: ACME challenge failed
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
