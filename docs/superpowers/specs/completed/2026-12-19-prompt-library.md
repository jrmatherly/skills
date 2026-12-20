# A prompt library for Claude Code: the `prompts` plugin

Assessment and design, 2026-12-19, Claude Code 2.1.352 on macOS, Desktop Code tab and terminal. Two plans build it:

- [`docs/superpowers/plans/completed/2026-12-19-prompts-plugin.md`](../../plans/completed/2026-12-19-prompts-plugin.md) in this repo: the plugin.
- `docs/superpowers/plans/completed/2026-12-19-prompts-bootstrap.md` in `jrmatherly/dotfiles`: the optional install, on for the owner's Mac.

## Goal

Get saved prompts and scratch text into a Claude Code session in a few keystrokes, in the Desktop Code tab and the terminal alike. Anyone who installs the plugin points it at their own prompts, kept in a git repository (public or private) or a local folder, with SnippetsLab as an optional extra source.

## Owner's decisions (2026-12-19)

Asked and answered in the session that wrote this spec. The owner asked for the researched recommendations to stand as the decisions. Do not raise them again.

1. **A plugin with a hooks module ("mod"), `plugins/prompts/` in `jrmatherly/skills`**, installable by anyone from the public marketplace. Not part of jstack: jstack's mod draws the step band and nothing else, and a prompt library is a separate concern.
2. **Each person brings their own prompts.** Plugin options (`userConfig`) name a git repository and branch, a folder inside it, and/or a local folder. Nothing in the plugin names the owner.
3. **Sources behind one list:** the library (Markdown files), the scratchpad (text or the current draft saved with `/p save` or the pane, kept in the plugin's store), and SnippetsLab (one folder, read-only, off unless named).
4. **SnippetsLab is read-only.** `/p save` writes to the scratchpad only. SnippetsLab's MCP server can create snippets but cannot edit or delete them, so a scratchpad there could never be tidied.
5. **Fill, then send yourself.** `/p <name>` puts the prompt in the box. Sending without a look is `/p send <name>`, gated on the probe in plan Task 1.
6. **Desktop and terminal both.** Every core path works on both. `;;name` typeahead is a terminal extra.
7. **Optional in dotfiles bootstrap, on for the owner's Mac** (dotfiles plan). Off by default for anyone else using or forking dotfiles.
8. **Documentation is part of the work:** installation, configuration, management, maintenance and usage in the plugin's README, plus a short dotfiles page for the bootstrap side.

## Measured (2026-12-19, this Mac, a throwaway dev mod `ptest` in one Desktop session)

| Mod capability | Result |
| --- | --- |
| `$.prompt.fill` puts text in the Desktop prompt box | **Yes** once the app has attached: `isFilled: true`, the owner saw the text in the box. Before the app attached: `isFilled: false, refusal: 'no_composer'` from both a command and a tool |
| `$.prompt.read` returns the draft | Yes, the filled text came back |
| `$.session.surfaces()` | `[]` early in the session, `["desktop"]` later. The trigger for the attach was not found |
| `$.ui.copy`, `$.ui.open` (pane) | `isCopied: true`, `isPlaced: true` once attached. `no-surface` before. The owner saw the pane as a "Plugin ptest" tab with its text and a working Button |
| `prompt.submit` rewrite of `;;pt` in a plain prompt | **Yes in Desktop**: "hello ;;pt" arrived as "hello PTEST submit expansion" |
| `prompt.autocomplete` row for `;;` | **Not drawn in Desktop** (owner's screenshot). **Drawn in the terminal** (`;;rec` showed `;;recovered  library`, plan Task 11) |
| `$.mcp.connect('snippetslab')` | `isConnected: true` |
| `$.process.run(['git','ls-remote',…])` | exit 0 |
| `SSH_AUTH_SOCK` in the mod's processes | set (Desktop) |
| `CLAUDE_PLUGIN_DATA` (via `$.process.hookEnv()`) | `~/.claude/plugins/data/<plugin>/` |
| `$.prompt.submit({ asUser: true })` from a pane Button | The press hook **timed out at 10 s** (`ui.press … did not answer within 10000ms`) while a turn was running: submit waits for idle unless `wait: false`. A press must not await it. The submit itself still went through: "PTEST pane button submit" arrived as the owner's prompt once the session was idle |
| `$.prompt.submit` from a command | **Yes** (plan Task 1 Step 6, measured with a `/pprobe` dev mod that fires the submit without awaiting it). Terminal with `--plugin-dir`: sent and answered, labelled "Prompt from the pprobe plugin". Desktop: sent as the owner's prompt and answered. The test kit rejects it in every form, so only a live session settles it |

From the 2.1.352 mod types and docs (read, not run):

- A `prompt.submit` rewrite is not applied to a slash command (`e.command` set). So `;;name` works inside plain prompts only, and `/p` is a real registered command.
- `userConfig` fields: `string | number | boolean | directory | file`, `default`, `required`, `sensitive`. The module reads them as `register(on, options)`. Each non-sensitive field is a `/config` row `prompts.<field>`. `claude plugin configure <p> --values-stdin` sets them from a shell, and `pluginConfigs` in `~/.claude/settings.json` holds the non-sensitive values.
- `$.process.run`: no shell, 30 s default timeout, 4 MiB output cap, git runs with repository hooks off.
- `$.store`: JSON across sessions, 4 MiB for the whole store.
- A hook's own time budget is 10 s. Time inside `$` calls and `next` does not count.

## What was ruled out, and why

| Route | Why not (alone) |
| --- | --- |
| Personal skills (`~/.claude/skills/<name>`, `disable-model-invocation: true`) | The documented saved-prompt form, and it works in Desktop's `/` menu. But it is one folder per prompt in `~/.claude`, sends instead of filling, and can't reach a remote repository or SnippetsLab. The plugin's README points to it for prompts that should run shell commands first |
| An MCP server exposing prompts (`/mcp__server__prompt`) | New server code, and Desktop's handling of MCP prompts and `@` resources is undocumented. SnippetsLab's own server offers tools only: `prompts/list` and `resources/list` return "Method not found" (probed) |
| A `UserPromptSubmit` settings hook | Can add context or block, never rewrite the prompt (hooks docs) |
| SnippetsLab Assistant hotkey, Raycast snippets | Work today with no code, outside Claude Code. The README mentions them; they don't meet the "own git repository" goal |
| Adding to jstack's mod | Different concern; see decision 1 |

## Design

**Data.** One entry type for every source:

```ts
type Source = 'scratch' | 'library' | 'snippetslab'
type PromptEntry = {
  name: string          // lower-case slug, the key typed after /p or ;;
  aliases: string[]
  description: string
  source: Source
  body?: string         // library and scratch carry it; snippetslab loads it on use
  ref?: string          // library: file path; snippetslab: snippet UUID
}
```

A name in several sources resolves scratch, then library, then SnippetsLab. Within one source the first by sorted path or title wins, and an exact name beats an alias. `/p list` and the pane mark the shadowed ones.

**Library files.** `<name>.md` anywhere under the configured folder, optional YAML front matter (`name`, `description`, `aliases`). The body is the prompt. `$ARGUMENTS` in the body becomes the text typed after the name. With no `$ARGUMENTS`, that text is appended after a blank line. No shell execution, no includes.

**Options (`userConfig`).** `repo` (git URL, https or ssh), `branch` (default `main`), `folder` (path inside the repo, default the root), `local_dir` (a local folder, read in place, beside or instead of `repo`), `snippetslab_folder` (a SnippetsLab folder name, empty = off), `refresh_hours` (default 6).

**Commands and triggers.**

- `/p`: opens the picker pane: an `Input` that filters as you type, and per prompt its name, source and description with **Fill** and **Send** buttons. Where the pane is not placed (the app not attached yet, or no surface), the command prints the list instead.
- `/p <name> [text]`: fills the box with the expanded prompt. When the fill is refused, the command prints the expansion and says `;;<name>` in a plain prompt sends the same text.
- `/p send <name> [text]`: submits as the person's own prompt (Task 1 gate).
- `/p save <name> [text]`: saves `text` to the scratchpad. With no `text` it saves the person's last draft. Typing the command replaces the draft, so the box is empty by then (measured, plan Task 11); a `prompt.edit` hook remembers the draft as it is typed (measured, plan Outcome). The pane's **Save draft** row saves the box, or that draft.
- `/p help`: prints the plugin's `CHEATSHEET.md`.
- `/p list`: every entry, shadowed ones marked.
- `/p rm <name>`: removes a scratchpad entry.
- `/p sync`: pulls the repository now.
- `/p status`: sources, counts, last sync, last error.
- `;;<name>` in a plain prompt: replaced on send with the expanded prompt. An unknown name is left as typed, and a toast says so.
- `;;` typeahead: terminal only.

**Repository sync.** `git init` `${CLAUDE_PLUGIN_DATA}/library` on first use, then `git fetch --depth 1 <repo> <branch>` and `git reset --hard FETCH_HEAD` when the last success is older than `refresh_hours` or `repo`/`branch` changed. Fetching by URL survives an upstream force-push and a change of repository, where `pull --ff-only` wedges (measured in review). Sync runs in the background, so session start never waits on the network. Failures are kept for `/p status` and shown once as a toast, and the last good clone stays in use. Git runs with `GIT_TERMINAL_PROMPT=0` and `ssh -o BatchMode=yes`, so it never waits on a prompt. Private repositories use the credentials the `claude` process inherits: a git HTTPS credential helper (recommended; `gh auth git-credential`) or the SSH agent (measured: set under Desktop). An agent that asks for approval per use, such as 1Password's, would ask on every background pull.

## Risks

- **Desktop attaches late.** Early in a session, fill, copy and panes are refused. `/p` handles a refused fill as above. `;;name` does not depend on the attach.
- **A long prompt (several KB) sent by `;;name`.** The rewrite has no size limit of its own. Long text in a prompt is normal use.
- **Prompt text is trusted as the person's own words.** It comes from their own repository. The README says so, and a shared or third-party prompts repository should be read before it's used.
