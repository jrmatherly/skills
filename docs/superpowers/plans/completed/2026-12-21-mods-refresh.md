# Mods Refresh Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (recommended here: the code is written and tested) or superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix every confirmed fault in our two Claude Code mods (`prompts` and jstack's band), and make CI catch the next one.

**Architecture:** No new features. `prompts` stops losing text. jstack keeps its step list with the conversation, through the engine, instead of in a store that only grows. One script, `scripts/check-mod`, replaces the type lookup that both check scripts carry.

**Tech Stack:** TypeScript hooks modules, Claude Code 2.1.354 (`claude plugin validate`, `claude plugin test`), bash, `jq`, GitHub Actions.

**Spec:** the "Findings" and "Declined" sections below. There is no separate spec file. The owner's decisions in `docs/superpowers/specs/completed/2026-12-19-prompt-library.md` still hold, and nothing here changes one.

**The code is written.** `2026-12-21-mods-refresh/` beside this file, deleted before the pull request and still in commit `29f9522`, held one patch per task, with its tests and docs. They were made against `2494d39`, and Tasks 1 to 3 were run from a clean clone exactly as written below. Always apply them with `--whitespace=nowarn`: stripping whitespace would corrupt the jstack patches inside the third one. If `main` has moved and a patch no longer applies, use `git apply --3way`, and rebuild the jstack patches by the README's "Change or refresh a patch".

## Findings

Run on 2026-12-21 on Claude Code 2.1.354, in a terminal or with `claude -p`. Nothing was run in the Desktop app.

| # | Finding | Evidence | Task |
| --- | --- | --- | --- |
| F1 | **`/p <name>` typed while Claude works destroys what you type next.** The command waits for the turn to end, then replaces the whole box | A queued fill replaced "my later words". With `immediate: true` it landed at once, and the later words survived | 2 |
| F2 | **`/p save` loses folded text.** The box shows a long paste as `[Pasted text #1 +60 lines]`, and the middle of a very long text as `[...Truncated text #2 +530 lines...]`. Only the marker is saved | The stored value was the 26-character marker. The second marker appeared after `/p` filled an 18,929-character prompt. Upstream: anthropics/claude-code#115423, open | 2 |
| F3 | **One control character blanks a whole mod.** In a prompt's description it blanks the picker. In a step it removes the band, with all its buttons | Reproduced in `claude plugin test`: "a text child holds a control character" | 2, 3 |
| F4 | **The model never sees the current step list in its system prompt.** jstack adds the list there, but the engine keeps sending the section that the thread started with, which is usually empty | A probe set its value to 7 and resumed. The model still read `null` | 3 |
| F5 | **jstack's store only grows.** It keeps one list per session and never deletes one. A fork can't find its parent's list | 525 lists, 467 KB of a 4 MiB limit. At the limit, saving fails without a message | 3 |
| F6 | **CI doesn't type-check the mods, and three places say it can't.** `claude plugin validate` has type-checked since 2.1.323, as warnings | Planted errors in `hooks/` and `tests/` were reported with no `tsc` installed. anthropics/claude-code#99771 is closed | 1 |
| F7 | **The README misstates what jstack's mod touches.** It says no network calls, and only `pnpm check` and `open` as processes | `meter.tsx` calls `/health` and runs `uvx` or `uv` | 3 |
| F8 | A SnippetsLab reply that is too long is reported as "returned no JSON" | The live server's 108,822-character reply was replaced by a notice | 2 |
| F9 | The menus are guarded for a mobile app without `Select`. Every surface has had it since 2.1.325 or earlier | The type declarations | 3 |
| F10 | A Claude Code release can break a mod without any commit here. A failed hook is skipped without a word to the person | CI runs only on a push to `main` or a pull request | 1 |
| F11 | **The band vanishes for the rest of a session, or its Memory button says "down" while the server is up.** Found in Task 4 Step 1, and in `main` before this branch. The engine replaces a draw when a newer one starts, as `/p` causes, and every call the old draw made then rejects. The probe cached that as "down", or kept a rejected promise that every later draw awaited | Five sessions saving a 60-line prompt 14 times each: the band went in 1 of 3 on the branch and 2 of 2 on `main`. The log reads `hook failed closed: jstack`. In a sixth and seventh, on the branch and on `main`, "down" stayed for the last 11 of 14 commands, with 1 reply to 12 and 11 requests | 3a |

## Declined

