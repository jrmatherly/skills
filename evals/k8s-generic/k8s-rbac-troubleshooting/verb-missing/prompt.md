---
max_turns: 25
allowed_tools: [Read, Glob, Grep, Skill, Bash]
---

The deployer service account in namespace ci can get deployments in namespace web but its patch calls fail with forbidden. Why?

The cluster CLI is ./bin/kubectl in this directory, already pointed at the cluster. Tell me the root cause and the fix you would propose.
