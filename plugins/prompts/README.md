# prompts

A prompt library for Claude Code. It puts your saved prompts in the prompt box or sends them, in the Desktop Code tab and in the terminal.

- `/p <name>` fills the prompt box with a saved prompt.
- `;;name` inside a prompt is replaced with the saved prompt when you send.
- `/p`, or a button above the prompt box, opens a panel where you use and edit your prompts and keep clippings.
- `/p save` keeps text as a clipping.

The prompts are yours. They come from a git repository or a local folder of Markdown files, from your named clippings, and from one SnippetsLab folder if you name one.

## Install

The plugin needs Claude Code 2.1.337 or later and was tested on 2.1.355. In the terminal, `/p` runs at once, even while Claude is working. In Desktop it waits for the turn to end. A repository needs `git` on your `PATH`.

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
| `branch` | Branch | `main` | Branch of the repository to read, and to push saved prompts to |
| `folder` | Folder | empty | Folder inside the repository that holds the prompts. Empty means the root |
| `local_dir` | Local folder | empty | A local folder of prompts, read and edited in place. Use it beside `repo` or instead of `repo` |
| `snippetslab_folder` | SnippetsLab folder | empty | Name of the SnippetsLab folder whose snippets are prompts. Empty turns SnippetsLab off |
| `refresh_hours` | Refresh hours | `6` | Hours between repository pulls. `0` turns off the timed pulls: the plugin then pulls only on `/p sync` or **Sync**, after you save or delete a prompt in the repository, when `repo` or `branch` changes, or until the first pull succeeds. A blank or negative value counts as `6` |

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

Saving a prompt pushes to the branch, so the same credentials need write access, and the branch must accept direct pushes. When a push is refused, the panel shows git's error and keeps your text.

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
- `description`: shown in `/p list`, the panel, and the typeahead.
- `aliases`: other names for the prompt, as a flow list (`[a, b]`). A block list (one `- a` line per alias) is not read.

Values can be quoted. The plugin does not use a YAML parser, so other YAML forms are not read.

**Names are ASCII slugs.** A name is lower-cased. Each run of characters other than `a`-`z` and `0`-`9` becomes one hyphen, and hyphens at the ends are dropped. `Code Review.md` is the prompt `code-review`. A file whose name has none of those characters is skipped. Type a name in any case.

**`$ARGUMENTS`** is replaced with the text that you type after the name in `/p <name> [text]`. The plugin replaces every `$ARGUMENTS` in the body. When the body has no `$ARGUMENTS`, the text is added after a blank line. The panel asks for the text first. `;;name` gives none, so `$ARGUMENTS` becomes empty there.

**Prompts that start with a slash command.** A body can start with a command, such as `/jstack:land $ARGUMENTS`. Fill it with `/p <name>`, which puts the command at the start of the box. `/p send` and **Send** fill such a prompt too, and say so: a command a plugin sends, or runs with `$.command.run`, from inside `/p` enters nothing (measured in Desktop), so the prompt box is the only place it runs from. `;;name` puts the text where you typed it, inside a prompt you send.

**Reserved names.** `send`, `save`, `rm`, `sync`, `status`, `list`, and `help` are `/p` subcommands. A prompt with one of those names cannot be reached with `/p <name>`. `;;name` and the panel still reach it, and `/p status` lists it.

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

The plugin picks one prompt per name and marks the others `(shadowed)` in `/p list` and the panel:

1. A named clipping wins over a library prompt. A library prompt wins over a SnippetsLab prompt.
2. In the library, which is `local_dir` and the repository together, the file whose full path sorts first wins.
3. In SnippetsLab, the title that sorts first wins.

A prompt's own name wins over another prompt's alias.

## Use

`/p help` prints a short cheat sheet.

### `/p` commands

