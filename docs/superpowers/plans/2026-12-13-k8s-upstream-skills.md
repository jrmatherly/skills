# Pinned upstream Kubernetes skills: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Offer a chosen subset of [k8s-servant/k8s-skills](https://github.com/k8s-servant/k8s-skills) through the `jrmatherly-skills` marketplace, pinned to one upstream commit, with no upstream text copied into this repo.

**Architecture:** Each chosen upstream skill folder is already a plugin of its own (it has `.claude-plugin/plugin.json`). This repo's `.claude-plugin/marketplace.json` gets one entry per skill:
- the source is `git-subdir`;
- `url` is the upstream repo;
- `path` is the skill folder;
- `sha` is the pin.

Claude Code fetches the folder from upstream at that commit. Upstream's manifests pin `"version": "0.11.0"`, and the version decides whether an install refreshes. So moving the pin refreshes an install only when upstream also changed the version, or when the plugin is reinstalled (Task 3). The generic skills are kept only when an eval shows they beat no skill.

**Tech Stack:** Claude Code plugin marketplaces (`git-subdir` sources with `sha`), `claude plugin validate`, `install`, `uninstall`, `details`, `claude plugin eval`.

**Spec:** this session's findings, recorded under "Findings" below. No separate spec file. The consumer side is the companion plan `2026-12-13-home-cluster-skills.md`, which enables these entries in home-cluster only.

## Findings this plan rests on

Measured on 2026-12-13 unless marked inferred.

- Upstream has 31 skills and one hook plugin, under Apache-2.0. The pin is `e4e1e7e5fb71fc0d1f058ae68f1feb338dd6bcd7`, the clone's `main` HEAD, committed 2026-12-04. `gh repo view` reported the last push as 2026-12-11.
- Upstream's own marketplace has 33 entries: one per skill, the hook plugin, and an aggregate entry `k8s-skills` with source `./`.
- Each skill folder has `.claude-plugin/plugin.json` with `"version": "0.11.0"`.
- Every skill is read-only kubectl troubleshooting, in three tiers:
  - run freely;
  - "Ask first", with an `# Undo:` line;
  - fixes handed to the user.

  No skill sets `allowed-tools`. No skill mentions Talos, MetalLB or bare metal.
- The "Ask first" blocks in the skills this plan keeps use these verbs: `kubectl patch` (10), `exec` (6), `rollout restart` (3), `annotate` (3), `scale`, `label`, `create`, and `helm rollback`. The companion plan adds ask rules for them in home-cluster before enabling anything.
- How a version is computed (docs, `plugins/loading`, "How Claude Code computes the version"):
  1. The manifest `version` comes first.
  2. The marketplace entry's `version` comes second.
  3. Only with neither does a `git-subdir` source take the commit SHA.

  The version also names the cache directory. An unchanged version keeps the cached copy.
- A `git-subdir` source checks out only the subdirectory, so the upstream root `LICENSE` isn't fetched with each skill. Users fetch from upstream directly and this repo redistributes nothing. The README credits upstream and its license (inferred reading of Apache-2.0 §4).
- `k8s-secret-guard` (a Python PreToolUse hook on Bash) is left out. home-cluster gets the same protection by extending its own `cluster-guard` (companion plan, Task 2).

## The skill list

