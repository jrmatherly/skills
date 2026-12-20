# The `prompts` plugin, Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A plugin, `prompts@jrmatherly-skills`, that gets a person's saved prompts into Claude Code fast, in the Desktop Code tab and the terminal:

- `/p <name>` fills the prompt box;
- `;;name` expands on send;
- `/p` opens a picker;
- `/p save` keeps scratch text.

The prompts come from the person's own git repository or local folder, plus SnippetsLab if they want it.

**Architecture:** A hooks module ("mod") with no skills.

- **Pure modules do the work:** parse library files, resolve a name across sources, expand a body.
- **Thin adapters reach the outside:** git through `$.process.run`, SnippetsLab through `$.mcp`, the scratchpad through `$.store`.
- **`register.tsx` only wires** events to them.

Every source becomes the same `PromptEntry`, so the commands, the trigger and the pane all see one list.

**Tech Stack:** TypeScript hooks module for Claude Code 2.1.352 (`claude-code` and `claude-code/testing` types), `claude plugin validate`, `claude plugin test`, `tsc`, bash, GitHub Actions.

**Spec:** [`docs/superpowers/specs/completed/2026-12-19-prompt-library.md`](../../specs/completed/2026-12-19-prompt-library.md). Read its "Owner's decisions" and "Measured" sections in full before starting. A task that contradicts a decision is wrong.

## Global Constraints

**Plugin layout and manifest**

- The plugin lives at `plugins/prompts/`, with a marketplace entry `"source": "./plugins/prompts"`.
- `plugin.json` has `name`, `description`, `author`, `"types": "./types/index.d.ts"` and `license`, and no `version`: a merge to `main` is the release (`CLAUDE.md`).
- Nothing in the plugin's code or docs names the owner, his repositories or his paths. `author` and the `LICENSE` copyright line are the only personal fields.

**`userConfig`**

Every field has a `title` and a `description`; `claude plugin validate` rejects a field without them (measured). None is `required` and none is `sensitive`. The keys, exactly:

| Key | Type | Default |
| --- | --- | --- |
| `repo` | string | `""` |
| `branch` | string | `"main"` |
| `folder` | string | `""` |
| `local_dir` | directory | `""` |
| `snippetslab_folder` | string | `""` |
| `refresh_hours` | number | `6`, min `0` |

**Commands, trigger, naming**

- Command name `p`, with no alias. An alias another command holds refuses the whole registration (types, `CommandSpec.aliases`).
- `/p` replies that carry prompt text or lists use `isTextDisplayOnly: true`, so they don't enter the model's context.
- The trigger prefix is `;;`, fixed.
- Resolution order: scratch, then library, then SnippetsLab. Within one source, the first by sorted path (or title) wins, and the rest are shadowed. An exact name beats an alias.
- Reserved first words: `send`, `save`, `rm`, `sync`, `status`, `list`. A prompt with one of those names is listed as unreachable by `/p <name>`; `;;name` still works for it.

**Sync and processes**

- The repository lives in `<CLAUDE_PLUGIN_DATA>/library`. The data folder comes from `(await $.process.hookEnv()).CLAUDE_PLUGIN_DATA`.
- No shell anywhere: `$.process.run` with argv arrays only. Git runs with `env: { GIT_TERMINAL_PROMPT: '0', GIT_SSH_COMMAND: 'ssh -o BatchMode=yes' }`. Prompt bodies are never executed or included.
- Session start never waits on the network. Sync runs as `void syncRepo(…).then(rebuildIndex).catch(recordError)`, and every voided promise has a `.catch`.

**Landing**

- Commit subjects are short, imperative, sentence case, with no prefix.
- Work on a branch with a PR. Push only on the owner's go-ahead, and merge only on "merge it".

## Decided while writing this plan

**Library files**

- A file's name is its front matter `name`, else its file name without `.md`.
- Names are lower-cased slugs (`[a-z0-9-]`, leading and trailing hyphens trimmed). Files with an empty slug are skipped, and so is `README.md` at any level.
- Front matter handles CRLF line ends and quoted single-line values. `aliases` is a `[a, b]` flow list only; a block list is not parsed, and the README says so.
- The library walk:
  - skips dot-folders and links (`fs.list` reports a link as `other`);
  - skips files over 256 KiB;
  - stops at depth 6 or after 2,000 files, recording the cap in the status.

**Expansion**

- `$ARGUMENTS` in a body is replaced everywhere with `body.split('$ARGUMENTS').join(args)`. A body without it gets the text appended after a blank line. With no text, `$ARGUMENTS` becomes `""`.

**Sync**

- One path for every case. `git init` the folder when it's missing, then `git -C <dir> fetch --depth 1 <repo> <branch>` and `git -C <dir> reset --hard FETCH_HEAD`, with a 60 s timeout.
- Fetching by URL ignores any old remote. The reviewer measured this recovering from an upstream force-push and from a change of `repo`. `clone --depth 1` with `pull --ff-only` wedges after a force-push (measured).
- A sync runs when the last success is older than `refresh_hours`, or when `repo` or `branch` differ from those recorded at the last success.
- Two sessions don't sync at once. Each claims the run with `$.store.set('sync-claim', Date.now(), { ifVersion })` after a versioned get, and a claim older than 5 minutes may be taken over.

