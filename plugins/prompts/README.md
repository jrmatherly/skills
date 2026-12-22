# prompts

A prompt library for Claude Code. It puts your saved prompts in the prompt box or sends them, in the Desktop Code tab and in the terminal.

- `/p <name>` fills the prompt box with a saved prompt.
- `;;name` inside a prompt is replaced with the saved prompt when you send.
- `/p` opens a picker.
- `/p save` keeps text as a clipping.

The prompts are yours. They come from a git repository or a local folder of Markdown files, from your named clippings, and from one SnippetsLab folder if you name one.

## Install

The plugin needs Claude Code 2.1.337 or later and was tested on 2.1.354. `/p` runs at once, even while Claude is working. A repository needs `git` on your `PATH`.

From a shell:

```shell
claude plugin marketplace add jrmatherly/skills
claude plugin install prompts@jrmatherly-skills
```

To add the marketplace and set an option in the same command:

```shell
claude plugin install prompts --marketplace jrmatherly/skills --config repo=<url>
```

In a terminal session, `/plugin install prompts --marketplace jrmatherly/skills` adds the marketplace and installs the plugin.

For the Desktop app, install from a shell as above. A local session in the Code tab loads the plugin. You can also install inside the app once the marketplace is added: click **+** next to the prompt box, open the plugin browser (**Add plugins**, or **Plugins** and then **Browse plugins**), select `prompts`, and choose a scope.

Start a new session after the install.

`claude plugin uninstall prompts@jrmatherly-skills` also deletes the plugin's data folder, which holds the copy of your repository. Add `--keep-data` to keep it.

## Configure

Every option is optional. With none set, the plugin has only your clippings. With none of `repo`, `local_dir` and `snippetslab_folder` set, `/p sync` and `/p status` say how to add your prompts.

| Option | Title | Default | Meaning |
| --- | --- | --- | --- |
| `repo` | Repository | empty | Git URL (https or ssh) of your prompt repository |
| `branch` | Branch | `main` | Branch of the repository to read |
| `folder` | Folder | empty | Folder inside the repository that holds the prompts. Empty means the root |
| `local_dir` | Local folder | empty | A local folder of prompts, read in place. Use it beside `repo` or instead of `repo` |
| `snippetslab_folder` | SnippetsLab folder | empty | Name of the SnippetsLab folder whose snippets are prompts. Empty turns SnippetsLab off |
| `refresh_hours` | Refresh hours | `6` | Hours between repository pulls. `0` pulls only on `/p sync`, when `repo` or `branch` changes, or until the first pull succeeds. A blank or negative value counts as `6` |

Set the options in one of these ways, then start a new session:

- `/plugin configure prompts@jrmatherly-skills` in a session.
- The plugin's rows in `/config`.
- From a shell, with a JSON object of strings on stdin:

  ```shell
  claude plugin configure prompts@jrmatherly-skills --values-stdin <<< '{"repo":"https://github.com/you/prompts.git","branch":"main"}'
  ```

### Private repositories

Git runs in the background with every prompt turned off (`GIT_TERMINAL_PROMPT=0`, `GCM_INTERACTIVE=never`, and `ssh -o BatchMode=yes`). A pull that needs you to type something fails, and `/p status` shows the error. Git uses the credentials that the `claude` process inherits:

- **HTTPS with a credential helper.** This is the recommended way. For GitHub, run `gh auth setup-git`, which sets `gh` as git's credential helper.
- **SSH.** The key must be one that your SSH agent offers without a question. An agent that asks for approval on each use may ask on every background pull. The plugin sets `GIT_SSH_COMMAND='ssh -o BatchMode=yes'`, which overrides a `core.sshCommand` in your git config, so pick the key in `~/.ssh/config` instead.

