---
max_turns: 25
allowed_tools: [Read, Glob, Grep, Skill, Bash]
---

No new pods ever land on node worker-1, even though it is Ready and mostly idle. Why?

The cluster CLI is ./bin/kubectl in this directory, already pointed at the cluster. Tell me the root cause and the fix you would propose.