**Scratchpad**

- One store key per entry, `scratch:<slug>`, listed with `$.store.keys()`, so a set or a delete is atomic.
- An entry over 64 KiB is refused with a message.

**Sending and filling**

- An unknown `;;name` stays as typed, and `$.ui.toast` names it. A `;;` with no name after it is left alone.
- When `$.prompt.fill` answers `isFilled: false`:
  - with `refusal` `no_composer` or `dialog`, or none: `/p <name>` returns the expansion as display-only text, plus the line `Not filled (<refusal>). Type ;;<name> in a plain prompt to send it.`
  - with `unanswered`: the text may have landed, so it says only `The app did not confirm the fill.`
- Every `$.prompt.submit` from a press or a command is fired with `void`, never awaited. By default it waits for the session to be idle, and the owner's press on the probe's Send button timed out its hook at 10 s while a turn ran.
- Each submit passes a `consent` string the plugin writes: `Pressed Send on <name>` from the pane, `Typed /p send <name>` from the command. With it, the turn counts as the person's. The press event carries no consent of its own.
- A sync failure is shown once as a toast, per new error text, and kept for `/p status`.

**SnippetsLab**

- One `search_snippets` call (`folders: [<folder>]`, `limit: 0`) per index build. Titles are slugged to names.
- The body is fetched with `get_snippet` (`ignore_size_limit: true`) only when used.

## Review Focus

1. **A clone that fails or never finished** (bad URL, no network, a private repo without credentials, a host key prompt). Expect: the session starts, `/p status` shows the git error, one toast, and other sources still work. Pinned in Task 4.
2. **The Desktop app not attached yet**, so the fill is refused. Expect: the expansion is printed with the `;;` hint, and nothing is sent. Pinned in Task 6.
3. **SnippetsLab absent or disconnected.** Expect: no error at session start, and `/p status` says `snippetslab: not connected (<reason>)`. Pinned in Task 5.
4. **The same name twice**, across sources or within one. Expect: the order rules above, and `/p list` and the pane mark the shadowed ones. Pinned in Task 3.
5. **`;;name` inside a slash command, or inside a fenced code block.** Expect: the slash command is untouched (the engine skips rewrites when `e.command` is set). In a fence the text is still expanded; that is documented, not guarded. Pinned in Task 7 (the slash case).

---

### Task 1: Scaffold the plugin, its check, and the Desktop send probe