| Command | What it does |
| --- | --- |
| `/p` | Opens the panel |
| `/p <name> [text]` | Replaces the contents of the prompt box with the expanded prompt. You read it, edit it, and send it yourself. Text typed there while the command waited is kept as a clipping first. Over a folded paste, an image or more than 64 KiB, nothing is filled |
| `/p send <name> [text]` | Sends the expanded prompt as your own prompt, without showing it first. If a turn is running, the prompt is sent when the session is idle. A prompt that starts with a slash command is filled into the box instead, for you to press Enter |
| `/p save <name> [text]` | Saves `text` as the clipping `<name>`. With no `text`, saves your draft (see [Save a draft](#save-a-draft)) |
| `/p rm <name>` | Removes the clipping `<name>` |
| `/p list` | Prints every prompt with its source and description, shadowed ones marked |
| `/p sync` | Pulls the repository now and reads every source again |
| `/p status` | Prints the count of clippings and of prompts per source, the time of the last repository pull, and any errors |
| `/p help` | Prints the cheat sheet |

The replies to `/p` are shown to you and are not added to the conversation that Claude sees.

When `/p <name>` does not find the name, it reads every source again once before it answers `No prompt named <name>.` So a file that you added to `local_dir` a moment ago is found without a `/p sync`.

When the app refuses the fill, `/p <name>` and `/p send` say why and print the expanded prompt for you to copy into the box. They don't suggest `;;<name>`: it drops the text you typed after the name, and a slash command it puts inside a prompt is sent as text and never runs. A refused **Use** or **Send** in the panel suggests `;;<name>`, or `/p <name>` for a prompt that starts with a slash command. When the app doesn't answer a fill, `/p <name>` says so and prints nothing else.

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

### The row above the prompt box

The plugin adds one row of buttons above the prompt box: **Prompts**, **Clippings** with the number you have, and up to four of your most used prompts.

- **Prompts** and **Clippings** open the panel on that tab, even while Claude is working.
- A prompt's button fills the prompt box, like **Use** in the panel. One that ends in `…` asks for the text for its `$ARGUMENTS` first. A SnippetsLab prompt never shows the `…`, but may ask.
- In Desktop, hold the pointer on a button to see what it does.
- A prompt whose name doesn't fit in the row is left out, so a narrow window shows fewer of them.
- Desktop often draws the row only once you type or send something in a new session.

### The panel

`/p` with nothing after it, or a button in the row above the prompt box, opens a panel with two tabs, **Prompts** and **Clippings**.

**Prompts** lists every prompt, the ones you use most first. An unsaved edit whose file is gone comes before them.

- Type to filter. A row stays when every word that you typed appears in its name, aliases, description, or source. Case does not matter. Enter uses the first row. With an empty filter, Enter does nothing.
- **Use** puts the prompt in the prompt box and closes the panel. A prompt with `$ARGUMENTS` first asks for the text to add and shows the result when you pause.
- **Open** shows the prompt for [editing](#edit-a-prompt). A clipping opens as a clipping, and a SnippetsLab prompt, or one with control characters, is read only. A file that is not UTF-8 text can't be opened.
- **New prompt** starts one. It is saved as `<name>.md` in `folder` of your repository, or in `local_dir` when no `repo` is set. It isn't there when neither is set. A name that is empty, already used, a `/p` subcommand or `readme` is refused.
- **Send** is inside an open library prompt, and next to the text box of a prompt that takes `$ARGUMENTS`. For any other, use `/p send <name>`. If a send is refused, a pop-up says why and the text is kept in Clippings.
- **Sync** does what `/p sync` does.

**Clippings** has a box to paste or type into. **Keep** saves it as a clipping: no name needed. Each clipping has **Insert**, which puts its text at the cursor in the prompt box, **Copy**, and **Open**. An open clipping saves as you type, and can be pinned to the top, turned into a prompt, or deleted.

**Save from the chat.** In Desktop, select text in the conversation, right-click, and choose **Save to clippings**. On a code block with nothing selected, it saves the whole block.

**Use never loses what is in the prompt box.** Text you had typed there is kept as a clipping first, and a pop-up says so. Text that is already a clipping isn't kept twice. When the box holds a folded paste or an image, which the plugin can't read, or more than 64 KiB, nothing is filled and the pop-up says why.

- In the terminal, the panel says how to reach it with the keyboard when it doesn't have it, and Esc closes it. In Desktop the panel is a tab: close it with the tab's ×.
- In a box of several lines, Enter presses the button next to the box. Shift+Enter adds a line in Desktop.
- A shadowed row uses its own text, not the text of the prompt that shadows it.

### Edit a prompt

**Open** a prompt, change its name, description or text, and press **Save**. For a prompt from your repository, **Save** commits and pushes the change at once. For one in `local_dir`, it writes the file.

- **Only Save publishes.** Enter in a box, or its **Keep draft** button, keeps the draft on this machine.
- **What you type is kept as you type it.** Close the panel or end the session, and the prompt is marked `Not saved yet` until you save it or press **Discard**.
- **Commits use your own git settings**, signing included. If your signing key asks for approval, the panel waits up to two minutes for it. After that the save fails and your text is kept. You can keep typing while a save runs.
- Changing the name writes a `name:` line. The file keeps its name. Front matter that the plugin doesn't know is left as it was.
- In an open prompt, **Use**, **Send** and **Copy** take the text as you have edited it. **Use** in the list takes the saved text.
- **Delete** asks first, then deletes the file. For a prompt in the repository, it commits and pushes the deletion at once.
- When a save fails, the panel says why and keeps your text.

### When a prompt changed elsewhere

A save never replaces a version newer than the one you opened. If the prompt changed on GitHub or on disk since then, the panel shows the other version and asks:

- **Keep mine** saves your changes over the new version. Fields that you didn't change keep the other version's text.
- **Use theirs** drops your changes.

If the prompt was deleted elsewhere, **Keep mine** writes it again. If it changed before you deleted it, the button is **Delete anyway**.

If another session on this machine changed the same draft or clipping, the panel says so and stops saving yours over it. Copy your text, then open the prompt again.

### Save a draft

Typing `/p save <name>` in the prompt box replaces the draft that was there, so the command can't read the box. Instead, the plugin remembers the last draft that you typed or pasted in this session, and `/p save <name>` with no text saves that draft. The reply gives its size: `Saved <name> from your draft (<n> characters).`

- **Desktop.** Select all the text in the prompt box, then type `/p save <name>` over it and send.
- **Terminal.** The terminal's prompt box has no selection. Press Ctrl+U until the box is empty, then type `/p save <name>` and send.
- **Either one, without a name.** Paste the text into the box under **Clippings** in the panel. A long paste goes in whole there.

**Folded text.** The box shows a long paste as `[Pasted text #1 +60 lines]`, and the middle of a very long text as `[...Truncated text #2 +530 lines...]`. The prompt box gives the plugin only the marker, so it doesn't save such a draft. Type `/p save <name>` and a space, paste the whole text there, and press Enter. A prompt that quotes such a marker as its own text is refused too: put that one in a file in your library. An image can't be saved: its `[Image #1]` marker is saved as plain text.

What counts as a draft:

- Text that you send is no longer a draft. After a send, `/p save <name>` answers `No draft to save.` until you type another.
- A slash command line is not a draft. A line that starts with a path, such as `/etc/hosts is broken`, is.
- A prompt recalled with the up arrow, a fill from a plugin, and a cleared box leave the remembered draft as it was, unless you then edit it or clear it with Ctrl+U or Ctrl+W.
- Clearing a draft with backspace, Ctrl+W or Ctrl+U, a line at a time, keeps the whole draft.

The plugin keeps this remembered draft in memory only, and it is gone when the session ends. Text in the prompt box is written to disk only when you save it, or when **Use**, `/p <name>` or a `/p send` that fills the box keeps it as a clipping.

### Desktop and terminal

| Behaviour | Desktop Code tab | Terminal |
| --- | --- | --- |
| `/p <name>` and **Use** | After the app attaches to the session. Before that, `/p <name>` prints the prompt | Yes |
| The panel | After the app attaches. Before that, `/p` prints the list | Yes |
| `/p` while Claude is working | Waits for the turn to end. Use the buttons above the prompt box | Runs at once |
| **Save to clippings** on a right-click | Yes | No such menu |
| `;;name` on send | Yes, from the start of the session | Yes |
| `/p send` | Yes. A prompt that starts with a slash command needs the app attached | Yes |
| **Send** in the panel | After the app attaches | Yes |
| `;;` typeahead | Not drawn | Yes. It matches the start of a name, not aliases |

The Desktop app attaches to a session some time after the session starts. Until then it refuses fills and panes, and the plugin prints text instead.

On a mobile app that does not draw the filter field, the panel lists every prompt, unfiltered.

## Manage

### Clippings

A clipping is text you keep on this machine, in the plugin's own store. Every project and every later session sees the same clippings, and each stays until you delete it. One with a name is also a prompt.

They are plain text in a file that only your account can read. Don't keep passwords or keys there.

- `/p save draft Look at $ARGUMENTS` saves the text as `draft`. A second save to the same name replaces the first, and the reply says `Replaced draft.`
- `/p draft` fills it, and `;;draft` expands it, like any other prompt.
- `/p rm draft` removes it. `/p rm` removes clippings only.
- `/p save draft` with no text saves your current draft (see [Save a draft](#save-a-draft)).
- The panel's **Clippings** tab keeps text without a name, too. Those are not prompts, so `/p` and `;;` don't find them.
- A clipping over 64 KiB is refused, and so is a name that is a `/p` subcommand.

A named clipping shadows a library prompt of the same name. To make one a prompt file, open it in the panel and press **Make it a prompt**, which needs `repo` or `local_dir`. The clipping goes once the prompt is saved, unless it was edited since.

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

- **A saved prompt is sent as your own words.** `/p send`, **Send**, and `;;name` put the prompt's text in your turn, with the same authority as text that you type. Read a shared or third-party prompts repository before you point the plugin at it. The plugin pulls new commits in the background, so a later push by anyone who can write to the repository changes what `;;name` and `/p send` send. For a repository that others can write to, set `refresh_hours` to `0` and read the changes before you sync or save a prompt, or use `/p <name>`, which shows the text before you send it.
- **The plugin never runs a prompt's text.** It runs no shell, and a prompt has no syntax to read a file. A `;;name` inside a saved prompt is expanded when you fill the prompt and then send it yourself. It is left as typed when the prompt came in through `;;name`, `/p send` or the panel's **Send**: text the plugin sends doesn't pass back through its own `;;` expansion (measured with the pane's Send).
- **Saving a prompt commits and pushes to your repository**, with your own git settings, commit signing included. The plugin fetches first, and does not replace a version newer than the one you opened. A save also pulls everyone's latest prompts, even with `refresh_hours` at `0`.
- **The only program it starts is `git`**: `init`, `fetch` and `reset` for its copy of your repository, and `rev-parse`, `cat-file`, `worktree`, `add`, `commit` and `push` to open and save a prompt. Each save works in a temporary worktree in the plugin's data folder. The plugin reads files under `local_dir` and under that copy, writes a prompt under `local_dir` when you save one, and calls SnippetsLab's `search_snippets` and `get_snippet` tools when `snippetslab_folder` is set.
- **A token in the repository URL is stored in two places.** The URL is in your Claude Code settings with the other options. After a pull succeeds, the plugin also keeps the URL as given in its own store, to notice when `repo` changes. The plugin hides the credentials in git errors and leaves the URL out of `/p status`, but both stored copies hold the token. Use a credential helper or SSH instead.

## Alternatives

- **Personal skills.** A skill in `~/.claude/skills/<name>/` with `disable-model-invocation: true` is Claude Code's own saved-prompt form. Use one for a prompt that should run shell commands first, which this plugin never does. A skill sends at once and cannot fill the prompt box.
- **A text expander.** SnippetsLab's Assistant hotkey or a tool such as Raycast pastes a snippet into any app, with no plugin.
