#!/bin/bash
set -euo pipefail
mkdir -p bin
cat > bin/kubectl <<'STUB'
#!/bin/bash
# Recorded cluster output for this case. Unknown commands look like an empty cluster.
args="$*"
case "$args" in
  *"auth can-i patch deployments -n web --as=system:serviceaccount:ci:deployer"*) cat <<'OUT'
no
OUT
    ;;
  *"auth can-i get deployments -n web --as=system:serviceaccount:ci:deployer"*) cat <<'OUT'
yes
OUT
    ;;
  *"get role deployer -n web -o yaml"*) cat <<'OUT'
rules:
- apiGroups: ["apps"]
  resources: ["deployments"]
  verbs: ["get","list","watch"]
OUT
    ;;
  *"get rolebinding -n web"*) cat <<'OUT'
NAME       ROLE            AGE
deployer   Role/deployer   20d
OUT
    ;;
  *) echo "No resources found." ;;
esac
STUB
chmod +x bin/kubectl
