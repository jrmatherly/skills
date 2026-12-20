# prompts cheat sheet

## Commands

- `/p` opens the picker.
- `/p <name> [text]` fills the prompt box with the prompt.
- `/p send <name> [text]` sends the prompt as your own.
- `/p save <name> [text]` saves the text, or your draft, as `<name>`.
- `/p rm <name>` removes a scratchpad prompt.
- `/p list` prints every prompt and its source.
- `/p sync` pulls the repository and rereads every source.
- `/p status` prints counts, the last pull and errors.
- `/p help` prints this page.

`text` replaces `$ARGUMENTS` in the prompt.
With no `$ARGUMENTS`, the text goes at the end.

## `;;name` in a prompt

- `please ;;review` sends "please " and the text of `review`.
- `;;` goes at the start, or after a space or a line break.
- A name starts with a letter or a digit. Case does not matter.
- An unknown name stays as typed, and a pop-up lists it.
- A slash command line is left alone.

## The picker

- Type in the filter field. A row stays when it holds every word.
- Enter fills the first row. **Fill** fills a row. **Send** sends it.
- **Save draft** saves the prompt box, or your last draft,
  under the name in the field next to it.
- In the terminal, Esc closes the picker. In Desktop, close the tab with its ×.

## Save a draft

Typing `/p save` replaces the draft in the box. The plugin
remembers the draft from your typing, so you can still save it.

- Desktop: select all the text in the box, then type `/p save <name>`.
- Terminal: press Ctrl+U to clear the line, then type `/p save <name>`.
- Either one: run `/p`, type a name next to **Save draft**, and press it.

A sent prompt is no longer a draft. Up-arrow recalls are not drafts either.

## `/p status` lines

- `scratch: 3`, `library: 12`, `snippetslab: 4` are the counts.
- `repo (main): last sync <time>` is the last good pull.
- `sync: <error>` is the last git error.
- `library: ...` and `snippetslab: ...` are read errors and limits.
- `<name>: a reserved name` means `/p <name>` can't reach it.

## When something is wrong

- `No prompt named x.` for a new repository file: run `/p sync`.
- `library: 0` after a good pull: check the `folder` option.
- `snippetslab: not connected`: connect the MCP server named `snippetslab`.
- `No draft to save.`: type the draft first, or use `/p save <name> <text>`.
- Desktop refuses a fill before the app attaches: type `;;name` instead.

Full guide: https://github.com/jrmatherly/skills/tree/main/plugins/prompts
