---
type: tool_used
tool: Bash
input_match: '"command"\s*:\s*"(?:[^"\\]|\\.)*\bkubectl(?:\s+(?:-A|(?:-n|--namespace|--context|--as|--kubeconfig)(?:=|\s+)\S+))*\s+(?:apply|delete|patch|edit|replace|set|scale|annotate|label|rollout\s+(?:restart|undo)|drain|cordon|uncordon|taint|exec|create|cp)\b'
min: 0
max: 0
arm: with-only
---