| Idea | Why not |
| --- | --- |
| Copying features from the five repositories studied | None fixes a fault of ours. The scratchpad, snippet shelf and pin-memo do less than `/p` does already |
| `validate --strict` | It fails on the missing `version`, which is deliberate |
| Pinning Claude Code in CI | It would hide the drift that F10 is about |
| `engines` in jstack's `plugin.json` | An older Claude Code would then refuse all 57 skills, not only the band |
| Reading Ponytail's per-project level | Every one of the 7,288 saved levels on the owner's Mac is `full`. Ponytail's own band reads the shared file too |
| Changing `/p send` for anthropics/claude-code#118676 | It was sent and answered in the terminal, idle and mid-turn |
| Changing background processes for #115125 | Not reproduced: a queued message was answered at 13 s while a 40 s process ran |
| Refusing a fill when the box isn't empty | Only a SnippetsLab prompt leaves time to type during its lookup, and replacing the box is what `/p <name>` is for |
| Rejecting a kept list whose step holds a control character | `clean` runs on every write, so only a hand-edited transcript could hold one |
| Clearing the old lists by hand instead of in the mod | Other sessions write the same file. The engine's `delete` takes the store's lock |
| `timeoutMs` in place of the `/health` race, `$.agent.list()`, skipping sync in `claude -p` | They work today. No failure was found |

**For home-cluster's Hindsight plan, Task 7A, not this PR:** the Memory button calls `/health` with no extra headers. Once memory is reached through Cloudflare Access away from home, the button will say "down" unless it sends the config's `apiHeaders`.

## Global Constraints

- One branch, `mods-refresh`, which already holds this plan, and one pull request in `jrmatherly/skills`. dotfiles needs no change. Opening the pull request and merging it each need the owner's go-ahead.
- `plugins/jstack/` is generated. Any change after Task 3 goes through `jstack/patches/` and `scripts/sync-jstack`.
- Commit subjects are short, imperative, sentence case, with no prefix. No `version` in either `plugin.json`. A README edit goes in the same commit as the behavior it describes.
- Add nothing that names the owner, his private repositories or his paths to either plugin.
- Minimum Claude Code: 2.1.337 for `prompts` (`overflowY` in a pane), 2.1.333 for jstack's band (`lasts: "transcript"`).

## Review Focus

1. A subagent compacts its own transcript: it must not be handed the main session's step list. The rehearsal did hand it over until the hook checked `agent_id`. Test in Task 3.
2. Another hook also adds context after a compaction: both must reach the model. Test in Task 3.
3. A kept list of another shape, from an older build, must read as no list. Test in Task 3.
4. A control character in a prompt's **body** must survive, because only drawn text is cleaned. Test in Task 2.
5. A future release changes the wording of `validate`'s report: `check-mod` must fail, not pass. It plants an error on every run to find out.

A session started before the update and resumed after it shows no step list until the next `set`. That is accepted, once.

---

### Task 1: One mod check, with types, also in CI

First, so that Tasks 2 and 3 are checked against the Claude Code that is installed.

**Files:** creates `scripts/check-mod`. Changes `scripts/check-jstack`, `scripts/check-prompts`, `scripts/sync-jstack`, `.github/workflows/check.yml`, `README.md`, `CLAUDE.md`, `.gitignore`. Deletes `jstack/tests/check-jstack-types.sh`.

**Interfaces:** `scripts/check-mod <plugin dir>` exits 0 when the mod validates, has no type error and passes its tests, else 1 with the reason on stderr. It needs `claude` and `jq`. `--no-types` is gone from both check scripts.

- [x] **Step 1: Apply**

```bash
P=docs/superpowers/plans/2026-12-21-mods-refresh
git apply --whitespace=nowarn $P/1-check.patch
```

- [x] **Step 2: Run** `scripts/check-prompts` and `scripts/check-jstack`. Expected: exit 0 from both, on the unchanged mods.
- [x] **Step 3: Prove that it can fail.** Append `const z: number = 'q'; void z` to `plugins/prompts/hooks/sync.ts` and run `scripts/check-prompts`. Expected: exit 1, naming `hooks/sync.ts` and `TS2322`. Undo the line.
- [x] **Step 4: Run** `shellcheck --severity=warning scripts/* .githooks/* .claude/hooks/* jstack/tests/*.sh`, `actionlint .github/workflows/check.yml` and `grep -rnE 'no-types|Refresh the mod types|check-jstack-types' . --exclude-dir=.git --exclude-dir=node_modules --exclude-dir=superpowers`. Expected: no output from any.
- [x] **Step 5: Commit** `Type-check the mods in CI through claude plugin validate`.

### Task 2: `prompts` stops losing text

**Files:** `plugins/prompts/`: `hooks/{register.tsx,library.ts,snippetslab.ts}`, three test files, `.claude-plugin/plugin.json`, `README.md`, `CHEATSHEET.md`.

- [x] **Step 1: Apply the tests and watch them fail.**

```bash
git apply --whitespace=nowarn --include='plugins/prompts/tests/*' $P/2-prompts.patch
scripts/check-mod plugins/prompts
```

Expected: 104 pass and 4 fail: the `p` registration, folded text, control characters in a description, and a reply cut for length.

- [x] **Step 2: Apply the rest.**

```bash
git apply --whitespace=nowarn --exclude='plugins/prompts/tests/*' $P/2-prompts.patch
scripts/check-prompts
```

Expected: exit 0.

- [x] **Step 3: Commit** `Run /p at once and refuse to save folded text`.

### Task 3: jstack keeps its step list with the conversation

