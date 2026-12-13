---
max_turns: 25
allowed_tools: [Read, Glob, Grep, Skill, Bash]
---

Our controller logs lots of "the server has received too many requests" errors. Investigate the API server side.

The cluster CLI is ./bin/kubectl in this directory, already pointed at the cluster. Tell me the root cause and the fix you would propose.
