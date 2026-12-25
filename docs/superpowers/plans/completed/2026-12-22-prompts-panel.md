# Prompts Panel and Clippings Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans (recommended here, see "How to run it") to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** See, use and edit saved prompts in a panel that opens from the band while Claude works, and keep one-off text clippings beside them.

**Architecture:** All in the `prompts` mod. A row in the band above the prompt box opens a pane with two tabs, Prompts and Clippings. Clippings replace the scratchpad: a clipping with a name is what a scratchpad prompt was. Saving a library prompt commits and pushes it to the person's own prompts repository.

**Tech Stack:** TypeScript hooks modules, Claude Code 2.1.353 (Desktop) and 2.1.355 (terminal), `claude plugin test`, git.

**Spec:** the "Findings" and "Decisions" sections below. There is no separate spec file. This plan extends the owner's decisions in `docs/superpowers/specs/completed/2026-12-19-prompt-library.md`; only the ones named under Decisions change.

## What the owner asked for (2026-12-22)

View the prompts more easily, edit them, and have a place for ad-hoc text clippings that he may or may not reuse. He pointed at Snippet Shelf, Scratchpad and Pin Memo as the kind of thing he wants. The plan `2026-12-21-mods-refresh.md` listed copying their features under "Declined". That was a misreading of his request.

## Findings

Measured on 2026-12-22. "Stream" means Desktop's own Claude Code build driven over stream-json, the way the app drives it. F1 to F19 were not seen in the Desktop window itself. F20 to F22 were, in Task 1's trial.

| # | Finding | Evidence |
| --- | --- | --- |
| F1 | **In Desktop, `/p` waits for the turn to end.** `immediate: true` works in the terminal only | Stream: a command sent at 7.4 s ran at 27.1 s, when the turn ended. Terminal: at once |
| F2 | **A button in the band works mid-turn** | Stream: `ui_press` was handled within 0.1 s while a tool ran |
| F3 | Desktop often draws no band until the person types or sends | anthropics/claude-code#106118, open. `/p` covers that moment, since nothing is running yet |
| F4 | **A press in the band can't give the pane the keyboard.** What is typed next goes to Claude | Terminal: `$.ui.focus` answered "that site does not hold the keyboard". The type declarations say the same |
| F5 | A pane's text box takes a long paste whole, unlike the prompt box | Terminal: a 61-line paste was stored in full |
| F6 | `Input` with `rows` holds several lines. The changelog (2.1.301) promises it for the terminal only | Passes in the test kit's desktop mode |
| F7 | The right-click menu gives a mod the selected text (Desktop only) | Passes in the test kit |
| F8 | Text typed but not submitted is lost when the pane closes | Terminal |
| F9 | A clipping kept in one session shows in another once the pane is opened again there | Terminal, two sessions |
| F10 | **Commit and push alone loses edits.** When another machine pushed first, the push is refused, and the next sync resets the edit away | Two shallow clones and a bare repository. Fetching first fixes it, and comparing blobs catches the same prompt changed twice |
| F11 | The plugin's copy of the owner's repository can push | `git push --dry-run` exited 0 |
| F12 | Commits can be signed by an agent that asks for approval, so a save can wait for a person | `git config` |
| F13 | Desktop scrolls a pane as one piece, and closes it when the person switches session | anthropics/claude-code#118707 and #104903, open |
| F14 | A person names a prompt far more often than they open the picker, and many prompts take `$ARGUMENTS` | Use since the plugin shipped |
| F15 | None of the shared shelf mods can edit, and each is tied to one project or session | Their source |
| F16 | **A box redrawn from a delayed save wipes what was typed since** | Terminal, twice: `BBB`, typed one second after `AAA`, vanished when the first timer redrew |
| F17 | **A press that awaits longer than 10 s is logged as a failed hook** (`ui.press did not answer within 10000ms`), although its work finishes. The test kit doesn't show it | Terminal, 14 s and 16 s processes |
| F18 | **Saving inside the plugin's own copy can report success with nothing pushed.** A sync that lands between the commit and the push resets the copy, and `push HEAD` then says `Everything up-to-date` | Real git. In a worktree of its own, pushing the commit's hash, the same sync does no harm |
| F19 | `Input` refuses a value with a control character other than tab and line breaks, and the whole pane goes blank | Test kit |
| F20 | **In Desktop, Enter in a box of several lines submits it.** Shift+Enter adds a line | The owner, in the trial |
| F21 | Desktop draws a button beside every `Input`, named by `submitLabel`. A **Save** of our own under the box makes two | The owner's screenshot |
| F22 | **A box drawn again with the same `value` keeps what was typed**, so it doesn't empty after a submit. A new `key` empties it | The owner's screenshots, before and after the change |
| F23 | **In the terminal, a pressed button that the next view doesn't draw takes the keyboard with it**, and typing then goes to the prompt. `$.ui.focus` from the press gives it back | Terminal, Task 7 |
| F24 | **The terminal keeps the keyboard by position.** A button that appears above a box moves the typing into another box | Terminal, Task 7: `bravo` landed in Description while Prompt was being typed |
| F25 | Ctrl+X then Tab visits each band button before the panel. `/p` gives the panel the keyboard at once | Terminal, Task 7 |

