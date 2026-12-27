# skills

Personal [Agent Skills](https://agentskills.io/) for coding agents (Claude Code, Codex, Amp, Cursor and others), installed with the [Skills CLI](https://github.com/vercel-labs/skills), plus a Claude Code plugin marketplace and skills for the AI bots of a project tracker.

Companion to [jrmatherly/dotfiles](https://github.com/jrmatherly/dotfiles), whose setup installs both and whose `agents/instructions.md` refers to these skills.

## Skills

| Skill | Use it for |
| --- | --- |
| [`coding-standards`](skills/coding-standards/SKILL.md) | Naming and comment conventions in any language, deferring to the codebase's existing style |
| [`supabase-prompts`](skills/supabase-prompts/SKILL.md) | Supabase's published AI prompts (SQL style, migrations, declarative schemas, functions, RLS, Edge Functions, Next.js auth, Realtime), routed by task |

## Claude Code plugins

| Plugin | Use it for |
| --- | --- |
| [`jstack`](plugins/jstack) | Jason's agent workflows: the `j-mode` router and its playbooks, design and review panels (`architect`, `arena`, `interrogate`, `swarm`), `how`/`why` investigations, verification, and 24 `principle-*` skills. Run `/jstack:j-mode`. |
| [`resume`](plugins/resume) | Resumes and the job search: ATS checks, bullets and metrics, tailoring to a posting, cover letters, LinkedIn, interview prep, offers and negotiation |
| [`prompts`](plugins/prompts) | A prompt library: `/p <name>` fills the prompt box with a saved prompt, `;;name` expands one on send, and `/p` opens a panel to use and edit them and to keep clippings. The prompts come from your own git repository or local folder, your clippings, and SnippetsLab. See its [README](plugins/prompts/README.md) |
| `k8s-*` (14 entries) | Kubernetes troubleshooting from [k8s-servant/k8s-skills](https://github.com/k8s-servant/k8s-skills), fetched from upstream at a pinned commit. See [Kubernetes skills from k8s-servant](#kubernetes-skills-from-k8s-servant) |

### jstack

jstack's skills set `disable-model-invocation`, so they stay out of Claude's automatic skill choice: run them as `/jstack:<name>`, and `j-mode` reads the others by path. `j-mode` itself is the exception (`95-invocation`): a session or subagent told to work in J mode invokes `/jstack:j-mode` through the Skill tool, which the flag would refuse. `/jstack:setup-jstack` picks the model per role (Claude tiers, plus a Codex reviewer when `codex` is installed). Its `j-mode` scripts need [Bun](https://bun.com).

Two additions are this fork's own, not upstream's:

- `/jstack:j-mode` with no task runs the Load context playbook (`97-context`) before its first reply: it checks the last handoff against the repository, reads the recorded decisions behind each open item, searches memory once per item, and names the tools the repository expects. It starts no work.
- `/jstack:land <PR> [handoff] [no-merge] [then <instruction>]` (`98-land`) reviews a pull request, fixes the confirmed findings, waits for CI, hands you the merge command, and after you merge cleans up and returns to the default branch. It never merges.

jstack also ships a mod (a hooks module) that draws a band above the prompt. The band shows:

- the j-mode step row, in Desktop with a gauge of the steps done or skipped
- in Desktop, a row of tinted pills: the context fill, the prompt cache, each quota window (the weekly one only with More on), the tokens in, out and read from the cache, and the cost. Context and quota have a gauge (green, then amber, then red: from 60% and 85% for the context, 80% and 95% for a quota). The mark on a quota gauge is the part of the window that has passed, so a fill beyond the mark spends the quota faster than it lasts; the time beside it is what is left until the reset. A window that has reset drops out until the next reply reports it. The colours follow the light or dark appearance
- hover text on every pill and control, in Desktop: what the figure means or what the control does. There a filled pill is a figure to read and an outlined one a control to press, shaded while it is open or chosen. Level and Actions open their choices as a row of pills
- one line with a Level menu for Ponytail, an Actions menu, a Memory button, a More toggle and a Charts button. Actions holds Simplify, Review, Remember, Board (opens Ponytail's task board page when Ponytail is installed) and Check (runs `pnpm check` in the session's folder when its `package.json` has a `check` script). Memory shows when `~/.hindsight/coding-agent.json` exists. It starts Hindsight's daemon and Control Plane with the embed and profile that config names, `uvx hindsight-embed@<embedVersion> -p <daemonProfile> ui start --hostname 127.0.0.1`, or `uv run --directory <embedPackagePath> hindsight-embed` when the config points at a checkout, with `latest` and `coding-agent` as the defaults; then opens the port recorded in `~/.hindsight/profiles/<daemonProfile>.ui.port`, or the daemon's `apiPort` plus 10000 when no numeric port is recorded; when the embed's own 30 s wait runs out, as on the first download of the Control Plane package, Memory keeps checking the port the embed tried for about 90 s more before it reports a failure; when the config's `serverMode` is `self-hosted`, the state comes from `<apiUrl>/health` and Memory starts nothing, it only says that memory runs on the server. The button's label carries the state: on, down when `/health` gives no 2xx answer within a second, off when the config's `disabled` kill switch is set, which Memory won't start the daemon over, and n/a when the file won't parse. Level says `n/a` when Ponytail's level file cannot be read or names no known level. A menu entry whose slash command is not installed is left out. A Level or Actions pick whose command cannot run shows a message.
- elsewhere, such as in a terminal, the context fill and the prompt cache as text at the start of that line, with the other figures under More
- for the prompt cache, the minutes until the main conversation's cache expires (yellow for the last 10 of an hour-long cache, the last one of a five-minute cache), then a yellow `cold` (`cache cold` in a terminal) with the tokens the next message has to cache again; left out when nothing is cached, as with prompt caching turned off
- with More on, in Desktop more pills, for the weekly quota, the turns, the agent time and when each quota resets; elsewhere stat tiles for the cost, tokens (in, out and cached apart), turns, agent time, and the 5h and 7d quota with reset times, the 7d one with its date
- in the panel that Charts opens and closes, the context fill at the end of each of the last 40 turns, and each model's new input, output and cached input tokens, subagents included (a turn that changed model counts under the one that finished it). Desktop draws charts, a terminal lists the figures. Before a turn has ended, the panel shows the context so far, from the first reply on
- the running and finished subagents, in Desktop as a pill and, while one runs, an Agents control that lists them as pills; elsewhere as a separate row that expands to one line per agent (type and model)

The context, cache, cost and quota figures are read every 10 seconds, so they move during a turn. After three readings in a row that fail, the band says `not updating` and keeps the last figures until one works. Tokens are added after each model request, a subagent's included (a command that Actions or Level runs as a fork adds its own when it ends). Turns, agent time and the charts are added when a turn ends. The cost covers the whole session, while the token, turn and time tiles start again on a resume.

The step list and the charts are kept with the conversation, so a resume and a fork bring them back, a rewind puts them back as they stood at that point, and `/clear` starts without them. After a compaction the mod restates the step list to the model. The More and agents choices persist through `$.store`. The mod needs Claude Code 2.1.333 or later (`$.state` values kept with the conversation) and was tested on 2.1.358.

What the mod touches:

- **Processes**, each started by a pick or a press: `pnpm check`; macOS `open` on Ponytail's board page and on the memory dashboard; and `uvx` or `uv`, which starts Hindsight's local dashboard, and its daemon when that is down.
- **Files it reads:** Ponytail's `.ponytail-active` level flag, the session folder's `package.json`, Hindsight's `~/.hindsight/coding-agent.json`, and the dashboard's recorded port.
- **Network:** when Hindsight's config exists, `/health` on the address it names (this machine, or your own server) when the band draws. An answer is reused for 30 seconds and a failure for 5, except by draws that overlap or are replaced. The countdowns redraw an idle band: once a minute while the cache is warm and, in Desktop, while a quota window has less than a day left (once an hour for a longer one). While it starts the dashboard, it also asks the dashboard's `/api/health` on this machine. No key is sent.
- **Models:** none. Its private tool `mcp__jstack__step` costs no model call.

`claude plugin validate plugins/jstack` lists every call it can make.

### resume

`resume` holds 22 skills for resumes and the job search around them. Claude picks them from the request, or run one as `/resume:<name>`:

| Area | Skills |
| --- | --- |
| Resume | `ats-optimizer`, `formatter`, `bullet-writer`, `quantifier`, `section-builder`, `tailor`, `version-manager` |
| By role | `tech-resume-optimizer`, `executive-resume-writer`, `academic-cv-builder`, `creative-portfolio-resume`, `career-changer-translator` |
| Applications | `job-description-analyzer`, `cover-letter-generator`, `application-form-filler`, `cold-email-writer`, `linkedin-profile-optimizer`, `portfolio-case-study-writer`, `reference-list-builder` |
| Interviews and offers | `interview-prep-generator`, `salary-negotiation-prep`, `offer-comparison-analyzer` |

A typical order for one application:

1. `version-manager`, once, to set up the master resume
2. `job-description-analyzer`
3. the by-role skill, if one applies
4. `tailor`, then `ats-optimizer`, then `formatter`
5. `cover-letter-generator` or `application-form-filler`
6. `interview-prep-generator`
7. `salary-negotiation-prep` and `offer-comparison-analyzer`

`section-builder` takes a general resume review with no posting in hand.

They are a one-time fork of [ResumeSkills](https://github.com/Paramchoudhary/ResumeSkills) (MIT, at `74ae19e`), rewritten in this repo's style and edited here by hand: no upstream sync. The upstream notice is kept in [`plugins/resume/LICENSE`](plugins/resume/LICENSE).

`scripts/check-resume` validates the plugin: frontmatter that parses as YAML with exactly `name`, `description` and `metadata`, links, every bundled file wired, sibling skill names (bold lowercase tokens are reserved for them) and `claude plugin validate`. Nothing runs it automatically, so run it after editing a skill. It needs `ruby` (the macOS system one is enough).

### Kubernetes skills from k8s-servant

Fourteen marketplace entries offer skills from [k8s-servant/k8s-skills](https://github.com/k8s-servant/k8s-skills) (Apache-2.0, by k8s-servant). Each entry is one upstream skill folder, fetched by Claude Code straight from upstream with a `git-subdir` source pinned to `e4e1e7e5fb71fc0d1f058ae68f1feb338dd6bcd7`. Nothing from upstream is copied into this repo. Each skill reads first and is told to ask before changing anything, but that is the skill's instruction, not a permission rule: where you enable them, add `ask` rules for the mutating verbs (`kubectl patch`, `exec`, `scale`, `annotate`, `label`, `rollout restart`, `helm rollback`). Together they add about 2,700 tokens of descriptions to every session where they are enabled, so enable them only in the projects that run Kubernetes (`claude plugin install <name>@jrmatherly-skills --scope project`).

| Group | Skills |
| --- | --- |
| Stack | `k8s-flux-troubleshooting`, `k8s-helm-troubleshooting`, `k8s-cilium-troubleshooting`, `k8s-coredns-troubleshooting`, `k8s-envoy-gateway-troubleshooting`, `k8s-gateway-api-troubleshooting`, `k8s-cert-manager-troubleshooting`, `k8s-cloudnative-pg-troubleshooting`, `k8s-external-secrets-troubleshooting`, `k8s-storage-troubleshooting`, `k8s-fluent-bit-troubleshooting`, `k8s-prometheus-troubleshooting`, `k8s-grafana-troubleshooting`, `k8s-upgrade-readiness` |
| Generic, not offered yet | `k8s-triage`, `k8s-workload-troubleshooting`, `k8s-node-troubleshooting`, `k8s-network-troubleshooting`, `k8s-rbac-troubleshooting`, `k8s-api-troubleshooting`, `k8s-cluster-review`: each is added only if an eval shows it beats no skill |
| Left out | The AKS, Argo CD, Istio, Envoy, Kyverno, Gatekeeper, Velero, Loki and OpenTelemetry Collector skills, the autoscaling skill, the `k8s-secret-guard` hook and the all-in-one `k8s-skills` entry |

Add this marketplace or upstream's, not both: upstream lists the same names, and its `k8s-skills` entry installs all 31.

Upstream's manifests pin `"version": "0.11.0"`, and Claude Code keeps a cached plugin until its version changes, so `claude plugin update` does not pick up a new pin. After the pin moves, reinstall each one: `claude plugin uninstall <name>@jrmatherly-skills`, then `claude plugin install <name>@jrmatherly-skills`. The `upstream-sync` skill moves the pin. `scripts/check-marketplace` checks that every such entry points at upstream's folder of the same name and that all share one full-SHA pin.

## Tracker bot skills

`tracker-bots/` holds skills for the AI bots of a self-hosted [It's a Plan](https://github.com/jrmatherly/itsaplan) project tracker. They are not for coding agents. The bots have only tracker tools. The research bot also has web search and page scraping. The skills name the tracker tools they call.

| Skill | Use it for |
| --- | --- |
| [`issue-triage`](tracker-bots/issue-triage/SKILL.md) | Choosing an issue's type, priority and labels, linking duplicates, and commenting on what is missing |
| [`research-report`](tracker-bots/research-report/SKILL.md) | Answering an issue's research question from web sources, as a linked document with sources and a short comment |

Import them in the tracker from `https://github.com/jrmatherly/skills/tree/main/tracker-bots`. The tracker lists only part of a large repository, and this repository is over its limit, so use that folder and not the repository root. In Team settings, Skills, paste the URL and pick the skills. Over MCP, call `discover_github_skills` with that URL, then `create_agent_skill` with `source: "github"` and each `url` it returns. Then enable each skill on its bot. An imported skill does nothing until an agent has it enabled.

The tracker copies a skill's files at import and does not read GitHub again. A skill name is unique in a team, so a second import of the same name is refused. After a change merges to `main`, replace the text of the existing skill, in Team settings or with `update_agent_skill` and the new `markdown`. The agents keep it enabled. Deleting the skill and importing it again also works, but the delete turns it off on every agent, so enable it on each one again.

Each skill assumes its bot has these in the tracker:

- `issue-triage`: the actions that update issues, link issues, comment on issues and edit checklists, and a step limit of at least 20.
- `research-report`: the document actions, the comment action, a web search tool and a page scraping tool, and a step limit of at least 40. Its search budget of about 20 calls assumes that limit.

Keep each bot's own instructions short and free of rules its skill states, so the two cannot disagree. The headings table in `issue-triage` copies the projects' issue templates, which the bot cannot read. Change both together.

The Skills CLI's default search does not list `tracker-bots/`. A search by name or at full depth can still find these skills. Do not install them into a coding agent.

## Install

This repo is public: both installers clone it anonymously over HTTPS, no GitHub account or credential needed.

**Claude Code.** The marketplace is this repo:

```shell
claude plugin marketplace add jrmatherly/skills
claude plugin install jstack@jrmatherly-skills
claude plugin install resume@jrmatherly-skills
claude plugin install prompts@jrmatherly-skills
```

The plugins have no `version`, so updates follow this repo's commits. Refresh the marketplace, then update each plugin, and restart Claude Code:

```shell
claude plugin marketplace update jrmatherly-skills
claude plugin update jstack@jrmatherly-skills
claude plugin update resume@jrmatherly-skills
claude plugin update prompts@jrmatherly-skills
```

The first command alone only refreshes the catalog: an installed plugin stays on the commit it was installed from.

**Skills CLI** (Codex, Amp and other agents). Install skills by name, globally:

```shell
npx skills add jrmatherly/skills -g -s coding-standards   # one skill
npx skills add jrmatherly/skills --list                   # what's in the repo
```

Avoid `--all`: the CLI also finds the plugins' skills under `plugins/` and this repo's own maintenance skill under `.claude/skills/`. jstack's 57 are written for Claude Code (its tools, `${CLAUDE_PLUGIN_ROOT}` paths), and with resume's 22 they would all land in every agent. The resume skills are plain Markdown, so another agent can take one by name (`-s tailor`). Keep skills current with `npx skills update`, and check what's installed with `npx skills ls -g`.

## Checks

`.github/workflows/check.yml` runs on every pull request, on every push to `main` and once a week: shellcheck over the scripts, hooks and tests, the `wordmerge`, `rebase-patches` and `guard-generated` tests under `jstack/tests/`, `scripts/check-resume`, `scripts/check-marketplace`, `scripts/check-jstack`, `scripts/check-prompts` (each runs validate, the type-check and `claude plugin test`, no login needed; check-prompts also checks that its docs name every `/p` subcommand) and the j-mode scripts' Bun tests, plus a gitleaks job over the whole history. The job installs the current Claude Code release on purpose: a validate or test failure after a Claude Code update is news about the mod, not noise. The weekly run catches a release that breaks a mod when nothing here changed: a hook that fails is skipped without a word to the person. GitHub turns the weekly run off after 60 days without activity in a public repository; turn it back on under Actions. The full `scripts/sync-jstack` stays local.

Contributing from a clone: run `git config core.hooksPath .githooks` once, so the gitleaks pre-push hook scans what you push (it skips with a note when gitleaks is not installed).

## Add a skill

1. Create `skills/<name>/SKILL.md` (or run `npx skills init skills/<name>`). A skill for a tracker bot goes in `tracker-bots/<name>/SKILL.md`.
2. Give it YAML frontmatter:
   - `name`: lowercase letters, numbers and single hyphens, max 64 characters, matching the folder name
   - `description`: what the skill does **and when to use it**, with the keywords an agent would match on (max 1024 characters)
3. Keep `SKILL.md` under ~500 lines; move detail into `references/`, and put runnable helpers in `scripts/`, referenced with relative paths. A tracker bot skill can carry only Markdown reference files. The tracker imports no scripts.
4. Add it to the Skills table, commit, push, and run `npx skills update`. For a tracker bot skill, add it to the Tracker bot skills table, then import it in the tracker or update the copy there ("Tracker bot skills" above).

See the [Agent Skills specification](https://agentskills.io/specification) for the full format.

## supabase-prompts: synced from upstream

`skills/supabase-prompts/references/` and its `LICENSE` are Supabase's [AI prompts](https://supabase.com/docs/guides/ai-tools/ai-prompts) (`examples/prompts/` in supabase/supabase, Apache-2.0), never edited by hand. `scripts/sync-supabase-prompts` fetches them at the commit pinned in the script and swaps their Cursor-rules frontmatter for a one-line source notice. It only replaces the directory when upstream is still a flat set of `.md` files with a root `LICENSE`, each file starts with a heading once stripped, and `SKILL.md` links every prompt and none that upstream removed. `SKILL.md` itself is hand-written: the routing table, and the notes on where the prompts contradict each other.

To update: read `git log -p <old>..<new> -- examples/prompts` upstream, set `commit=` in the script to the new full SHA, run it, review `git diff skills/supabase-prompts`, and re-check the "Where the prompts disagree" notes in `SKILL.md` against what changed.

## jstack: generated from upstream

`plugins/jstack/` is generated, never edited by hand. `scripts/sync-jstack` fetches upstream at the commit pinned in `jstack/upstream`, keeps its skills, agents and `LICENSE`, applies `jstack/substitutions.tsv` (whole-word renames such as `poteto-mode` to `j-mode` and Cursor to Claude Code tool names), then `jstack/patches/*.patch` in order (`10-router`, `20-runtime`, `30-models`, `40-comments`, `50-skill-refs`, `60-safety`, `70-reflect`, `80-mod`, `90-band`, `95-invocation`, `97-context`, `98-land`). It keeps upstream's `bun.lock` (the relock step only confirms it still matches `package.json`), and only replaces `plugins/jstack/` when the checks below pass.

Four upstream skills are dropped: `make-bot-ui`, which drives Cursor's hosted agents; `poteto-help`, which describes Cursor Custom Modes and links docs the sync never copies; `ketchup-video`, which needs a video renderer; and `statechart`, which installs npm packages with unpinned transitive dependencies plus TLC and Java, about 305 MB, on first use.

The checks:

- `scripts/check-jstack`: no upstream names or Cursor-only references left, skill names match their folders, links resolve, every `**name** skill` and `**name** principle skill` reference is a real skill folder (plus the separately installed `coding-standards`), no skill or agent grants itself `allowed-tools`, `hooks`, `mcpServers` or `permissionMode`, no symlinks, the upstream license notice is intact, and `claude plugin validate` passes
- upstream's Bun tests (`bun test watch-pr`) and `jstack/tests/worktree-audit.sh`
- `scripts/check-mod`: `claude plugin validate` with no type error, then `claude plugin test` on a copy that holds only the mod (the upstream `bun:test` files cannot load in the test sandbox)

Sync runs upstream code (Bun's install and tests), so it's fenced in: the pin must be a full 40-character SHA (a short one can be shadowed by an upstream tag of the same name) and is checked after checkout, an upstream that ships `bunfig.toml`, `.npmrc` or symlinks is refused before Bun runs, and installs use `--production --ignore-scripts` (only `commander`, no install scripts). The plugin's own runtime install in `j-mode/scripts/bootstrap.ts` uses the same flags (`60-safety`).

### Update from upstream

1. Set `commit=` in `jstack/upstream` to the new upstream commit's full SHA, after reading what changed upstream (`git log -p <old>..<new> -- pstack`).
2. Run `scripts/sync-jstack`. A patch that no longer applies stops it with the patch's name, leaving `plugins/jstack/` untouched.
3. If a patch stopped step 2, run `scripts/rebase-jstack-patches <old commit>`. It replays the patches, in order, on the tree the new pin produces and writes them back. Where upstream and a patch changed the same paragraph it merges word by word (`jstack/wordmerge.py`), and it stops for a hand on what that cannot settle: resolve those in the scratch tree it names, then run it with `--continue` (`--abort` drops the attempt).
4. Re-run `scripts/sync-jstack`, review `git diff plugins/`, commit.

In a Claude Code session here, the `upstream-sync` skill (`.claude/skills/upstream-sync/`) walks these steps and holds the standing choices on what to adopt, adapt or drop.

### Change or refresh a patch

Patches are authored against the tree the earlier steps produce. Patch `NN` is diffed against upstream + substitutions + every patch numbered below it (move later patches aside while you work):

```shell
base=$(mktemp -d)/jstack-base
JSTACK_NO_CHECK=1 scripts/sync-jstack --out "$base"   # skip check and tests
cp -R "$base" "${base%-base}-edit"
# …edit files under …/jstack-edit…
(cd "$(dirname "$base")" && git diff --no-index jstack-base jstack-edit) \
  | sed -E 's#^(---|\+\+\+) (a|b)/jstack-(base|edit)/#\1 \2/#; s#^diff --git a/jstack-(base|edit)/(.*) b/jstack-(base|edit)/#diff --git a/\2 b/#' \
  > jstack/patches/NN-area.patch
```

A new file diffs as `a/jstack-edit/… b/jstack-edit/…`. The second `sed` rule rewrites that header so `git apply` creates the file. Without it `git apply` stops with `inconsistent new filename`.

Keep one area per patch, so an upstream change breaks one patch, not all. The exception is `70-reflect`, which crosses areas: a learning from a `/jstack:reflect` pass is added to that one patch, never to a new patch per pass and never as an edit under `plugins/jstack/` (the next sync would discard it). `scripts/sync-jstack --no-patches --out DIR` gives the tree before any patch. A new substitution row can shift text a patch is anchored to: rebuild each patch against the new table rather than editing hunks by hand.

### Type-check a mod

`claude plugin validate` type-checks a hooks module and its tests against the installed Claude Code's own declarations, but only as warnings. `scripts/check-mod <plugin dir>` turns them into failures, and plants one error in a scratch copy on every run to prove that they are still reported. `check-jstack`, `check-prompts` and CI all go through it. It needs `claude` and `jq`.

For the declarations themselves, run `/plugin-authoring` in a session. It names the `claude-code.d.ts` it wrote.

## Attribution and license

Everything here that is not listed below (the `coding-standards` skill, the scripts, the jstack patches, this README) is MIT-licensed, see [`LICENSE`](LICENSE). The resume plugin and supabase-prompts carry their own notices, named in their sections above. The `k8s-*` entries are not in this repo: Claude Code fetches them from k8s-servant/k8s-skills, which is Apache-2.0.

jstack is a fork of [pstack](https://github.com/cursor/plugins/tree/main/pstack) by Lauren Tan, MIT-licensed; the upstream notice is kept in [`plugins/jstack/LICENSE`](plugins/jstack/LICENSE). Pinned upstream: `cursor/plugins@67f6abcbeaa4b549c30f7fd7074424b3f747dcab` (pstack 0.15.51).
