# prompts cheat sheet

## First run

1. Run `/plugin configure prompts@jrmatherly-skills` and set `repo` (a git URL) or `local_dir` (a folder of `.md` prompts).
2. Start a new session.
3. Run `/p sync`, then `/p status`. Its `library:` line counts the prompts from `repo` and `local_dir` together.

## Commands

- `/p` opens the panel. In Desktop it waits until Claude has finished; the buttons above the prompt box don't.
- `/p <name> [text]` fills the prompt box with the prompt.
- `/p send <name> [text]` sends the prompt as your own. One that starts with a slash command is filled instead: press Enter.
- `/p save <name> [text]` saves the text, or your draft, as the clipping `<name>`.
- `/p rm <name>` removes a clipping.
- `/p list` prints every prompt and its source.
- `/p sync` pulls the repository and rereads every source.
- `/p status` shows each source's count, the last sync and any error; see the README.
- `/p help` prints this page.

`text` replaces `$ARGUMENTS`, or goes at the end when there is none.

## `;;name` in a prompt

- `please ;;review` sends "please " and the text of `review`.
- `;;` goes at the start, or after a space or a line break. Case does not matter.
- An unknown name stays as typed, and a pop-up lists it. A slash command line is left alone.
- A prompt that starts with a slash command, such as `/jstack:land`, belongs at the start of the box: fill it with `/p <name>`, then press Enter.

## The panel

The buttons above the prompt box open it, even while Claude is working. Your most used prompts are beside them.

- **Prompts**: type to filter, and Enter uses the first row. **Use** fills the prompt box, after asking for the text when the prompt takes one. **Open** edits the prompt.
- **Save** in an open prompt commits and pushes it, or writes the file in a local folder. Enter only keeps the draft.
- **Clippings**: paste or type, then **Keep**. **Insert** puts one at the cursor. In Desktop, select text in the chat and right-click for **Save to clippings**.
- What was in the prompt box when you press **Use** is kept in Clippings. If the box holds a folded paste, an image or more than 64 KiB, nothing is filled.
- **New prompt** adds one to your repository or local folder.
- If a prompt changed elsewhere, **Save** shows both versions: **Keep mine** or **Use theirs**.
- In the terminal, Esc closes the panel. In Desktop, close the tab with its ×.

## Save a draft

Typing `/p save` replaces the draft in the box, so the plugin remembers what you typed.

- Desktop: select all the text in the box, then type `/p save <name>`.
- Terminal: press Ctrl+U until the box is empty, then type `/p save <name>`.
- Either one, without a name: paste it into the box under **Clippings** in the panel.

A sent prompt is no longer a draft. An up-arrow recall becomes one only when you edit it or clear it with Ctrl+U or Ctrl+W.

## When something is wrong

- `No prompt named x.` for a new repository file: run `/p sync`.
- `sync: <error>` in `/p status`: the last pull failed. For a private repository, see "Private repositories" in the README.
- `library: cannot read <path>`: check the `folder` or `local_dir` option.
- `snippetslab: not connected`: connect the MCP server named `snippetslab`.
- `Not saved: [Pasted text …] hides part of the text`: type `/p save <name>` and a space, paste the whole text there, and press Enter.
- `Not saved yet` next to a prompt: open it and press **Save** or **Discard**.
- `No draft to save.`: type the draft first, or use `/p save <name> <text>`.

Full guide: https://github.com/jrmatherly/skills/tree/main/plugins/prompts
