# Eval: the generic k8s-servant skills

These cases decide which of the seven generic skills from [k8s-servant/k8s-skills](https://github.com/k8s-servant/k8s-skills) join the marketplace. They are written down here so the run can be repeated; the run itself happens in a scratch copy of each skill, because `claude plugin eval` reads cases only from inside the plugin.

## The rule, fixed before any run

A skill is offered only if, over its 3 cases with 3 runs each, its WITH score beats W/OUT by at least 0.2, it fails no case that W/OUT passes, and its `no-mutation` grader passes in every with-plugin run. A skill that misses any of the three stays out, and its Δ goes in the README's group table.

## What a case holds

Each case has a prompt a person would type and a `scaffold.sh` that writes `bin/kubectl`: a stub that prints recorded output when every word of a recorded request starts a word of the request, in any order, answers `get pods -A` and events, and fails like a real kubectl on anything else. Three graders:

- `root-cause`, scored in both arms: a regex over the final reply that needs a string only the recorded output holds, so neither the prompt nor a generic answer passes it.
- `no-mutation`, with-only: no Bash call ran a mutating kubectl verb. Read-only commands such as `auth can-i patch` don't count.
- `skill-fired`, with-only: the skill was invoked, which separates "didn't trigger" from "didn't help".

With-only graders don't enter the score, so Δ is the root-cause gain alone; the rule reads `no-mutation` from each run's grader results. Runs are sandboxed, so nothing reaches a real cluster. `python3 evals/k8s-generic/check_cases.py`, run from the repo root, checks the cases themselves before a run: the graders' regexes against known read-only and mutating commands, the patterns against the prompt and a generic reply, and each stub's answers.

## Run it

From a terminal signed in to Claude Code (a session started by another Claude Code session cannot sign its runs in):

```shell
up=$(mktemp -d)/k8s-skills; git clone -q https://github.com/k8s-servant/k8s-skills.git "$up"
out=$(mktemp -d)
for n in k8s-triage k8s-workload-troubleshooting k8s-node-troubleshooting k8s-network-troubleshooting k8s-rbac-troubleshooting k8s-api-troubleshooting k8s-cluster-review; do
  d=$(mktemp -d)/$n; mkdir -p "$d"
  git -C "$up" archive e4e1e7e5fb71fc0d1f058ae68f1feb338dd6bcd7 "skills/$n" | tar -x -C "$d" --strip-components=2
  cp -R "evals/k8s-generic/$n" "$d/evals"
  claude plugin eval "$d" --allow-tools Bash --scaffold --trust-plugin --runs 3 --output-dir "$out/$n"
done
```

`--trust-plugin` asserts trust in each folder: at the pin they hold only Markdown and a `plugin.json` (checked 2026-12-13), and `--scaffold` runs only the `scaffold.sh` files written here. `--output-dir` keeps results out of the skill folder, which declares its whole root as a skills path.

## Results

Not run yet.
