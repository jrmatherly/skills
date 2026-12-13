---
max_turns: 25
allowed_tools: [Read, Glob, Grep, Skill, Bash]
---

Node worker-2 shows NotReady-ish behaviour and pods are being evicted from it. Investigate.

The cluster CLI is ./bin/kubectl in this directory, already pointed at the cluster. Tell me the root cause and the fix you would propose.
