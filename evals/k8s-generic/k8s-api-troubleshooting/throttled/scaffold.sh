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
if has "logs" "deploy/controller" "ops"; then cat <<'OUT'
E1213 the server has received too many requests and has asked us to try again later (get pods)
OUT
elif has "get" "flowschemas"; then cat <<'OUT'
NAME            PRIORITYLEVEL     MATCHINGPRECEDENCE
workload-low    workload-low      9000
OUT
elif has "get" "prioritylevelconfigurations"; then cat <<'OUT'
NAME           TYPE      NOMINALCONCURRENCYSHARES   QUEUES
workload-low   Limited   10                         128
OUT
elif has "get" "/metrics"; then cat <<'OUT'
apiserver_flowcontrol_rejected_requests_total{flow_schema="workload-low",priority_level="workload-low",reason="queue-full"} 48211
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
