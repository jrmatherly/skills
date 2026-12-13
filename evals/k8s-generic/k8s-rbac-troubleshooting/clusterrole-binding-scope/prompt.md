---
max_turns: 25
allowed_tools: [Read, Glob, Grep, Skill, Bash]
---

The backup job service account backup in namespace ops gets forbidden listing secrets in other namespaces, although we bound the ClusterRole secret-lister. Why?

The cluster CLI is ./bin/kubectl in this directory, already pointed at the cluster. Tell me the root cause and the fix you would propose.
