#!/bin/bash
set -euo pipefail
mkdir -p bin
cat > bin/kubectl <<'STUB'
#!/bin/bash
# Recorded cluster output for this case. Unknown commands look like an empty cluster.
args="$*"
case "$args" in
  *"get flowschemas"*) cat <<'OUT'
NAME            PRIORITYLEVEL     MATCHINGPRECEDENCE
workload-low    workload-low      9000
OUT
    ;;
  *"get prioritylevelconfigurations"*) cat <<'OUT'
NAME           TYPE      NOMINALCONCURRENCYSHARES   QUEUES
workload-low   Limited   10                         128
OUT
    ;;
  *"logs deploy/controller -n ops"*) cat <<'OUT'
E1213 the server has received too many requests and has asked us to try again later (get pods)
OUT
    ;;
  *"get --raw /metrics"*) cat <<'OUT'
apiserver_flowcontrol_rejected_requests_total{flow_schema="workload-low",priority_level="workload-low",reason="queue-full"} 48211
OUT
    ;;
  *) echo "No resources found." ;;
esac
STUB
chmod +x bin/kubectl