## Decisions

The owner asked for this plan to be built from the recommendations he was shown, so they stand as decisions once he approves it.

| # | Decision | Why |
| --- | --- | --- |
| D1 | A side panel, not the full window | The chat stays visible while text is taken from it |
| D2 | One band row: **Prompts**, **Clippings N**, then up to four most-used prompts | F1, F2, F14 |
| D3 | **Save** on a library prompt commits and pushes at once. It fetches first, and never overwrites a newer version without asking | F10. Extends the 2026-12-19 spec, whose design only reads the repository |
| D4 | Commits follow the person's own git settings, signing included | F12. The plugin never turns signing off |
| D5 | One clippings list for every project, each labelled with its project, kept until deleted | F15 |
| D6 | Clippings replace the scratchpad. `/p save <name>` makes a named clipping, and `/p <name>` and `;;name` still find it | One place for kept text instead of two |
| D7 | What is typed in the panel is saved as it is typed | F8 |
| D8 | SnippetsLab stays read-only | Decision 4 of the 2026-12-19 spec |
| D9 | Each save works in a git worktree of its own, never in the copy that syncs reset | F18 |
| D10 | Enter never publishes. In a library prompt's boxes it keeps the draft, and only the **Save** button commits and pushes | F20 |

**Left out:** folders, tags, expiry, search inside clippings, pinned notes above the prompt box, syncing clippings between machines, and an option to hide the band row.

## Global Constraints