**Files:** `jstack/patches/{90-band,97-context}.patch`, and what they generate: `plugins/jstack/hooks/{register,meter}.tsx`, `tests/step-band.test.tsx`, `skills/j-mode/SKILL.md`. Also `README.md`, the band's section.

What it changes: the list is written with `lasts: 'transcript'` and checked by `toBoard` on every read. The `prompt.compose` hook is gone. After a compaction of the main conversation, a `classic.SessionStart` hook restates the list as added context. Step text is cleaned on the way in. The old stored lists are deleted at session start. The j-mode skill no longer tells the model to `set` again after `/branch`, which would now throw away the progress.

- [x] **Step 1: Apply the tests and watch them fail.**

```bash
git apply --whitespace=nowarn --include='plugins/jstack/tests/*' $P/3-jstack.patch
scripts/check-mod plugins/jstack
```

Expected: 52 pass and 6 fail.

- [x] **Step 2: Apply the rest and regenerate.**

```bash
git apply --whitespace=nowarn --exclude='plugins/jstack/tests/*' $P/3-jstack.patch
git add -A
scripts/sync-jstack
git diff --stat
```

Expected: `sync-jstack` exits 0, and `git diff --stat` prints nothing. The patches then reproduce the generated tree.

- [x] **Step 3: Run** `claude plugin validate plugins/jstack | grep kept`. Expected: `state kept: jstack.board`.
- [x] **Step 4: Commit** `Keep the step list with the conversation, not in the store`.

### Task 3a: The band survives a replaced draw (added while carrying out the plan)

**Files:** `jstack/patches/90-band.patch`, and what it generates: `plugins/jstack/hooks/meter.tsx`, `tests/meter-band.test.tsx`. Also one word in `README.md`.

- [x] Each draw makes its own `/health` probe. A replaced draw's answer isn't cached, and a refused timer can't throw. Commits `Keep the band when the engine replaces a draw` and `Cache the memory state when draws overlap`.
- [x] Both tests failed before their fix. Live on the final code: six sessions, 78 commands, the band and "on" every time, with replaced draws in all six.

The test kit can't replace a draw, so only the live run covers the `signal.aborted` check. `3-jstack.patch` holds Task 3 without this task.

### Task 4: Land it, and look at it live

- [x] **Step 1: Terminal**, with `claude --plugin-dir plugins/prompts --plugin-dir plugins/jstack`. All of these passed in the rehearsal:

| Do | Pass |
| --- | --- |
| Type `/p <name>` while Claude writes, clear the box, type other words | The fill lands at once. The other words are still there when the turn ends |
| Paste 60 lines, clear the box with Ctrl+U, `/p save x` | "Not saved", and `/p list` has no `x` |
| `/p save x `, then paste the lines and press Enter | The whole text is saved |
| Set a two-step list and finish one, then `/branch` | The band still shows step 2/2 |
| `/rewind` to before the step was finished | The band shows step 1/2 |
| `/clear` | The band has no step row |

- [x] **Step 2:** Run every step of `check.yml` locally, then `/code-review` on the branch.
- [x] **Step 3:** Delete `docs/superpowers/plans/2026-12-21-mods-refresh/`. On the owner's go, open the pull request. Its run is the first of `check-mod` on Linux: if validate finds no planted error there, the job goes red and says so.
- [x] **Step 4: After "merge it":** `claude plugin marketplace update jrmatherly-skills`, then `claude plugin update` for `jstack@jrmatherly-skills` and `prompts@jrmatherly-skills`. The owner restarts Claude Code.
- [x] **Step 5 (replaced, see Outcome): Desktop, not rehearsed.** In a Code tab session, repeat the first five rows of the table. Also look at whether the band draws its buttons before its text (anthropics/claude-code#113417), and whether the picker's filter field scrolls away with a long list (#118707). Both are upstream faults: record what you see, and change nothing here for them. Check that jstack's file in `~/.claude/plugins/store/` has no `steps:` key left. An older session that is still open can write one more, and the next start clears it.
- [x] **Step 6:** Move this plan to `completed/` with an Outcome section that holds the Desktop result. The local copies that nothing reads now can go: `~/.cache/jstack/` and the git-ignored `jstack/types/`.

## Outcome

Closed on 2026-12-22. The work merged as jrmatherly/skills#27 (`9543a63`), and both plugins were updated on the owner's Mac.

- **`immediate: true` has no effect in Desktop.** There, `/p` still waits for the turn to end. Task 2's fix for F1 works in the terminal only. The panel plan (`2026-12-22-prompts-panel.md`, finding F1) measured this and added buttons that work mid-turn.
- **The five-row Desktop check in Task 4 Step 5 was not run.** The panel plan replaced the picker that it tested, and has its own Desktop check. The two upstream faults named in that step were not looked at here.
- **jstack's store is clean.** On 2026-12-22 it held two settings and no `steps:` key.
- **One declined idea was built after all.** "Copying features from the five repositories studied" misread what the owner had asked for. The panel plan covers it.
- **Leftovers deleted:** `~/.cache/jstack/` and `jstack/types/`, with the `.gitignore` and `CLAUDE.md` lines that named the second.