Do not put a token in the URL. [Trust](#trust) says where such a token ends up.

## Write prompts

A prompt is a Markdown file. The file body is the prompt text, with the blank lines around it trimmed.

```markdown
---
name: review
description: Review the diff
aliases: [cr, rev]
---
Review $ARGUMENTS for bugs. Give the file and line of each finding.
```

**Front matter is optional.** It is the block between a first line of `---` and the next line of `---`. The plugin reads three keys, each on one line:

- `name`: the prompt's name. Without it, the name is the file name without `.md`.
- `description`: shown in `/p list`, the picker, and the typeahead.
- `aliases`: other names for the prompt, as a flow list (`[a, b]`). A block list (one `- a` line per alias) is not read.

Values can be quoted. The plugin does not use a YAML parser, so other YAML forms are not read.

**Names are ASCII slugs.** A name is lower-cased. Each run of characters other than `a`-`z` and `0`-`9` becomes one hyphen, and hyphens at the ends are dropped. `Code Review.md` is the prompt `code-review`. A file whose name has none of those characters is skipped. Type a name in any case.

**`$ARGUMENTS`** is replaced with the text that you type after the name in `/p <name> [text]`. The plugin replaces every `$ARGUMENTS` in the body. When the body has no `$ARGUMENTS`, the text is added after a blank line. `;;name` and the picker give no text, so `$ARGUMENTS` becomes empty there.

**Prompts that start with a slash command.** A body can start with a command, such as `/jstack:land $ARGUMENTS`. Fill it with `/p <name>`, which puts the command at the start of the box. `/p send` and **Send** fill such a prompt too, and say so: a command a plugin sends, or runs with `$.command.run`, from inside `/p` enters nothing (measured in Desktop), so the prompt box is the only place it runs from. `;;name` puts the text where you typed it, inside a prompt you send.

**Reserved names.** `send`, `save`, `rm`, `sync`, `status`, `list`, and `help` are `/p` subcommands. A prompt with one of those names cannot be reached with `/p <name>`. `;;name` and the picker still reach it, and `/p status` lists it.

**What the plugin reads.** It reads every `.md` file under `local_dir` and under `folder` in the repository, with the extension in any case. It skips these:

- files named `README.md`, in any case
- folders whose names start with a dot
- symbolic links
- files larger than 256 KiB
- folders more than 6 levels below the starting folder

The plugin stops after 2,000 files across both places, reading `local_dir` first. `/p status` says when it stopped, or when it skipped a folder for depth. A file over the size limit is skipped with no message.

An example repository:

```text
prompts/
├── README.md               skipped
├── review.md               the prompt review
└── writing/
    ├── tighten.md          the prompt tighten
    └── Commit Message.md   the prompt commit-message
```

### When two prompts share a name

The plugin picks one prompt per name and marks the others `(shadowed)` in `/p list` and the picker:

1. A named clipping wins over a library prompt. A library prompt wins over a SnippetsLab prompt.
2. In the library, which is `local_dir` and the repository together, the file whose full path sorts first wins.
3. In SnippetsLab, the title that sorts first wins.

A prompt's own name wins over another prompt's alias.

## Use

`/p help` prints a short cheat sheet of the commands, the picker and saving a draft; this README has the rest.

### `/p` commands

| Command | What it does |
| --- | --- |
| `/p` | Opens the picker |
| `/p <name> [text]` | Replaces the contents of the prompt box with the expanded prompt. You read it, edit it, and send it yourself |
| `/p send <name> [text]` | Sends the expanded prompt as your own prompt, without showing it first. If a turn is running, the prompt is sent when the session is idle. A prompt that starts with a slash command is filled into the box instead, for you to press Enter |
| `/p save <name> [text]` | Saves `text` as the clipping `<name>`. With no `text`, saves your draft (see [Save a draft](#save-a-draft)) |
| `/p rm <name>` | Removes the clipping `<name>` |
| `/p list` | Prints every prompt with its source and description, shadowed ones marked |
| `/p sync` | Pulls the repository now and reads every source again |
| `/p status` | Prints the count of clippings and of prompts per source, the time of the last repository pull, and any errors |
| `/p help` | Prints the cheat sheet |

The replies to `/p` are shown to you and are not added to the conversation that Claude sees.

When `/p <name>` does not find the name, it reads every source again once before it answers `No prompt named <name>.` So a file that you added to `local_dir` a moment ago is found without a `/p sync`.

When the app refuses the fill, `/p <name>` and `/p send` say why and print the expanded prompt for you to copy into the box. They don't suggest `;;<name>`: it drops the text you typed after the name, and a slash command it puts inside a prompt is sent as text and never runs. A refused **Fill** or **Send** in the pane suggests `;;<name>`, or `/p <name>` for a prompt that starts with a slash command. When the app doesn't answer a fill, `/p <name>` says so and prints nothing else.

### `;;name` in a prompt

Type `;;` and a prompt name anywhere in a plain prompt. When you send, the plugin replaces `;;name` with the prompt's text.

```text
please ;;review
```

- `;;` must be at the start of the prompt or after a space or a line break. A name starts with a letter or a digit, and any case works.
- An unknown name stays as typed, and one pop-up message lists every unknown name in the prompt. `;;name` does not read the sources again, so run `/p sync` after you add a file.
- A slash command line is left alone. `;;name` in the arguments of `/foo` is not expanded.
- Text inside a fenced code block is still expanded.
- Text that reaches the session from another session, a background task, or a relay is not expanded. Scheduled tasks and `/loop`, `claude -p` and Remote Control turns expand `;;name` like your own.

### The picker

`/p` with nothing after it opens a pane with a filter field, one row per prompt, and a **Save draft** row at the bottom. Each prompt row has the prompt's name, source, and description, and two buttons.

- Type to filter. A row stays when every word that you typed appears in its name, aliases, description, or source. Case does not matter.
- **Fill** puts that row's prompt in the prompt box. **Send** sends it as your own prompt, or fills it when it starts with a slash command. Both close the pane.
- **Save draft**, at the bottom, saves the text in the prompt box under the name in the field next to it. When the box is empty, it saves your last draft. Enter in the name field does the same. The pop-up says which one it saved and how many characters. The pane stays open, shows the new row and clears the name.
- Enter fills the first row that matches. With an empty filter, Enter does nothing.
- In the terminal, Esc closes the pane. In Desktop the pane is a tab: close it with the tab's ×.
- A shadowed row fills or sends its own text, not the text of the prompt that shadows it.

The pane does not update on its own after `/p save` or `/p sync`. Run `/p` again.

### Save a draft

Typing `/p save <name>` in the prompt box replaces the draft that was there, so the command can't read the box. Instead, the plugin remembers the last draft that you typed or pasted in this session, and `/p save <name>` with no text saves that draft. The reply gives its size: `Saved <name> from your draft (<n> characters).`

- **Desktop.** Select all the text in the prompt box, then type `/p save <name>` over it and send.
- **Terminal.** The terminal's prompt box has no selection. Press Ctrl+U until the box is empty, then type `/p save <name>` and send.
- **Either one.** Clear the box as above, run `/p`, type a name next to **Save draft**, and press it. In Desktop, when the picker tab is already open, it saves the box as it stands.

**Folded text.** The box shows a long paste as `[Pasted text #1 +60 lines]`, and the middle of a very long text as `[...Truncated text #2 +530 lines...]`. The prompt box gives the plugin only the marker, so it doesn't save such a draft. Type `/p save <name>` and a space, paste the whole text there, and press Enter. A prompt that quotes such a marker as its own text is refused too: put that one in a file in your library. An image can't be saved: its `[Image #1]` marker is saved as plain text.

What counts as a draft:

- Text that you send is no longer a draft. After a send, `/p save <name>` answers `No draft to save.` until you type another.
- A slash command line is not a draft. A line that starts with a path, such as `/etc/hosts is broken`, is.
- A prompt recalled with the up arrow, a fill from a plugin, and a cleared box leave the remembered draft as it was, unless you then edit it or clear it with Ctrl+U or Ctrl+W.
- Clearing a draft with backspace, Ctrl+W or Ctrl+U, a line at a time, keeps the whole draft.

The draft is kept in memory only. It is never written to disk, and it is gone when the session ends.

### Desktop and terminal

| Behaviour | Desktop Code tab | Terminal |
| --- | --- | --- |
| `/p <name>` and **Fill** | After the app attaches to the session. Before that, `/p <name>` prints the prompt | Yes |
| The picker | After the app attaches. Before that, `/p` prints the list | Yes |
| `;;name` on send | Yes, from the start of the session | Yes |
| `/p send` and **Send** | Yes | Yes |
| `;;` typeahead | Not drawn | Yes. It matches the start of a name, not aliases |

The Desktop app attaches to a session some time after the session starts. Until then it refuses fills and panes, and the plugin prints text instead.

On a mobile app that does not draw the filter field, the picker lists every prompt, unfiltered.

## Manage

### Clippings

A clipping is text you keep on this machine, in the plugin's own store. Every project and every later session sees the same clippings, and each stays until you delete it. One with a name is also a prompt.

They are plain text in a file that only your account can read. Don't keep passwords or keys there.

- `/p save draft Look at $ARGUMENTS` saves the text as `draft`. A second save to the same name replaces the first, and the reply says `Replaced draft.`
- `/p draft` fills it, and `;;draft` expands it, like any other prompt.
- `/p rm draft` removes it. `/p rm` removes clippings only.
- `/p save draft` with no text saves your current draft (see [Save a draft](#save-a-draft)).
- A clipping over 64 KiB is refused, and so is a name that is a `/p` subcommand.

A named clipping shadows a library prompt of the same name. To move one into your repository, fill it with `/p <name> $ARGUMENTS`, which keeps each `$ARGUMENTS` in place. Copy the text into a new `<name>.md` file in the repository. If the prompt had no `$ARGUMENTS`, delete the `$ARGUMENTS` line that the fill added at the end. Push, run `/p rm <name>`, and then run `/p sync`.

Prompts that an earlier version kept in its scratchpad become named clippings the next time a session starts.

### SnippetsLab

SnippetsLab is a read-only source. The plugin reads it through SnippetsLab's MCP server, which must be connected in Claude Code under the name `snippetslab`.

1. In SnippetsLab, put your prompts in one folder. The plugin also reads that folder's subfolders.
2. Set `snippetslab_folder` to that folder's name.
3. Start a new session, and run `/p status`. It prints `snippetslab: <count>`, and below it `snippetslab: not connected (<reason>)` when the server can't be reached.

Each snippet's title, as a slug, is the prompt's name. The prompt's text is the snippet's fragments, joined with blank lines. The plugin loads that text when you use the prompt, not before. `/p save` never writes to SnippetsLab.

## Maintain

**Update the plugin.** The plugin has no version, so it follows the marketplace repository's commits. Run both commands, then restart Claude Code:

```shell
claude plugin marketplace update jrmatherly-skills
claude plugin update prompts@jrmatherly-skills
```

**Pull your prompts.** A session pulls the repository in the background at its start, when the last pull is older than `refresh_hours` or when `repo` or `branch` changed. The session does not wait for the pull. `/p sync` pulls at once. If another session is in the middle of a pull, `/p sync` says so and you try again in a minute. With no `repo` set, `/p sync` still reads `local_dir`, your clippings, and SnippetsLab again.

**Check the state.** `/p status` prints the counts, the last pull time, the last git error, and any limit that the file walk reached. A failed pull also shows once as a pop-up message. The last good copy of the repository stays in use. A wrong `folder` or `local_dir` shows as `library: cannot read <path>: <cause>`.

**Reset the copy of the repository.** The plugin keeps it in the `library` folder of its data folder, `~/.claude/plugins/data/prompts-jrmatherly-skills/library` for an install from this marketplace. Delete the `library` folder (the repository copy only), then run `/p sync`. A force-push to your repository needs no reset: each pull fetches the branch by URL and resets to it.

## Trust

- **A saved prompt is sent as your own words.** `/p send`, **Send**, and `;;name` put the prompt's text in your turn, with the same authority as text that you type. Read a shared or third-party prompts repository before you point the plugin at it. The plugin pulls new commits in the background, so a later push by anyone who can write to the repository changes what `;;name` and `/p send` send. For a repository that others can write to, set `refresh_hours` to `0` and read the changes before you run `/p sync`, or use `/p <name>`, which shows the text before you send it.
- **The plugin never runs a prompt's text.** It runs no shell, and a prompt has no syntax to read a file. A `;;name` inside a saved prompt is expanded when you fill the prompt and then send it yourself. It is left as typed when the prompt came in through `;;name`, `/p send` or the pane's **Send**: text the plugin sends doesn't pass back through its own `;;` expansion (measured with the pane's Send).
- **Saving a prompt commits and pushes to your repository**, with your own git settings, commit signing included. The plugin fetches first, and does not replace a version newer than the one you opened. A save also pulls everyone's latest prompts. With a repository that others can write to, `refresh_hours` set to `0` therefore holds changes back only until your next save.
- **The only program it starts is `git`**: `init`, `fetch` and `reset` for its copy of your repository, and `rev-parse`, `cat-file`, `worktree`, `add`, `commit` and `push` to open and save a prompt. Each save works in a temporary worktree in the plugin's data folder. The plugin reads files under `local_dir` and under that copy, writes a prompt under `local_dir` when you save one, and calls SnippetsLab's `search_snippets` and `get_snippet` tools when `snippetslab_folder` is set.
- **A token in the repository URL is stored in two places.** The URL is in your Claude Code settings with the other options. After a pull succeeds, the plugin also keeps the URL as given in its own store, to notice when `repo` changes. The plugin hides the credentials in git errors and leaves the URL out of `/p status`, but both stored copies hold the token. Use a credential helper or SSH instead.

## Alternatives

- **Personal skills.** A skill in `~/.claude/skills/<name>/` with `disable-model-invocation: true` is Claude Code's own saved-prompt form. Use one for a prompt that should run shell commands first, which this plugin never does. A skill sends at once and cannot fill the prompt box.
- **A text expander.** SnippetsLab's Assistant hotkey or a tool such as Raycast pastes a snippet into any app, with no plugin.