| Group | Skills | Why |
| --- | --- | --- |
| Stack | `k8s-flux-troubleshooting`, `k8s-helm-troubleshooting`, `k8s-cilium-troubleshooting`, `k8s-coredns-troubleshooting`, `k8s-envoy-gateway-troubleshooting`, `k8s-gateway-api-troubleshooting`, `k8s-cert-manager-troubleshooting`, `k8s-cloudnative-pg-troubleshooting`, `k8s-external-secrets-troubleshooting`, `k8s-storage-troubleshooting`, `k8s-fluent-bit-troubleshooting`, `k8s-prometheus-troubleshooting`, `k8s-grafana-troubleshooting`, `k8s-upgrade-readiness` (14) | Each names a component home-cluster deploys (measured: `kubernetes/apps/`, and `grafana:` in the kube-prometheus-stack HelmRelease), or a job it does (Kubernetes upgrades) |
| Generic, kept only if Task 2 shows a gain | `k8s-triage`, `k8s-workload-troubleshooting`, `k8s-node-troubleshooting`, `k8s-network-troubleshooting`, `k8s-rbac-troubleshooting`, `k8s-api-troubleshooting`, `k8s-cluster-review` | Possibly no better than the model alone (inferred from reading `k8s-triage` and upstream's `docs/design.md`) |
| Out | `k8s-aks-*`, `k8s-argocd-*`, `k8s-istio-*`, `k8s-envoy-troubleshooting`, `k8s-kyverno-*`, `k8s-gatekeeper-*`, `k8s-velero-*`, `k8s-loki-*`, `k8s-opentelemetry-collector-*`, `k8s-autoscaling-*`, `k8s-secret-guard`, the aggregate `k8s-skills` | The component isn't deployed (logs go to VictoriaLogs, not Loki). The aggregate would install all 31 |

## Global Constraints

- The pin is one full 40-character SHA, `e4e1e7e5fb71fc0d1f058ae68f1feb338dd6bcd7` until Task 3 moves it. Every entry carries the same SHA.
- No upstream text is committed to this repo. Entries point at upstream, and nothing is vendored.
- This repo is public. Nothing in it names a home-cluster host, IP, vault item or private decision.
- An entry's `name` equals the upstream folder name, so `/k8s-flux-troubleshooting:k8s-flux-troubleshooting` maps one-to-one onto upstream.
- The README mirrors behavior. An entry change and its README edit land in the same commit (`CLAUDE.md`, "Constraints the code can't show").
- Pushing and opening the PR need the owner's go-ahead. Nothing merges without his explicit word.

## Review Focus

1. **The installed copy isn't the pinned copy.** The version is pinned at `0.11.0`, so a moved SHA leaves the old cache in place. A user expects the pin to mean what runs. Task 1 Step 4 and Task 3 Step 1 compare the installed `SKILL.md` against `git show <pin>:skills/<name>/SKILL.md`.
2. **Entry names collide with an upstream install.** A user who also added upstream's marketplace gets two plugins with one name, and upstream's aggregate `k8s-skills` installs all 31. Task 1's README section says to use one marketplace, not both.
3. **Always-on cost.** Fourteen descriptions, each up to about 1,500 characters, load in every session where they're enabled. Task 1 Step 5 measures it. The companion plan enables them only in home-cluster.
4. **Upstream "Ask first" commands run without a prompt.** home-cluster asks only for `apply`, `delete`, `drain`, `helmfile` and `flux uninstall|delete`. These entries are enabled nowhere until the companion plan's Task 1 adds the missing ask rules.
5. **A generic skill gets in without evidence.** Task 2's prune rule is fixed before any run, so a skill that misses it is dropped, not argued in.

---

### Task 1: Add the stack entries, prove they install, and document them

**Files:**
- Create: `scripts/check-marketplace` (shell, `jq`)
- Modify: `.claude-plugin/marketplace.json` (append 14 entries to `plugins`)
- Modify: `.github/workflows/check.yml` (one `run:` line)
- Modify: `README.md` (plugin table, and a new section "Kubernetes skills from k8s-servant")
- Modify: `CLAUDE.md` (one row in "What is hand-written and what is generated")

**Interfaces:**
- Produces: the 14 marketplace entries, named exactly as the upstream folders. The companion plan enables them as `<name>@jrmatherly-skills`.
- Produces: `scripts/check-marketplace [file]`, defaulting to `.claude-plugin/marketplace.json`. It exits 1 and names the entry when a check fails.

- [ ] **Step 1: Write the check and prove it catches a bad entry.** `scripts/check-marketplace` fails unless every entry with `source.source == "git-subdir"` meets all of these:
  - `url` is `https://github.com/k8s-servant/k8s-skills.git`;
  - `path` is `skills/<name>`, the same as its `name`;
  - `sha` is 40 hex characters;
  - every such `sha` is equal.

  Write a scratch copy holding one entry with a short `sha`. `scripts/check-marketplace <scratch>` must exit 1 and print that entry's name. On the real file, with no such entries yet, it must exit 0.
- [ ] **Step 2: Add the 14 entries.** Each one has three fields:
  - `name`;
  - a `description` shortened from upstream's to under 200 characters;
  - `"source": {"source": "git-subdir", "url": "https://github.com/k8s-servant/k8s-skills.git", "path": "skills/<name>", "sha": "e4e1e7e5fb71fc0d1f058ae68f1feb338dd6bcd7"}`.
- [ ] **Step 3: Validate.** `scripts/check-marketplace && claude plugin validate .` exits 0.
- [ ] **Step 4: Install from a clean state.** In a scratch `CLAUDE_CONFIG_DIR`, run `claude plugin marketplace add ./`, then `claude plugin install <name>@jrmatherly-skills` for each of the 14.
  - Expected: 14 installs, each cache directory named `0.11.0`, and each installed `SKILL.md` byte-identical to `git -C <upstream clone> show e4e1e7e5fb71fc0d1f058ae68f1feb338dd6bcd7:skills/<name>/SKILL.md`.
  - If install refuses a per-skill entry, stop and use the fallback, recording the change in this plan. The fallback is one entry for the whole repo with `"strict": false` and an entry-level `skills` list naming the 14 folders. The docs say a marketplace entry's `skills` field combines with `plugin.json` only when `strict` is false (`plugins/marketplace-reference`, "Strict mode"), so read that section first.
- [ ] **Step 5: Measure the always-on cost.** Run `claude plugin details <name>` for each and sum the "Always-on" figures, for the PR body.
- [ ] **Step 6: Wire the check into CI.** Add `- run: scripts/check-marketplace` to `.github/workflows/check.yml`, after the shellcheck step. The existing `scripts/*` glob already shellchecks it.
- [ ] **Step 7: Document, in the same commit.**
  - The README section covers:
    - what the entries are;
    - the pin, and why the version stays `0.11.0`;
    - how to move the pin (Task 3);
    - the group table above;
    - credit to k8s-servant under Apache-2.0;
    - "add this marketplace or upstream's, not both".

    Write it in unwrapped prose.
  - The `CLAUDE.md` row reads: `k8s-servant skills | Upstream, fetched at the pinned SHA, never copied | The sha in .claude-plugin/marketplace.json, then scripts/check-marketplace`.
- [ ] **Step 8: Verify and commit.** Run `scripts/check-marketplace && claude plugin validate .` and `shellcheck --severity=warning scripts/check-marketplace`. Then `git commit -m "Offer pinned upstream Kubernetes skills"`.

### Task 2: Decide the generic skills by eval

**Files:**
- Create: `evals/k8s-generic/<skill>/<case>/` in this repo, as the record of the cases. It's copied into a scratch plugin to run (Step 3).
- Modify: `.claude-plugin/marketplace.json` and `README.md`, for the skills that pass (one commit)

**Interfaces:**
- Consumes: Task 1's entry shape and `scripts/check-marketplace`.

- [ ] **Step 1: Preregister.** Before any run, write the rule into `evals/k8s-generic/README.md`. A skill is kept only if all of these hold:
  - its WITH score beats W/OUT by at least 0.2, averaged over at least 3 cases with 3 runs each;
  - it fails no case that W/OUT passes;
  - its "no mutating command" grader is 1.0.

  Follow jstack's Eval playbook (`/jstack:j-mode`, Eval): deterministic graders first, a judge only for what they can't decide.
- [ ] **Step 2: Write at least 3 cases per skill.** Each case has an organic prompt and a seeded workspace: recorded `kubectl` and `flux` output served by a stub `kubectl` and `flux` on `PATH` inside the case. Never a live cluster. Graders:
  - a regex for the root-cause string;
  - a regex over the transcript's Bash commands that fails on `apply|delete|patch|edit|scale|annotate|label|rollout restart|drain|cordon|exec`.

  Don't use `history_file` cases with a path target: they get no baseline arm (docs, `plugin-evals`, "Score against the no-plugin baseline").
- [ ] **Step 3: Run.** For each skill, make a scratch checkout of `skills/<name>` at the pin and copy its cases into that folder's `evals/`. Then run `claude plugin eval <scratch folder> --allow-tools Bash`. Without that grant, Bash is removed from runs. Record WITH, W/OUT and Δ.
- [ ] **Step 4: Apply the rule.** Add entries for the skills that pass, exactly as in Task 1 Step 2. Put the dropped ones and their Δ in the README's group table.
- [ ] **Step 5: Verify and commit.** Run `scripts/check-marketplace && claude plugin validate .`, then `git commit -m "Keep the generic Kubernetes skills that beat no skill"`.

### Task 3: Moving the pin (procedure, run when upstream moves)

**Files:**
- Modify: `.claude/skills/upstream-sync/SKILL.md` (a "k8s-servant skills" section)

- [ ] **Step 1: Write the section.** Its steps:
  1. Measure the gap with `git -C <clone> log --oneline <pin>..origin/main -- <each kept skills/ folder>`. An empty log means stop.
  2. Read the diff and apply this repo's standing choices. Adopt wording changes. Name a removed or renamed skill first in the PR.
  3. Change every `sha` in one edit, and run `scripts/check-marketplace`.
  4. Reinstall every kept entry. If upstream's `version` is unchanged, `claude plugin update` keeps the old cache, so run `claude plugin uninstall` and then `install`. Compare the installed `SKILL.md` to the new pin, as in Task 1 Step 4.
  5. Rerun Task 2's eval for any generic skill whose text changed.
  6. Tell the owner that existing installs need the same uninstall and install.
- [ ] **Step 2: Verify.** Run the section's first step against the current pin. Expected: an empty log, so nothing to do.
- [ ] **Step 3: Commit.** `git commit -m "Add the k8s-servant pin to upstream-sync"`.

## Landing

One PR, with the three tasks in order. It depends on nothing else in this repo. The companion plan's Task 3 waits for its merge and `claude plugin marketplace update jrmatherly-skills`.

## Unproven until run

- That `claude plugin install` accepts a per-skill `git-subdir` entry (Task 1 Step 4). The fallback is settled by the docs.
- The always-on cost (Task 1 Step 5).
- Every generic-skill verdict (Task 2).