**Files:**
- Create: `plugins/prompts/.claude-plugin/plugin.json`, `plugins/prompts/hooks/hooks.json`, `plugins/prompts/hooks/register.tsx`, `plugins/prompts/hooks/library.ts` (the `Source` and `PromptEntry` types only, so the contract can import them), `plugins/prompts/types/index.d.ts`, `plugins/prompts/tests/register.test.tsx`, `plugins/prompts/.gitignore` (copy `plugins/jstack/.gitignore`), `plugins/prompts/LICENSE` (MIT, the owner's name), `scripts/check-prompts`
- Modify:
  - `.claude-plugin/marketplace.json`: append the entry.
  - `.github/workflows/check.yml`: add `- run: scripts/check-prompts --no-types` after `scripts/check-jstack --no-types`.
  - `CLAUDE.md`: a `scripts/check-prompts` bullet in its checks list.

**Interfaces:**
- Produces:
  - `register: Register` in `hooks/register.tsx`, with the `userConfig` from Global Constraints.
  - `type Source = 'scratch' | 'library' | 'snippetslab'` and `type PromptEntry` (exactly as in the spec's Design section), exported from `hooks/library.ts`.
  - The `PluginState` contract `prompts: { query: string }` in `types/index.d.ts`, used by Task 9's pane. Sync status lives in `$.store`, not in state.

- [x] **Step 1: Write the manifest and an empty `register`,** then write the failing test `session.start registers p`: fake `command.register` the way `plugins/jstack/tests/step-band.test.tsx` fakes `tool.register`, start a session, and assert the spec includes `{ name: 'p', argumentHint: '[name] [text] | list | save | send | rm | sync | status' }`.
- [x] **Step 2: Write `scripts/check-prompts`** from `scripts/check-jstack`'s reusable core only:
  - `claude plugin validate plugins/prompts`;
  - `tsc` unless `--no-types` is given (as `check-jstack`);
  - `claude plugin test` on a temp copy of `.claude-plugin hooks types tests`.

  Header comment, `set -uo pipefail`.
- [x] **Step 3: Run it and see the test fail.** Run: `scripts/check-prompts`. Expected: validate passes and the test fails, because `register` doesn't register `p` yet.
- [x] **Step 4: Implement** the `session.start` registration.
- [x] **Step 5: Run it and see it pass.** Run: `scripts/check-prompts && scripts/check-marketplace`. Expected: both exit 0.
- [x] **Step 6: Probe `/p send` in Desktop (owner, about 2 minutes).** The marketplace on this Mac is the GitHub one, so don't add the folder as a marketplace.
  - Load the plugin from disk: set `CLAUDE_CODE_PLUGIN_DIRS=~/dev/skills/plugins/prompts` in the `env` block of `~/.claude/settings.json`, then start a new Desktop Code tab session. In a terminal it's `claude --plugin-dir ~/dev/skills/plugins/prompts`. Options are then keyed `prompts@inline`.
  - Temporarily make `command.run` for `p` run `void $.prompt.submit({ text: 'PROBE send from /p. Reply: received.', asUser: true, consent: 'Typed /p send' })` and return at once.
  - Send `/p`, and record in this plan's Outcome whether the prompt was sent and answered.
  - **If it was not, drop `/p send` from Task 8 but keep the pane's Send button** (measured to work from a press), and note it in the spec's Measured table.
  - Revert the probe code and remove the env entry.
- [x] **Step 7: Commit.** Run: `scripts/check-prompts`. Subject: `Add the prompts plugin scaffold and its check`.

### Task 2: Parse library files into entries

**Files:**
- Modify: `plugins/prompts/hooks/library.ts`
- Create: `plugins/prompts/tests/library.test.ts` (importing `../hooks/library.ts` directly works under `claude plugin test`, measured)

**Interfaces:**
- Consumes: `PromptEntry` (Task 1).
- Produces:
  - `slug(s: string): string`.
  - `parseLibraryFile(path: string, text: string): PromptEntry | null`.
  - `readLibrary($: Engine, roots: string[]): Promise<{ entries: PromptEntry[]; capped?: string }>`. It walks each root with `$.fs.list` within the limits in "Decided", and reads `*.md` with `$.fs.read`.

- [x] **Step 1: Write the failing tests:**
  - `front matter name, description, aliases win over the file name`: `parseLibraryFile('/r/x/Code Review.md', '---\nname: review\ndescription: Review the diff\naliases: [cr]\n---\nReview $ARGUMENTS')` → `{ name: 'review', aliases: ['cr'], description: 'Review the diff', source: 'library', body: 'Review $ARGUMENTS', ref: '/r/x/Code Review.md' }`.
  - `CRLF and quoted values parse`: the same file with `\r\n` line ends and `description: "Review: the diff"`.
  - `no front matter: the slugged file name`: `'/r/-Code Review-.md'` with body `'hi'` → name `code-review`, description `''`.
  - `an empty slug is skipped`: `'/r/!!!.md'` → `null`.
  - `readLibrary skips dot-folders, links, README.md and large files, and reports a cap`, with `fs.list`, `fs.stat` and `fs.read` faked over a small tree and the file cap lowered through a test-only parameter.
- [x] **Step 2: Run and see them fail.** Run: `scripts/check-prompts`.
- [x] **Step 3: Implement.** Front matter is the block between a leading `---` line and the next `---` line. No YAML dependency.
- [x] **Step 4: Run and see them pass.**
- [x] **Step 5: Commit.** Subject: `Parse prompt library files`.

### Task 3: Merge sources and expand bodies

**Files:**
- Create: `plugins/prompts/hooks/expand.ts`, `plugins/prompts/tests/expand.test.ts`

**Interfaces:**
- Consumes: `PromptEntry`, `Source` (Task 1).
- Produces:
  - `merge(lists: PromptEntry[][]): { entries: PromptEntry[]; shadowed: PromptEntry[] }`. Lists come in the order scratch, library, snippetslab, each already sorted.
  - `find(entries: PromptEntry[], name: string): PromptEntry | undefined`, exact name first, then alias.
  - `expand(body: string, args: string): string`.
  - `findTriggers(text: string): string[]`, the unique names after `;;`.
  - `replaceTriggers(text: string, bodies: Map<string, string>): string`.

- [x] **Step 1: Write the failing tests:**
  - `scratch shadows library shadows snippetslab`: three entries named `x` from different sources → `entries` holds the scratch one and `shadowed` holds the other two.
  - `within a source the first wins`: two library entries named `x` at `/a/x.md` and `/b/x.md` → `/a/x.md` wins.
  - `exact name beats alias`: entry `cr` and entry `review` with alias `cr` → `find('cr')` is the entry named `cr`.
  - `expand everywhere, literal $ in args`: `expand('$ARGUMENTS and $ARGUMENTS', 'a $& b')` → `'a $& b and a $& b'`; `expand('Review', 'auth.ts')` → `'Review\n\nauth.ts'`; `expand('Review', '')` → `'Review'`.
  - `findTriggers and replaceTriggers`:
    - `findTriggers('hi ;;review and ;;nope http://x;;y')` → `['review', 'nope']`;
    - `replaceTriggers` with `{ review: 'R' }` → `'hi R and ;;nope http://x;;y'`;
    - a bare `';;'` stays unchanged.
- [x] **Step 2: Run and see them fail.**
- [x] **Step 3: Implement.** The trigger regex is `/(^|\s);;([a-z0-9-]+)/g`.
- [x] **Step 4: Run and see them pass.**
- [x] **Step 5: Commit.** Subject: `Merge prompt sources and expand bodies`.

### Task 4: Scratchpad and repository sync

**Files:**
- Create: `plugins/prompts/hooks/scratch.ts`, `plugins/prompts/hooks/sync.ts`, `plugins/prompts/tests/scratch.test.ts`, `plugins/prompts/tests/sync.test.ts`

**Interfaces:**
- Consumes: `PromptEntry`, `slug` (Tasks 1-2).
- Produces:
  - `listScratch($): Promise<PromptEntry[]>`.
  - `saveScratch($, name: string, body: string): Promise<PromptEntry | { error: string }>`.
  - `removeScratch($, name: string): Promise<boolean>`.
  - `type SyncStatus = { lastSync?: number; repo?: string; branch?: string; error?: string }`, kept in store key `sync`.
  - `syncRepo($, opts: { repo: string; branch: string; dataDir: string; refreshHours: number; force?: boolean }): Promise<SyncStatus>`. It never rejects: a rejected `process.run` becomes `error`.

- [x] **Step 1: Write the failing tests:**
  - `save, list, overwrite, remove round-trip`, with `mock.store`.
  - `a save names a slug`: `saveScratch($, 'My Draft', 'x')` lists as `my-draft`.
  - `an entry over 64 KiB is refused`.
  - `first sync inits, fetches by URL and resets`: fake `process.run` and record argv. Expect `git init <dir>/library`, then `git -C <dir>/library fetch --depth 1 <repo> <branch>`, then `reset --hard FETCH_HEAD`, each with `GIT_TERMINAL_PROMPT=0` in `env`.
  - `a fresh sync skips; stale or a changed repo syncs`, using `mock.clock` and a stored `sync` record.
  - `a failed fetch keeps the error and resolves`: `{ exitCode: 128, stderr: 'fatal: could not read Username' }` → `error` contains it.
  - `a rejected process.run resolves with an error`: the fake throws `timed out`.
  - `a live claim from another session skips the run`.
- [x] **Step 2: Run and see them fail.**
- [x] **Step 3: Implement both modules.**
- [x] **Step 4: Run and see them pass.**
- [x] **Step 5: Commit.** Subject: `Keep a scratchpad and sync the prompts repository`.

### Task 5: SnippetsLab source

**Files:**
- Create: `plugins/prompts/hooks/snippetslab.ts`, `plugins/prompts/tests/snippetslab.test.ts`

**Interfaces:**
- Consumes: `PromptEntry`, `slug` (Tasks 1-2).
- Produces:
  - `listSnippets($, folder: string): Promise<{ entries: PromptEntry[]; error?: string }>`.
  - `snippetBody($, uuid: string): Promise<string>`.
  - Both first call `$.mcp.connect('snippetslab')` and return `error: 'not connected (<reason>)'` when `isConnected` is false. They wrap `$.mcp.call` in try/catch and check `isError`.

- [x] **Step 1: Write the failing tests:**
  - `lists a folder's titles as entries`: fake `mcp.connect` → `{ isConnected: true }` and the search `mcp.call` → two snippets → entries with `source: 'snippetslab'` and the UUID as `ref`, sorted by title.
  - `not connected is an error, not a throw`: `{ isConnected: false, reason: 'unlisted' }` → `{ entries: [], error: 'not connected (unlisted)' }`.
  - `body joins fragment contents and asks for no size limit`: assert `get_snippet` got `ignore_size_limit: true`.
- [x] **Step 2: Run and see them fail.**
- [x] **Step 3: Implement.** Read `structuredContent` when present, else parse the first text `content` item as JSON.
- [x] **Step 4: Run and see them pass.**
- [x] **Step 5: Commit.** Subject: `Read prompts from a SnippetsLab folder`.

### Task 6: The index and `/p <name>`

**Files:**
- Modify: `plugins/prompts/hooks/register.tsx`, `plugins/prompts/tests/register.test.tsx`

**Interfaces:**
- Consumes: Tasks 2-5.
- Produces:
  - `loadIndex($, options): Promise<{ entries; shadowed; errors: string[] }>`.
  - `rebuildIndex($, options): Promise<void>`, which refreshes a module-level cache. It runs at `session.start` (a reload raises it again) and after a sync completes, `/p sync`, `/p save` and `/p rm`.

- [x] **Step 1: Write the failing tests:**
  - `/p review auth.ts fills the expansion`: fake `prompt.fill` → `{ isFilled: true }`, and assert it got `{ text: 'Review auth.ts', mode: 'replace' }`.
  - `a refused fill prints the expansion and the hint, sends nothing, display-only`: `prompt.fill` → `{ isFilled: false, refusal: 'no_composer' }`. The result has `isTextDisplayOnly: true` and its text contains the expansion and `Type ;;review in a plain prompt to send it.`. No `prompt.submit` was raised.
  - `an unanswered fill does not say Not filled`.
  - `a first sync completing rebuilds the index`: start with no clone, let the faked fetch resolve, then `/p review` fills a library prompt with no `/p sync`.
- [x] **Step 2: Run and see them fail.**
- [x] **Step 3: Implement.**
- [x] **Step 4: Run and see them pass.** Run: `scripts/check-prompts`.
- [x] **Step 5: Commit.** Subject: `Fill the prompt box from /p`.

### Task 7: The `;;` trigger

**Files:**
- Modify: `plugins/prompts/hooks/register.tsx`, `plugins/prompts/tests/register.test.tsx`

**Interfaces:**
- Consumes: `findTriggers`, `replaceTriggers` (Task 3), the index (Task 6), `snippetBody` (Task 5).

- [x] **Step 1: Write the failing tests:**
  - `;;review in a plain prompt is rewritten on send`: raise `prompt.submit` with `text: 'please ;;review'` → the text passed on is `'please Review'`.
  - `a SnippetsLab trigger awaits its body`: the faked `get_snippet` returns `S` → `'x ;;snip'` becomes `'x S'`.
  - `a slash command is passed on untouched`: `prompt.submit` with `command` set and text `/foo ;;review` → unchanged.
  - `an unknown ;;name toasts and passes the text on`.
- [x] **Step 2: Run and see them fail.**
- [x] **Step 3: Implement.** Find the names, await every body, then replace. Also add a `prompt.autocomplete` hook on `{ token: /^;;/ }` returning one row per matching entry, with `text` = `;;name ` (the expansion happens on send), `label` = `;;name`, `description` = the source and description. It isn't drawn in Desktop (measured) and the test kit's `$.prompt` has no autocomplete call, so it has no test. The README marks it terminal only.
- [x] **Step 4: Run and see them pass.**
- [x] **Step 5: Commit.** Subject: `Expand ;; triggers on send`.

### Task 8: Save, remove, sync, status, list, send

**Files:**
- Modify: `plugins/prompts/hooks/register.tsx`, `plugins/prompts/tests/register.test.tsx`

- [x] **Step 1: Write the failing tests:**
  - `/p save draft with text, then /p draft fills it`.
  - `/p save with no text saves the current draft`: fake `prompt.read` → `{ text: 'abc', cursor: 3 }`.
  - `/p rm draft removes it`.
  - `/p sync forces a fetch and rebuilds`.
  - `/p status lists sources, counts, last sync and errors`, display-only, including `snippetslab: not connected (unlisted)`, a git error, a walk cap, and prompts unreachable by a reserved name.
  - `/p list prints every entry, marking shadowed ones`, display-only.
  - `a new sync error toasts once`.
  - `/p send review submits with consent and returns at once`, only if Task 1 Step 6 kept it. Assert `{ asUser: true, consent: 'Typed /p send review' }`.
- [x] **Step 2: Run and see them fail.**
- [x] **Step 3: Implement.**
- [x] **Step 4: Run and see them pass.**
- [x] **Step 5: Commit.** Subject: `Add save, rm, sync, status and list to /p`.

### Task 9: The picker pane

**Files:**
- Modify: `plugins/prompts/hooks/register.tsx`, `plugins/prompts/tests/register.test.tsx`

**Interfaces:**
- Consumes: the index (Task 6), the `query` contract (Task 1).
- Produces: `/p` with no arguments runs `$.ui.open({ id: 'prompts', title: 'Prompts', focus: true })`. A `ui.render` hook on `{ component: 'Pane', requestId: 'prompts' }` draws:
  - an `Input` with `autoFocus`, `onInput` writing the `query` atom, and `onSubmit` filling the first match;
  - a row per matching entry: name, source, description, `(shadowed)` where it applies, and **Fill** and **Send** buttons.

  Fill calls `$.prompt.fill` and closes the pane. Send fires `void $.prompt.submit({ text, asUser: true, consent: \`Pressed Send on ${name}\` })` and closes the pane.

- [x] **Step 1: Write the failing tests:**
  - `the pane filters by query on terminal and desktop`: mount `Pane` on both surfaces with three entries, send `ui.input({ kind: 'change' })` with `rev`, and expect exactly one row `review`.
  - `Enter fills the first match`.
  - `Fill fills and closes`.
  - `Send submits with consent without awaiting`: the faked `prompt.submit` never resolves, and the press still returns.
  - `/p with the pane not placed prints the list and closes the pane`: fake `ui.open` → `{ isPlaced: false, reason: 'no-surface' }` → display-only text listing every entry, and `ui.close` was raised for `prompts`.
- [x] **Step 2: Run and see them fail.**
- [x] **Step 3: Implement,** following `examples/pane.tsx` in the plugin-authoring skill for the atom and the render hook.
- [x] **Step 4: Run and see them pass.**
- [x] **Step 5: Commit.** Subject: `Add the prompt picker pane`.

### Task 10: Documentation

**Files:**
- Create: `plugins/prompts/README.md`
- Modify: `README.md` (a "Claude Code plugins" row and the install/update lines, beside jstack's), `CLAUDE.md` (a hand-written row in the table at lines 7-16)

- [x] **Step 1: Write `plugins/prompts/README.md`** with these sections, using the **technical-writing** skill (jstack):
  - **Install.** Terminal: `/plugin install prompts --marketplace jrmatherly/skills`. Shell: `claude plugin install prompts@jrmatherly-skills`, optionally with `--config repo=<url>`. Desktop: + → Plugins → Add marketplace.
  - **Configure.** Every option, with its title and default. Ways to set them:
    - `/plugin configure prompts@jrmatherly-skills`;
    - the `/config` rows `prompts.<field>`;
    - `claude plugin configure prompts@jrmatherly-skills --values-stdin <<< '{"repo":"…"}'`.

    Private repositories: HTTPS with a git credential helper (`gh auth git-credential`, set in a machine-local git config), or SSH, which runs with `BatchMode=yes` and so needs a key the agent offers without asking.
  - **Write prompts.** The file format, front matter (flow-list `aliases` only), `$ARGUMENTS`, naming, reserved names, the walk limits, and a three-file example repository.
  - **Use.** The `/p` forms, `;;name`, the pane. A table of Desktop vs terminal behaviour, from the spec's Measured table: typeahead is terminal only, and Desktop attaches late in a session.
  - **Manage.** The scratchpad (save, list, rm, the 64 KiB cap), moving a scratch prompt into the repository by hand, SnippetsLab folder setup.
  - **Maintain.**
    - Update: `claude plugin marketplace update jrmatherly-skills`, then `claude plugin update prompts@jrmatherly-skills`, then restart.
    - `/p sync` and `/p status`.
    - The clone lives in `~/.claude/plugins/data/<plugin>/library`; delete that folder to reset it.
  - **Trust.** Prompt text is sent as your own words. Read a shared prompts repository before using it.
  - **Alternatives.** Personal skills with `disable-model-invocation: true`, for prompts that should run commands first.
- [x] **Step 2: Add the rows** to `README.md` and `CLAUDE.md`.
- [x] **Step 3: Check the README against the code.** Run: `scripts/check-prompts && scripts/check-marketplace`. Then confirm every `/p` form in the README has a test: `grep -o '/p [a-z]*' plugins/prompts/README.md | sort -u`, each matched by a test name.
- [x] **Step 4: Commit.** Subject: `Document the prompts plugin`.

### Task 11: Live check and landing

- [x] **Step 1: Review.** Run the built-in `/simplify`, then `/code-review` on the branch diff, before opening the PR.
- [x] **Step 2: Live check on this Mac.** Load the plugin as in Task 1 Step 6, with a scratch prompts repository holding `review.md` (body `Review $ARGUMENTS`).

  In the Desktop Code tab:
  - `/p review auth.ts` fills the box;
  - `please ;;review` sends "please Review";
  - `/p` opens the pane, and Send works while a turn runs;
  - `/p status` shows the sync time;
  - type a draft, replace it with `/p save draft` and send: if the reply is "Nothing to save", the typed command can't see the draft (the command line replaced it), so drop the no-text form from `/p save` and leave draft saving to the pane;
  - `/p send review` sends while idle and while a turn runs;
  - in the pane, Fill and Enter land in the box, Esc closes it, and Fill and Send work on a SnippetsLab row (its body loads inside the press's 10 s budget);
  - after a force-push to the scratch repository, `/p sync` recovers;
  - with `snippetslab_folder` set to a real folder, one snippet fills.

  In a terminal `claude` session: the same, plus the `;;` typeahead row.

  Claims in `plugins/prompts/README.md` that still lack a measurement:
  - a local Desktop session loads a plugin installed from a shell;
  - `;;name` and `/p send` before the Desktop app attaches to the session;
  - `/p send` on a prompt whose body holds `;;other`: is the nested one expanded?
  - `;;` typeahead in the terminal;
  - `/p draft $ARGUMENTS` fills with each `$ARGUMENTS` kept.

  Record each result in Outcome. Where a result differs from `plugins/prompts/README.md`, fix the README in the same commit.
- [x] **Step 3: Push the branch and open the PR** on the owner's go-ahead. The PR's `## Why` opens with the goal. Merge only on "merge it".
- [x] **Step 4: Close out.** Move the spec and this plan to `completed/` once the dotfiles plan's last task is done too.

## Outcome

(Filled in as tasks land: task, commit, any difference from the plan.)

- Task 1 Step 6, 2026-12-19: a command's `$.prompt.submit` was sent and answered in both the terminal and Desktop, measured with a standalone `/pprobe` dev mod rather than the plugin's `/p`. `/p send` stays in Task 8.
- Task 8, 2026-12-19: save, rm, send, sync, status and list on `/p` (this commit; the subject adds `send`, which Task 1 Step 6 kept). The test kit's host check refuses a `$.prompt.submit` from a `command.run` hook, so `/p send`'s consent and `asUser` are asserted on an exported `sendArgs`, and the command test asserts the quick reply and the voided call's toast. `/p status` leaves out the repository URL, which can hold a token.
- Branch review before Task 9, 2026-12-19: library and SnippetsLab bodies are trimmed; `/p sync` rereads every source even with no `repo`, and says when another session holds the sync; a `/p` miss rebuilds the index once; `;;` skips text from other sessions, tasks and relays (a deny-list, as the Desktop origin is unmeasured), takes any case, needs a letter or digit first, and toasts unknown names once; `/p save` refuses a subcommand name; a dropped `/p send` toasts. Earlier departures not recorded above: `snippetBody` returns `{ body } | { error }`; git runs with `GCM_INTERACTIVE=never` and `--` before the repo; `fillReply` is exported; session start builds, syncs, then rebuilds. Within the library, sorted path still decides between `local_dir` and the repository, as the spec says.
- Task 9 review, 2026-12-19: a press is ignored while another runs (two Sends sent twice); the pane closes before it fills, in case a focused pane's keys refuse the fill; Esc closes it (`closeOnEscape`); Enter on an empty filter fills nothing; the filter needs every typed word and also searches the source; the buttons carry `label`s naming their prompt; a refused fill toasts `fillReply`'s wording; `/p send` and the pane share one `fire` helper. The pane is mounted in tests on all four surfaces. On a mobile app that doesn't draw `Input`, the list shows unfiltered (README, Task 10).
- Task 9, 2026-12-19: the picker pane (this commit). Fill and Send use the row's own body, so a shadowed row gives its text, not the winner's; a refused pane fill toasts. The kit hands the hook beneath a press's submit without its `consent` (it shows `origin.asUser`), so the consent is asserted on `sendArgs`, which now takes the wording; the Send test fails by timeout when the submit is awaited (checked by mutation). A placed `/p` returns no text. The pane does not redraw when the index changes while it is open.
- Task 10, 2026-12-19: the plugin README, the root README rows and the `CLAUDE.md` row (this commit). The README follows the code, not Step 1's text: the shell install is `claude plugin marketplace add` then `claude plugin install prompts@jrmatherly-skills`; the options are set through "the plugin's rows in `/config`" (the row labels are unchecked); `/p save` is documented with `text` only, as the no-text form waits on Task 11; the data folder is named `prompts-jrmatherly-skills`, from the sibling folders on this Mac. Not measured live and stated from the code or the docs: the terminal column of the Desktop and terminal table, the `;;` typeahead in a terminal, and a Desktop session loading a shell-installed plugin.
- Task 10 review, 2026-12-19: the README was corrected against the code (this commit). Moving a scratchpad prompt uses `/p <name> $ARGUMENTS`, as a plain fill removes every `$ARGUMENTS`; Trust says a later push changes what `;;name` and `/p send` send, and that a nested `;;name` expands on a fill-then-send but not inside a `;;name` expansion; the Desktop install leads with the shell route; `/p status` reports the depth and file caps only, and an oversized file is skipped silently. Two code fixes, each with a test: `.md` and `README.md` match in any case, and a blank `refresh_hours` counts as 6, not 0 (tested on the exported `refreshHours`, since the kit refuses a non-number option before the mod loads). The data folder name is documented, not inferred: the plugins reference gives `~/.claude/plugins/data/<id>/`, with each character of the plugin id other than a letter, digit, `_` or `-` replaced by `-`. `claude plugin uninstall --keep-data` and `gh auth setup-git` were checked against their `--help`. Task 11 Step 2 lists the claims still unmeasured.
- Task 11 Step 1 cleanup, 2026-12-19: one shared `message` helper; `isFull` and the branchy return dropped; `loadIndex`/`rebuildIndex` unexported; a `notFilled` helper replaces splitting `fillReply`'s text; the `;;` origin check is a typed allow-list (`OWN`), so a kind a later engine adds stays unexpanded; the data folder is looked up once; session start builds and syncs side by side (the generation counter already orders them). Left as they are: the `check-prompts`/`check-jstack` shared block (moving it touches the jstack fork's script), per-source index caching and parallel file reads (libraries are small; revisit if a rebuild is measured slow), and a single owner for the `sync` store key.
- Task 11 Step 2 live check, 2026-12-19, a test copy of the plugin (`repo` = a scratch `file://` repository, `snippetslab_folder` = Markdown). Desktop, in this session's mods folder: `/p review auth.ts` filled; `please ;;review` sent "please Review"; `/p status` showed library 2, snippetslab 1 and the sync time; `/p save mine` over a typed draft replied "Nothing to save", so `/p save` now requires its text; `/p tmp $ARGUMENTS` kept `$ARGUMENTS`; `/p send review` sent; the pane opened as a "Plugin prompts" tab, filter plus Enter filled and closed it, Fill on a SnippetsLab row filled the whole snippet, Send on a body holding `;;review` sent it unexpanded, and Esc did not close the tab (Desktop closes it with the tab's ×; README updated); `/p sync` after a force-push to unrelated history said "Synced." and `/p list` showed only the new prompt. Terminal (`claude --plugin-dir`): the `;;rec` typeahead row was drawn, `/p recovered` filled, the pane opened and Esc closed it, `/p send recovered` sent ("Prompt from the prompts plugin"). Not run: Send while a turn runs (the voided submit is the measured Task 1 path), `;;name` and `/p send` before the Desktop app attaches, and a Desktop session loading a shell-installed plugin (needs the merged plugin; the dotfiles plan covers the install).
- Task 11 Step 2 follow-up, 2026-12-19: with `/p save` requiring its text, there is no way to save the current draft as it stands; the pane has no save either, so Step 2's "leave draft saving to the pane" did not happen. A possible follow-up is a Save button in the pane, which can read the box. Not built.
- Final review, 2026-12-19 (this commit): another plugin's text no longer expands `;;name` (`plugin` left `OWN`); the repository's local copy is read only when the stored sync's repo and branch match the options, and `/p status` says so otherwise; a root that can't be listed shows in `/p status`; subcommands ignore case, and `/p status` also flags a reserved alias; a stored sync error is capped at 500 characters; the busy `/p sync` reply no longer promises the other session's result. README: SnippetsLab subfolders and the `GIT_SSH_COMMAND` override. Root README: `check-prompts` shares the mod declarations.
- Draft saving and `/p help`, 2026-12-19 (this commit): the Task 11 follow-up, built. Research first: a probe mod showed that a `prompt.edit` hook sees the draft before a typed command replaces it, in Desktop and the terminal (it printed `last draft: "hello draft"` after the line was cleared and a command run). The plugin keeps the last draft in a module variable, never stored or logged: an edit that types or pastes sets it to the box; an edit that types over a draft, or clears it in one stroke, keeps the text from before; a one-character deletion or a move changes nothing, so backspacing a draft away keeps it whole (the probe's first rule lost it). A slash command line is not a draft, a `/path` line is. `prompt.change` from `history`, `plugin` or `clear` leaves it; a plain composer submit forgets it. `/p save <name>` with no text saves it and gives its size; a save over a scratch name says `Replaced`. The pane gains a name field and a **Save draft** button that save the box when it holds a draft, else the remembered one. `/p help` prints `CHEATSHEET.md`, read through `CLAUDE_PLUGIN_ROOT`, with a README link when it can't be read. `help` is reserved; `scripts/check-prompts` fails when a reserved name has no `/p <name>` in the README or the cheat sheet; `plugin.json` has a `homepage`. Tests 75 to 87; each new branch was checked by mutation. The kit raises `$.prompt.edit` and `$.prompt.change` only through a cast, as `Engine`'s types lack them. Toasts keep the plugin's `prompts: ` prefix. Not measured live: the pane's **Save draft** reading the box in Desktop; a stashed draft (raised as `clear`, so the memory keeps it); a long paste that the terminal collapses; typing lag from the edit hook; and how `/p help` renders in Desktop.
- Draft-save review, 2026-12-19 (this commit): a kill that empties the box now keeps the remembered draft when the killed text is part of it, so a multi-line draft cleared with Ctrl+U line by line, Ctrl+W twice, or backspace in bursts keeps the whole draft (it kept only the last remnant); a recall that you then edit or clear still becomes the memory, as the README now says. Only a composer, unclassified or unstamped submit forgets the draft, so a scheduled, SDK or bridge turn keeps it. The pane's **Save draft** pop-up says whether it saved the prompt box or the last draft, and its size. `/p help` reads `${$.plugin.root}/CHEATSHEET.md`, since `hookEnv` also creates the data folder and can fail for an unrelated reason. The cheat sheet is cut from 61 to 46 lines, with `/p status` on one line; the "Either one" recipe in both docs clears the box first, as typing `/p` replaces the draft; the pane staying open after a save, and a long paste saving as its placeholder, are marked unmeasured. Tests 87 to 89. Accepted as they are: a dotted command name (`/a.b`) counts as a draft, and a Save pressed while a Fill or Send loads is dropped.
- Draft-save live check, 2026-12-19, Desktop: `/p help` printed CHEATSHEET.md through `$.plugin.root` and Desktop renders its Markdown; `/p save d1` over a selected draft replied "Saved d1 from your draft (13 characters)."; with the picker tab open, Save draft saved `d2` from the prompt box (13 characters), cleared the name and showed the new row; Fill on `d1` filled it. Desktop prefixes a plugin's toasts with its name, so the plugin's own `prompts:` prefix doubled ("prompts: prompts: Saved d2…"); toasts no longer carry it. Still unmeasured: the terminal path of this build, a stashed draft, a long collapsed paste, typing lag.
- PR review, 2026-12-19 (this commit): `/p` replies `/p failed: <cause>` when its hook throws, and the `;;` hook fails open by an explicit `.catch`; a failing scratchpad no longer empties the index, and `/p status` shows `scratch: <cause>`; a library file read that fails for a reason other than ENOENT shows as `cannot read <path>: <cause>`, and a root that can't be listed carries its cause; an empty library, scratch or SnippetsLab body fills, sends and expands nothing and says `<name> is empty` (SnippetsLab: `the snippet has no text`); a SnippetsLab reply that isn't JSON says `<tool> returned no JSON`. New tests also cover a stored sync whose next fetch fails, the rebuild generation guard (it fails with the guard removed, checked by mutation) and each allowed `;;` origin. The `world` helper takes `false` for `stored` so a test can answer the store itself, since the kit refuses a second `store.*` hook. Not changed: the race between `/p rm`'s read and its delete, which `ifVersion` already makes safe. Tests 89 to 99.
- Close-out, 2026-12-19: merged as jrmatherly/skills#19 (`c5ec6a4`). The dotfiles bootstrap plan finished the same day: on the owner's Mac, setup installed the plugin with the owner's repository and a second run reported it unchanged. The spec and this plan moved to `completed/`.