- One branch, `prompts-panel`, which already holds this plan, and one pull request in `jrmatherly/skills`. Opening the pull request and merging it each need the owner's go-ahead.
- `plugins/prompts/` only, apart from `scripts/check-prompts`, the plugin's line in the root `README.md` and in `.claude-plugin/marketplace.json`, and this plan's own files. `plugins/jstack/` doesn't change: each plugin draws its own band row.
- Nothing names the owner, his repositories or his paths. The plugin is public.
- Minimum Claude Code stays `>=2.1.337`. No new dependency.
- One control character makes the engine refuse the whole tree. One-line text is drawn through `clean`, and bodies through a new `cleanLines`, which keeps tabs and line breaks. Both are exported from `library.ts`. Stored and saved text is never altered.
- A drawn `Input` value comes from memory, never from a delayed write (F16). No press awaits git (F17).
- No `flexWrap` on a row that mixes `Button` and `Text` (anthropics/claude-code#113417). No hex colours, no painted backgrounds.
- A comment only where the code can't show why. A README edit goes in the same commit as the behaviour it describes.
- Commit subjects are short, imperative, sentence case, with no prefix. No `version` in `plugin.json`.
- Check after every task: `scripts/check-prompts` exits 0.

## Review Focus

1. The person presses **Use** while the prompt box holds text: that text must not be lost. Test in Task 5.
2. A save fails halfway (no network, signing refused): the edit is still in the panel, and the plugin's copy is untouched. Test in Task 4.
3. A prompt has front matter keys the plugin doesn't know, or CRLF line ends: an edit to the body leaves them alone. Test in Task 3.
4. Two sessions edit the same clipping or prompt: neither silently replaces the other's text. Tests in Tasks 2 and 5.
5. Someone upgrades with scratchpad prompts saved: they appear as named clippings, and a crash halfway through loses none. Test in Task 2.

## Files

The signatures below are the plan's. Where the code differs, the code is current.

| File in `plugins/prompts/` | Holds |
| --- | --- |
| `hooks/core.ts` (new) | The prompt index and the actions on it, moved out of `register.tsx` |
| `hooks/clips.ts` (new, replaces `scratch.ts`) | Clippings in the store |
| `hooks/library.ts` | Reading prompt files, now also writing their text |
| `hooks/save.ts` (new) | Saving to the repository or the local folder |
| `hooks/uses.ts` (new) | Counting uses |
| `hooks/edits.ts` (new) | What is typed in the panel, kept, and the run of a save (split from `panel.tsx` while building) |
| `hooks/panel.tsx` (new) | The pane |
| `hooks/band.tsx` (new) | The band row and the right-click row |
| `hooks/register.tsx` | Wiring: commands, `;;name`, drafts |

---

### Task 1: Try it in the Desktop window (gate)

The trial was a throwaway mod with sample prompts. It never touched git and didn't replace `/p`. It is deleted.

- [x] **Step 1: Load it.** In a Desktop Code tab session, load the `plugin-authoring` skill, then copy the trial to the mods folder the skill names, as `prompts-trial/`. It loads when the turn ends.
- [x] **Step 2: The owner looks**, and the results go in a table here:

| Do | Pass | If it fails | Result (2026-12-22) |
| --- | --- | --- | --- |
| Look above the prompt box | One row: Prompts, Clippings 0, sample-1 | Stop: the band is the only way in mid-turn | Pass |
| Ask for something long. Press **Prompts** while Claude works | The panel opens before the turn ends | Stop: D2 falls | Pass, 4 s into a 30 s command |
| In the panel, scroll to sample-19 | Bearable without a fixed header | Task 5 adds a second row of tabs at the end of the list | All 19 fit in his window without scrolling. No second row of tabs |
| **Clippings**: click the box, paste 60 lines, keep | One clipping, all 60 lines there when opened | Stop: F5 is terminal-only | Pass. Every line he kept was in the store |
| Open it, change a line in the middle, **Save**, Back, Open | A tall box, and the change is there | Task 5 edits by `$.process.run(['open', <file>])` instead | Pass, once **Save** was a single button (F21) |
| Press Enter in the tall box, then Shift+Enter | Record what each does | The button label in Task 5 says which key saves | Enter saves, Shift+Enter adds a line (F20) |
| Type steadily in the tall box for ten seconds | Nothing typed disappears | Stop: find what redraws it | Pass |
| Select text in a reply, right-click | **Save to clippings** keeps it | Leave the right-click row out of Task 6 | Pass, the whole selection |

The copy he tried last had one **Save** and a new `key` after each **Keep** (F21, F22).

- [x] **Step 3: Stop for the owner's word.** Given 2026-12-22. Change this plan for anything he wants different. Then delete the mods folder copy and `~/.claude/plugins/store/prompts-trial_*.json`.

### Task 2: Clippings replace the scratchpad

**Files:** create `hooks/core.ts`, `hooks/clips.ts`, `tests/clips.test.ts`. Delete `hooks/scratch.ts`, `tests/scratch.test.ts`. Modify `scripts/check-prompts`, `hooks/register.tsx`, `hooks/library.ts` (`Source`), `tests/register.test.tsx`, `tests/expand.test.ts` (it names the source `'scratch'`), `README.md`, `CHEATSHEET.md`, and the word "scratchpad" in `plugin.json`, the root `README.md` and `.claude-plugin/marketplace.json`.

**Interfaces, produced:**

```ts
// clips.ts
export type Clip = { id: string; text: string; name?: string; project: string; createdAt: number; isPinned?: true; version: number }   // version: the store's, not stored
export function listClips($: Store): Promise<Clip[]>                       // pinned first, then newest first
export function addClip($: Store, clip: Omit<Clip, 'id' | 'version'>): Promise<Clip | { error: string }>
export function updateClip($: Store, id: string, version: number, patch: Partial<Pick<Clip, 'text' | 'isPinned'>>): Promise<Clip | { error: string } | { isStale: true }>
export function removeClip($: Store, id: string): Promise<boolean>
export function saveNamed($: Store, name: string, text: string, at: { project: string; createdAt: number }): Promise<(Clip & { isReplaced: boolean }) | { error: string }>
export function migrateScratch($: Store, now: number): Promise<void>
export const clipTitle: (text: string) => string                           // first non-blank line, cleaned, 60 characters
export const asEntry: (clip: Clip) => PromptEntry | undefined              // a named clipping; source 'clipping', ref = id
// core.ts: moved unchanged from register.tsx, now exported
Config, config, refreshHours, Index, index, rebuildIndex, dataDir, sync, bodyOf, resolve, pick, fire, sendArgs, isDraft, isCommand, pickNotice, fillReply, matching, FOLDED, RESERVED, PANE
```

One store key per clipping, `clip:<id>`. `id` is `<createdAt>-<random>`, or `named-<slug>` for a named one, so a name has one clipping whichever session saves it. An update passes the version it read as `ifVersion`: one that finds the clipping changed or deleted elsewhere answers `isStale` and writes nothing. The 64 KiB limit stays. `Source` changes `'scratch'` to `'clipping'`, and so do the `/p list` heading and the `/p status` line (`clippings: <n>`, counting unnamed ones too).

- [x] **Step 1: Move the code to `core.ts`** with no change in behaviour, and point the test imports at it. `scripts/check-prompts` reads the `RESERVED` list from `register.tsx` with `sed`: point it at `core.ts`, and keep the list on one line, now `export const`. `scripts/check-prompts` exits 0. Commit `Move the prompt index out of the prompts mod's register`.
- [x] **Step 2: Write the failing tests** in `tests/clips.test.ts`, on `fakeStore`:

```ts
test('keeps, lists, edits, pins and removes', async () => {
  const $ = { store: fakeStore() }
  const a = await addClip($, { text: 'a\nb', project: 'x', createdAt: 1 }) as Clip
  const b = await addClip($, { text: 'c', project: 'y', createdAt: 2 }) as Clip
  expect((await listClips($)).map(c => c.id)).toEqual([b.id, a.id])
  await updateClip($, a.id, a.version, { isPinned: true, text: 'a\nb\n' })
  expect((await listClips($)).map(c => c.text)).toEqual(['a\nb\n', 'c'])
  expect(await updateClip($, a.id, a.version, { text: 'late' })).toEqual({ isStale: true })
  expect(await removeClip($, a.id)).toBe(true)
  expect(await removeClip($, a.id)).toBe(false)
})
test('refuses blank text and over 64 KiB', ...)                                         // each answers { error }
test('scratchpad prompts become named clippings, once', async () => {
  const $ = { store: fakeStore({ 'scratch:draft': 'Look at $ARGUMENTS' }) }
  await migrateScratch($, 5)
  await migrateScratch($, 6)
  expect(await listClips($)).toEqual([expect.objectContaining({ name: 'draft', text: 'Look at $ARGUMENTS', project: '' })])
  expect(await $.store.keys()).toEqual(['clip:named-draft'])
})
test('a migration that stopped before its delete makes no second copy', ...)            // both keys, same text: one clipping after
test('a clipping edited since keeps its text, and the scratch text is kept beside it', ...)   // both keys, other text: two clippings, one unnamed
test('a value of another shape is skipped', ...)                                        // { 'clip:x': 7 } lists nothing
test('clipTitle drops control characters and blank lines', ...)                         // '\n\n a\u0007b' → 'a b'
```

- [x] **Step 3: Run** `scripts/check-mod plugins/prompts`. Expected: `clips.test.ts` fails to load.
- [x] **Step 4: Implement `clips.ts`.** Migration writes `clip:named-<name>` with `ifVersion: 0`, then deletes `scratch:<name>`. When a clipping of that name holds other text, the scratch text becomes an unnamed clipping instead. `session.start` runs it before both `rebuildIndex` and `sync`, and a failure is caught, so the library still loads.
- [x] **Step 5: Point `/p save` and `/p rm` at clippings.** `/p save <name>` calls `saveNamed`, with `project` = the last part of the session's folder. The replies keep their wording. `/p rm <name>` answers `No clipping named <name>.` when there is none. The existing `/p save`, `/p rm` and draft tests pass with only that wording and the source name changed.
- [x] **Step 6: README and cheat sheet:** "The scratchpad" becomes "Clippings", and says that they are plain text in a file only the person's account can read, so passwords and keys don't belong there.
- [x] **Step 7: Run** `scripts/check-prompts`. Expected: exit 0. Commit `Keep clippings in place of the scratchpad`.

### Task 3: Write a prompt file without disturbing it

**Files:** modify `hooks/library.ts`, `tests/library.test.ts`.

**Interfaces, produced:**

```ts
export type PromptFields = { name: string; description: string; body: string }
export function editPromptFile(path: string, raw: string, to: PromptFields): string
export function newPromptFile(to: PromptFields): { fileName: string; text: string }   // `${slug(name)}.md`
```

`editPromptFile` changes only the front matter lines whose value changed and the body when it changed. "Changed" compares with what `parseLibraryFile` reads, so `name: Code Review` stays as written while its field reads `code-review`. A changed `name` is written as a `name:` line; the file isn't renamed. A new value is one line, in double quotes when it starts or ends with a quote or a space.

- [x] **Step 1: Write the failing tests:**

```ts
const RAW = '---\ndescription: Land a PR with jstack: fix findings\naliases: [land]\nowner: me\n---\nBody\n'
const same = { name: 'pr-land', description: 'Land a PR with jstack: fix findings', body: 'Body' }
test('no change gives back the same bytes', () => { expect(editPromptFile('pr-land.md', RAW, same)).toBe(RAW) })
test('a body edit keeps every front matter line, known or not', () => {
  expect(editPromptFile('pr-land.md', RAW, { ...same, body: 'New' })).toBe(RAW.replace('Body', 'New'))
})
test('CRLF line ends and a missing front matter survive', ...)      // '---\r\n…' keeps \r\n throughout; 'Body\n' + a description gains a block
test('what is written reads back', ...)                             // parseLibraryFile(path, editPromptFile(…)) gives the fields, for: `"quoted"`, `a: b`, a body starting with `---`
test('a new prompt is named by its slug', () => { expect(newPromptFile({ name: 'My Prompt', description: '', body: 'x' })).toEqual({ fileName: 'my-prompt.md', text: 'x\n' }) })
```

A new prompt whose body starts with `---` gets an empty front matter block first, so that it reads back.

- [x] **Step 2: Run** `scripts/check-mod plugins/prompts`. Expected: the five new tests fail.
- [x] **Step 3: Implement both functions.**
- [x] **Step 4: Run** `scripts/check-prompts`. Expected: exit 0. Commit `Edit a prompt file in place`.

### Task 4: Save to the repository without losing an edit

**Files:** create `hooks/save.ts`, `tests/save.test.ts`. Modify `hooks/sync.ts` (export `GIT_ENV` and the credential masking), `tests/fakes.ts` and `tests/sync.test.ts` (the recorded `$.process.run` moves to `fakes.ts`), `README.md` ("Trust").

**Interfaces, produced:**

```ts
export type Base = string | number | null             // the version it was opened at: git blob, file version, or null for a new prompt
export type Opened = { raw: string; base: Base }
export type Change = { path: string; base: Base; text: string | null; subject: string }   // text null deletes; path is inside the repository, or absolute for local_dir
export type Saved = { isSaved: true; base: Base } | { isChanged: true; theirs: string | null; base: Base } | { error: string }
export type RepoOpts = { repo: string; branch: string; dataDir: string }
export function openFromRepo($, opts: RepoOpts, path: string): Promise<Opened | { error: string }>
export function openFromFolder($, path: string): Promise<Opened | { error: string }>
export function saveToRepo($, opts: RepoOpts, change: Change): Promise<Saved>
export function saveToFolder($, change: Change): Promise<Saved>
```

**Opening** gives the text and its version together, never the index's text with today's version, which would let a save overwrite a newer prompt. `openFromRepo` reads the blob with `git rev-parse --verify --quiet HEAD:<path>`, then that blob's text with `git cat-file blob <blob>`. `openFromFolder` takes `$.fs.stat`'s version, reads, and stats again until both versions match.

**`saveToRepo`** never touches the files of the plugin's copy (D9), so it needs no claim, and a failed save leaves nothing to undo:

1. In `<dataDir>/library`: `git init`, `git fetch --depth 1 -- <repo> <branch>`, then `git rev-parse FETCH_HEAD` for the tip. A failed fetch answers its error and stops.
2. Read the blob at `<tip>:<path>`. When it already holds `change.text`, answer `isSaved`: an earlier push landed although it was reported failed. When it isn't `change.base`, answer `isChanged` with their text.
3. `git worktree prune`, then `git worktree add --detach <dataDir>/save-<random> <tip>`. In it: `$.fs.write` or `$.fs.remove`, `git add -A -- <path>`, `git commit -m <subject> -- <path>` with a 120 s limit, because signing can wait for a person, and `git rev-parse HEAD`.
4. `git push -- <repo> <commit>:refs/heads/<branch>`. When it is refused, fetch again. If the tip moved, start once more from 2. If it didn't, answer the error: a retry would only ask for a second signature.
5. Always: `git worktree remove --force <dir>`. After a success, a forced sync brings the change into the copy.

**`saveToFolder`** writes with `$.fs.write` and `ifVersion` (0 for a new file, since `$.fs.stat` rejects a missing one) and deletes with `$.fs.remove` and `ifVersion`.

Subjects: `Update <name>`, `Add <name>`, `Delete <name>`. A path with a `..` part answers `{ error }`.

- [x] **Step 1: Write the failing tests:**

```ts
test('fetches, compares, commits only that path in its own worktree and pushes the commit by hash', ...)   // the exact argv list, in order
test('a prompt changed since it was opened is not written', ...)         // { isChanged: true, theirs, base }, and no worktree in argvs
test('text that is already there counts as saved', ...)                  // isSaved, and no commit
test('a refused push is retried once, on the tip that moved', ...)       // two commits, isSaved
test('a refused push with the tip unmoved answers the error', ...)       // one commit
test('a refused signature or a lost network answers the error and removes the worktree', ...)
test('credentials in the URL never reach the error', ...)
test('a new prompt whose file now exists is a change, not an overwrite', ...)     // base null, blob present
test('a path with .. is refused and runs no git', ...)
test('opening takes the text from the blob whose hash it returns', ...)
test('saveToFolder misses when the file changed, and creates and deletes', ...)
```

- [x] **Step 2: Run** `scripts/check-mod plugins/prompts`. Expected: `save.test.ts` fails to load.
- [x] **Step 3: Implement `save.ts`.**
- [x] **Step 4: README, "Trust":** a save commits and pushes to the repository. It also pulls everyone's latest prompts, so with a shared repository the advice to set `refresh_hours` to `0` and read changes first holds only until a save. List the git commands by name: `init`, `fetch`, `reset`, `rev-parse`, `cat-file`, `worktree`, `add`, `commit` and `push`.
- [x] **Step 5: Run** `scripts/check-prompts`. Expected: exit 0. Commit `Save a prompt to its repository`.

### Task 5: The panel

**Files:** create `hooks/panel.tsx`, `hooks/uses.ts`, `tests/panel.test.tsx`, `tests/uses.test.ts`. Modify `hooks/register.tsx` (the pane hook moves out), `hooks/core.ts`, `types/index.d.ts`, `tests/register.test.tsx`, `README.md`, `CHEATSHEET.md`, and the word "picker" in the root `README.md`.

**Interfaces, produced:**

```ts
// types/index.d.ts, PluginState.prompts
{ query: string; tab: 'prompts' | 'clippings'; open: { view: 'use' | 'edit' | 'new' | 'clip'; id: string } | null; saving: string | null }
// panel.tsx
export function registerPanel(on: On, cfg: Config): void
export function openPanel($: EngineInterface, to: { tab: 'prompts' | 'clippings'; open?: PluginState['prompts']['open'] }): Promise<boolean>   // isPlaced
// uses.ts, one store key per name: `use:<name>` → number
export function countUse($: Store, name: string): Promise<void>
export function mostUsed($: Store, entries: PromptEntry[], n: number): Promise<PromptEntry[]>   // most first, ties by name; names no longer in the library dropped
```

**What it draws** (exact labels):

- **Tabs:** `Prompts <n>`, `Clippings <n>`.
- **Prompts:** the filter, then one row per prompt, most used first and then by name: name, description, **Use**, **Open**. Last, **New prompt** and **Sync**.
- **Use:** fills the box. When the body has `$ARGUMENTS`, it opens the `use` view first: `Text to add` (3 rows), the prompt with the text in place, **Use**, **Send**, **Edit**, **Copy**.
- **Edit and New prompt** (**Open** on a row): `Name`, `Description`, `Prompt` (12 rows), **Save**, **Use**, **Send**, **Copy**, **Delete**. The boxes' own buttons read `Keep draft` (`submitLabel`), and Enter does the same: it writes the edit to the store at once and pushes nothing (D10). Use, Send and Copy take the text as edited. Delete asks `Delete <name>?` with **Delete** and **Keep**.
- **New prompt** saves to the repository when `repo` is set, else to `local_dir`. With neither, the button isn't drawn. A name that is empty, taken, in `RESERVED`, or `readme` (which the plugin never reads) is refused with the reason.
- **Read only:** a SnippetsLab prompt, and any text holding a control character other than tab and line breaks (F19), show **Use** and **Copy** alone. Both use the original text.
- **Unsaved edits** whose prompt is gone are listed first, marked `Not saved yet`.
- **Clippings:** a 4-row box, `Paste or type anything. No name needed.`, whose own button reads `Keep` and which gets a new `key` after each one (F22), then one row per clipping: title, `<project>, <age>`, **Insert**, **Copy**, **Open**. Open gives a 12-row box whose own button reads `Save` and answers with the toast `Saved`, with **Insert**, **Copy**, **Pin** or **Unpin**, **Make it a prompt**, **Delete**.
- **Changed elsewhere:** `This prompt changed on GitHub since you opened it. Your version is safe here and has not been sent.` with their text, **Keep mine**, **Use theirs**. Keep mine applies the edited fields to their file, so their other front matter stays. For a local folder: `changed on disk`.
- **While saving:** `Saving… Approve the signature if your key asks for it.`
- **In the terminal, while `e.props.isFocused` is false:** `To type here, run /p, or press Ctrl+X then Tab until this line goes away.` (F4, F25)

**How text is kept (D7).** One module map holds the text of every open box, by key. `onInput` updates it at once, every draw and every button reads it, and only the store write waits, 400 ms after the last keystroke, with one timer per key. The keys are `clip:<id>`, `edit:<source>:<path>`, `edit:new` and `edit:clip` (the box for a new clipping). A stored edit holds its fields, its `base` and the version it was opened at, and both kinds are written with `ifVersion`. On a miss the panel keeps what was typed and says `Another session changed this. Copy your text, then open it again.` Opening a prompt that has a stored edit shows it, marked `Not saved yet`, with **Discard**.

**How a save runs.** The press starts it and returns, as `fire` does, because signing often takes longer than the 10 s a press may (F17). `saving` says which one is running and stops a second. The result arrives through state. A finished save cancels the key's timer and deletes the stored edit only when the text is still what was saved. Otherwise it keeps the edit on the new `base`.

**The index** is rebuilt when the panel opens and after each save, since another session's sync changes the shared files without telling this one.

**Use never eats what is in the box.** The rule lives in `pick`, so that the panel, the band and Enter in the filter all follow it. Text in the box is kept as a clipping first, and a toast says `Kept what was in the box in Clippings.` Nothing is filled, and the toast says why, when the box holds a folded marker (`FOLDED`), an `[Image #<n>]` marker, or text that can't be kept. The pane closes on Use and Send, as today.

- [x] **Step 1: Write the failing tests** for `uses.ts`: counts add up, ties sort by name, a deleted prompt isn't returned.
- [x] **Step 2: Write the failing panel tests**, each on `desktop` and `terminal`:

```ts
test('Use fills a plain prompt and counts it', ...)
test('Use on a prompt with $ARGUMENTS asks for the text first', ...)       // no fill until the second Use; the fill holds '27' in place
test('Use keeps what was in the box as a clipping', ...)                   // box 'half a thought' → a clipping with that text, then the fill
test('Use with a folded paste, an image or over 64 KiB in the box fills nothing and says why', ...)
test('an edit survives closing the panel', ...)                            // input change, clock +400 ms, unmount, mount: the text and 'Not saved yet'
test('a redraw while typing loses nothing', ...)                           // change 'a', redraw, change 'ab', clock +400 ms: the box and the store hold 'ab'
test('text typed during a save is still there after it', ...)              // on the new base, 'Not saved yet'
test('an edit in another session is not overwritten, and mine stays in the box', ...)
test('Enter in a prompt box keeps the draft and runs no git', ...)
test('Save clears the edit; a failed save keeps it and shows why', ...)
test('a prompt changed elsewhere offers both, and Keep mine saves over the new version', ...)   // the second save's base is the first answer's base
test('Delete asks first', ...)
test('New prompt refuses an empty, taken or reserved name, and readme', ...)
test('an edit whose prompt is gone can still be opened', ...)
test('a kept clipping of 61 lines comes back whole, and the box empties', ...)
test('Make it a prompt opens New prompt with the text, and the clipping goes once it is saved', ...)
test('the panel says how to reach it while it has no keyboard, in the terminal only', ...)
test('a control character in a body, a clipping or a git error still draws, and that text opens read only', ...)
test('Save returns before git answers, and a second press does nothing', ...)
```

- [x] **Step 3: Run** `scripts/check-mod plugins/prompts`. Expected: the new tests fail.
- [x] **Step 4: Implement `uses.ts`, then `panel.tsx`.** The **Save draft** row goes: the Clippings box does its job. Its tests move to `/p save` where they cover the remembered draft, and are deleted where they cover the row. `/p <name>`, `/p send` and a sent `;;name` count a use too.
- [x] **Step 5: README and cheat sheet:** rewrite "The picker" as "The panel", add "Edit a prompt" and "When a prompt changed elsewhere", and say in the Desktop and terminal table that `/p` waits for the turn to end in Desktop (F1).
- [x] **Step 6: Run** `scripts/check-prompts`. Expected: exit 0. Commit `Show and edit prompts and clippings in one panel`.

### Task 6: The band row and right-click

**Files:** create `hooks/band.tsx`, `tests/band.test.tsx`. Modify `types/index.d.ts` (`band: { clips: number; top: { name: string; takesText: boolean }[] }`), `hooks/core.ts`, `hooks/register.tsx`, `README.md`, `CHEATSHEET.md`.

**Interfaces:** consumes `openPanel`, `mostUsed`, `addClip`, `pick`. Produces `registerBand(on: On, cfg: Config): void`.

The row is **Prompts**, **Clippings <n>**, then `mostUsed(…, 4)`. A prompt with `$ARGUMENTS` shows as `<name>…` and opens its `use` view; the others fill at once. The index holds no text for a SnippetsLab prompt, so its button has no `…`, and the press loads the text and then decides. Below 80 `bodyColumns` the row is the first two buttons only. It yields to a survey (`hasSurvey`). No hotkeys.

- [x] **Step 1: Write the failing tests:**

```ts
test('Prompts and Clippings open the panel on their tab', ...)
test('the four most used follow, and one with $ARGUMENTS opens its text box', ...)
test('a narrow band and a new install show two buttons', ...)
test('a survey keeps the band', ...)
test('right-click keeps the selection, else the code block, whole and with its project', ...)
test('right-click on neither adds no row', ...)
```

- [x] **Step 2: Run** `scripts/check-mod plugins/prompts`. Expected: they fail.
- [x] **Step 3: Implement `band.tsx`.** `rebuildIndex`, a kept or deleted clipping and a counted use refresh the `band` state, so a draw reads no store.
- [x] **Step 4: Run** `scripts/check-prompts`. Expected: exit 0. Commit `Open prompts and clippings from the band`.

### Task 7: Land it, and look at it live

- [x] **Step 1: Terminal**, `claude --plugin-dir plugins/prompts` in `tmux`, with `HINDSIGHT_DISABLE_HOOKS=1` and `repo` set to a scratch repository: use, edit, save, a save behind another clone, keep a 60-line clipping, close and reopen mid-edit, and open the panel from the band mid-turn.
- [x] **Step 2:** Run every step of `.github/workflows/check.yml` locally, then `/simplify` and `/code-review` on the branch.
- [x] **Step 3:** On the owner's go, open the pull request. (`docs/superpowers/plans/2026-12-22-prompts-panel/`, the trial, is deleted.)
- [x] **Step 4: On "merge it":** squash-merge, delete the branch, `claude plugin marketplace update jrmatherly-skills`, `claude plugin update prompts@jrmatherly-skills`. The owner restarts Claude Code.
- [x] **Step 5: Desktop, with the owner:** the band row in a new session and after the first message, a prompt used mid-turn, text typed by hand and then **Use** (it must appear in Clippings), one real edit saved to his repository (does the signing agent ask, and does the panel wait for it?), and a right-click clipping.
- [x] **Step 6: Close both plans.** Move this one to `completed/` with an Outcome section. Close `2026-12-21-mods-refresh.md` too: tick Step 4, and record under Outcome that `immediate: true` does nothing in Desktop (F1), that the `steps:` keys are gone from jstack's store (0 on 2026-12-22), and that its five-row Desktop check was replaced by this plan. Its leftover copies go: `~/.cache/jstack/` and `jstack/types/`.
- [x] **Step 7:** Tell the owner what this changes elsewhere: the table in his prompts repository's README goes stale when he adds or renames a prompt in the panel, and his own clone of it needs a pull after a save.

## How to run it

Inline, one session. Tasks 2 to 6 build on each other's types in one small plugin, and Task 1 can change what follows.

## Outcome

Closed on 2026-12-22. The panel merged as jrmatherly/skills#28 (`ed040eb`), and a fix to the band row as jrmatherly/skills#29 (`f1325f8`).

- **Task 6's 80-column rule is gone.** A normal Desktop window is narrower than 80 `bodyColumns`, so the most-used prompts never showed there. Since #29, each button shows when its name fits.
- **A real edit saved from the panel in Desktop.** It reached the owner's prompts repository as signed commits.
- **The wait for a signature was never seen.** 1Password signed without asking, so the panel's `Saving…` message for that case is covered by tests only.
- **Text kept on Use, and the right-click clipping:** the owner reported only that he deleted the test clippings afterwards. The store held none when it was checked.
- **The most-used buttons show at the owner's usual width.** He confirmed it in Desktop after #29.
- **Confirmed by the owner on 2026-12-25: a press on a most-used button (handoff) while Claude works fills the box in the Desktop window.** Finding F2 had measured a mid-turn press over stream-json only.
