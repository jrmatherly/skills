import { atom, read, update } from 'claude-code'
import type { EngineInterface, On, PluginState } from 'claude-code'
import { clipTitle } from './clips'
import { ARGS, bodyOf, type Config, idOf, index, keepText, matching, notFilled, PANE, pick, rebuildIndex, rows, sync } from './core'
import {
  canCreate, clipBox, clipOf, deleteClip, discard, type Draft, draftOf, editKey, emptyNewClip, isDirty, isReadOnly, keepDraft, NEW, newClipBox, newFrom,
  pathOf, pinClip, redraw, reopen, reopenClip, save, saveClip, storedEdits, takeMine, takeTheirs, typed, typedClip, typedNewClip,
} from './edits'
import { expand } from './expand'
import { clean, cleanLines, hasControl, type PromptEntry, type PromptFields } from './library'
import { byUse, useCounts } from './uses'

type Open = PluginState['prompts']['open']
type Tab = PluginState['prompts']['tab']
const query = atom({ plugin: 'prompts', key: 'query' } as const, '')
const tab = atom({ plugin: 'prompts', key: 'tab' } as const, 'prompts')
const opened = atom({ plugin: 'prompts', key: 'open' } as const, null)
const saving = atom({ plugin: 'prompts', key: 'saving' } as const, null)

const ROWS = 28 // asked of the terminal, which gives what it has
const SAVING = 'Saving… Approve the signature if your key asks for it.'
const STALE = 'Another session changed this. Copy your text, then open it again.'
const REACH = 'To type here, run /p, or press Ctrl+X then Tab until this line goes away.' // the chord visits the band's buttons first (measured)

const entryOf = (id: string) => rows().find(r => idOf(r.x) === id)?.x
const line = (x: PromptEntry, isShadowed: boolean) =>
  `${x.name} (${x.source})${x.description ? `: ${x.description}` : ''}${isShadowed ? ' (shadowed)' : ''}`
// A box can't hold control characters, so it is drawn without them. Handed back untouched, the text is still the original.
const given = (v: string, held: string) => (v === cleanLines(held) ? held : v)

export function age(ms: number): string {
  const min = Math.floor(ms / 60_000)
  return min < 1 ? 'just now' : min < 60 ? `${min} min ago` : min < 1440 ? `${Math.floor(min / 60)} h ago` : `${Math.floor(min / 1440)} d ago`
}

let counts: Map<string, number> | undefined
const listed = (q: string) => {
  const order = byUse(counts ?? new Map())
  return matching(q).sort((a, b) => order(a.x, b.x))
}

export async function resetPanel($: EngineInterface): Promise<void> {
  await update($, saving, () => null) // a save that a reload cut off would otherwise show for ever
}

// Shows the panel with the keyboard, or answers false where nothing can.
async function place($: EngineInterface): Promise<boolean> {
  if ((await $.ui.open({ id: PANE, title: 'Prompts', focus: true, closeOnEscape: true, rows: ROWS })).isPlaced) return true
  await $.ui.close({ id: PANE }) // left open, it would appear unasked once the app attaches
  return false
}

export async function openPanel($: EngineInterface, cfg: Config, to: Tab): Promise<boolean> {
  await update($, query, () => '')
  await update($, tab, () => to)
  await go($, null)
  if (!(await place($))) return false
  // Another session's sync or save changes the files without telling this one.
  void rebuildIndex($, cfg).then(() => useCounts($)).then(c => { counts = c; redraw($) }).catch(x => $.ui.toast(clean(String(x))))
  return true
}

async function go($: EngineInterface, to: Open): Promise<void> {
  if (to?.view === 'edit') await reopen($, `edit:${to.id}`)
  if (to?.view === 'new') await reopen($, NEW)
  if (to?.view === 'clip') await reopenClip($, to.id)
  await update($, opened, () => to)
}

async function focusOn($: EngineInterface, key: string): Promise<void> {
  await $.ui.focus({ requestId: PANE, key }).catch(() => {})
}

// In the terminal a pressed button that the next view doesn't draw takes the keyboard with it, and what is typed next goes to
// the prompt (measured). Refused, harmlessly, while the panel doesn't have the keyboard.
async function focusMain($: EngineInterface, cfg: Config): Promise<void> {
  const open = await read($, opened)
  let key = 'back'
  if (!open) key = (await read($, tab)) === 'clippings' ? `new:${(await newClipBox($)).rev}` : 'q'
  else if (open.view === 'use') key = textKey(open.id)
  else if (open.view === 'clip') {
    const box = await clipBox($, open.id)
    if (box && !hasControl(box.saved)) key = `clip:${open.id}`
  } else if (open.view === 'new' || open.id.startsWith('library:')) {
    const at = open.view === 'new' ? NEW : `edit:${open.id}`
    const d = await draftOf($, cfg, at)
    if (!('error' in d) && !isReadOnly(d.edit)) key = `body:${at}:${d.rev}`
  }
  await focusOn($, key)
}

async function visit($: EngineInterface, cfg: Config, to: Open): Promise<void> {
  await go($, to)
  await focusMain($, cfg)
}

// Text typed for $ARGUMENTS, by the open prompt's id. In memory only.
const added = new Map<string, string>()
let addedRev = 0
const textKey = (id: string) => `text:${id}:${addedRev}`

// `id` is a row's, or an edit's key: then the text as edited is used.
async function wanted($: EngineInterface, cfg: Config, id: string): Promise<{ name: string; body: string } | { error: string }> {
  if (id.startsWith('edit:')) {
    const d = await draftOf($, cfg, id)
    return 'error' in d ? d : { name: clean(d.edit.fields.name) || 'prompt', body: d.edit.fields.body }
  }
  const x = entryOf(id)
  if (!x) return { error: 'This prompt is no longer in the list.' }
  const body = await bodyOf($, x)
  return 'error' in body ? body : { name: x.name, body: body.body }
}

// Fills or sends a prompt; one with $ARGUMENTS asks for its text first.
export async function usePrompt($: EngineInterface, cfg: Config, id: string, isSend: boolean): Promise<void> {
  const w = await wanted($, cfg, id)
  if ('error' in w) return $.ui.toast(clean(w.error))
  if (!w.body.trim()) return $.ui.toast(`${w.name} is empty`)
  if (!w.body.includes(ARGS)) return void (await pick($, w.name, w.body, isSend))
  if (await place($)) return visit($, cfg, { view: 'use', id })
  $.ui.toast(`Type /p ${w.name} and the text for it.`)
}

async function useWith($: EngineInterface, cfg: Config, id: string, isSend: boolean): Promise<void> {
  const w = await wanted($, cfg, id)
  if ('error' in w) return $.ui.toast(clean(w.error))
  if (!(await pick($, w.name, expand(w.body, added.get(id) ?? ''), isSend))) return
  added.delete(id)
  addedRev++
  await go($, null)
}

async function copy($: EngineInterface, text: string): Promise<void> {
  const { isCopied } = await $.ui.copy({ text })
  $.ui.toast(isCopied ? 'Copied.' : 'Not copied.')
}

async function insert($: EngineInterface, text: string): Promise<void> {
  const put = () => $.prompt.fill({ text, mode: 'insert' })
  let filled = await put()
  if (!filled.isFilled && filled.refusal !== 'unanswered') { // a focused pane can refuse it as a dialog's
    await $.ui.close({ id: PANE })
    filled = await put()
  }
  if (!filled.isFilled) $.ui.toast(notFilled(filled, 'Press Copy, then paste it.'))
}

const isKeeping = { now: false } // a second press would keep the text twice
async function keepNew($: EngineInterface, v: string): Promise<void> {
  if (isKeeping.now) return
  isKeeping.now = true
  try {
    const box = await newClipBox($)
    const error = await keepText($, given(v, box.text))
    if (error) return $.ui.toast(clean(error))
    await emptyNewClip($, box)
    redraw($)
    await focusOn($, `new:${box.rev}`)
  } finally { isKeeping.now = false }
}

// Not awaited: a pull can take longer than the 10 s a press may.
function startSync($: EngineInterface, cfg: Config): void {
  void sync($, cfg, true, true).then(s => {
    if (s.isBusy) $.ui.toast('Another session is syncing now. Try again in a minute.')
    else if (!s.error) $.ui.toast(cfg.repo ? 'Synced.' : 'Read the prompts again.') // sync toasts an error itself
    redraw($)
  }).catch(x => $.ui.toast(clean(String(x))))
}

export function registerPanel(on: On, cfg: Config): void {
  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Button, Input, Text } = $.ui.resolve(e)
    const [q, at, open, busy] = [await read($, query), await read($, tab), await read($, opened), await read($, saving)]
    counts ??= await useCounts($)
    // The terminal scrolls the panel past its height, so there a tall box leaves room for the other `used` rows.
    const tall = (used: number) => (e.surface === 'terminal' ? Math.min(12, Math.max(3, e.props.scroll.bodyRows - used)) : 12)
    const goTo = (to: Open) => () => visit($, cfg, to)
    const hint = e.surface === 'terminal' && !e.props.isFocused && <Text dimColor>{REACH}</Text>
    const page = (title: string, ...body: unknown[]) => (
      <Box flexDirection="column" gap={1}>
        <Box flexDirection="row" gap={1}><Button key="back" onPress={goTo(null)}>Back</Button><Text bold wrap="truncate-end">{clean(title)}</Text></Box>
        {hint}
        {body as never}
      </Box>
    )
    const row = (label: string, ...buttons: unknown[]) => (
      <Box flexDirection="row" justifyContent="space-between" gap={1}>
        <Text>{clean(label)}</Text>
        <Box flexDirection="row" gap={1} flexShrink={0}>{buttons as never}</Box>
      </Box>
    )
    const bar = (...buttons: unknown[]) => <Box flexDirection="row" gap={1}>{buttons as never}</Box>
    const ask = (name: string, holder: { isAsking?: boolean }, yes: () => unknown) => (
      <Box flexDirection="column">
        <Text>{`Delete ${clean(name)}?`}</Text>
        {bar(
          <Button key="delete:yes" onPress={async () => { holder.isAsking = false; await yes() }}>Delete</Button>,
          <Button key="delete:no" variant="primary" onPress={() => { holder.isAsking = false; redraw($); return focusMain($, cfg) }}>Keep</Button>,
        )}
      </Box>
    )
    // A prompt that can't be edited here.
    const fixed = (title: string, text: string, note?: string) => page(title,
      note && <Text dimColor>{note}</Text>,
      <Text>{cleanLines(text)}</Text>,
      bar(
        <Button key="use" variant="primary" onPress={() => usePrompt($, cfg, open!.id, false)}>Use</Button>,
        <Button key="copy" onPress={() => copy($, text)}>Copy</Button>,
      ))
    const askButton = (holder: { isAsking?: boolean }) => <Button key="delete" onPress={async () => {
      holder.isAsking = true
      redraw($)
      await focusOn($, 'delete:no')
    }}>Delete</Button>

    if (open?.view === 'use') {
      const { id } = open
      const w = await wanted($, cfg, id)
      if ('error' in w) return page('Prompt', <Text>{clean(w.error)}</Text>)
      const text = added.get(id) ?? ''
      const key = id.startsWith('library:') ? `edit:${id}` : id
      const editing: Open = key === NEW ? { view: 'new', id: 'new' } : key.startsWith('edit:') ? { view: 'edit', id: key.slice('edit:'.length) } : null
      return page(w.name,
        <Text>Text to add</Text>,
        <Input key={textKey(id)} autoFocus rows={3} value={cleanLines(text)} submitLabel="Use"
          onInput={v => { added.set(id, v); showSoon($) }}
          onSubmit={v => { added.set(id, given(v, added.get(id) ?? '')); return useWith($, cfg, id, false) }} />,
        <Text dimColor>{cleanLines(expand(w.body, text || ARGS))}</Text>,
        bar(
          <Button key="send" onPress={() => useWith($, cfg, id, true)}>Send</Button>,
          editing && <Button key="edit" onPress={goTo(editing)}>Edit</Button>,
          <Button key="copy" onPress={() => copy($, expand(w.body, added.get(id) || ARGS))}>Copy</Button>,
        ))
    }

    if (open?.view === 'clip') {
      const { id } = open
      const box = await clipBox($, id)
      const clip = clipOf(id)
      if (box?.isStale) box.isSeen = true
      if (!box || !clip) {
        const typed = box && box.text !== box.saved ? box.text : undefined
        return page('Clipping', <Text>This clipping was deleted.</Text>,
          typed && <Text>{cleanLines(typed)}</Text>, typed && bar(<Button key="copy" onPress={() => copy($, typed)}>Copy</Button>))
      }
      const isFixed = hasControl(box.saved)
      const toPrompt = async () => {
        await saveClip($, id, box)
        if (box.isStale) return redraw($)
        const isNew = await newFrom($, cfg, { id, version: box.version, name: clip.name ?? '', text: box.text })
        if (!isNew) $.ui.toast('Save or discard the new prompt you started first.')
        await update($, tab, () => 'prompts')
        await visit($, cfg, { view: 'new', id: 'new' })
      }
      return page(clip.name ?? clipTitle(clip.text),
        box.isStale && <Text color="warning">{STALE}</Text>,
        isFixed ? <Text>{cleanLines(box.text)}</Text>
          : <Input key={`clip:${id}`} autoFocus rows={tall(4)} value={cleanLines(box.text)} submitLabel="Save" onInput={v => typedClip($, id, box, v)}
              onSubmit={async v => {
                box.text = given(v, box.text)
                if (!box.text.trim()) return $.ui.toast('There is no text to keep.')
                await saveClip($, id, box)
                if (box.text === box.saved) $.ui.toast('Saved')
              }} />,
        box.isAsking ? ask(clip.name ?? 'this clipping', box, async () => { await deleteClip($, id); await visit($, cfg, null) }) : bar(
          <Button key="insert" onPress={() => insert($, box.text)}>Insert</Button>,
          <Button key="copy" onPress={() => copy($, box.text)}>Copy</Button>,
          <Button key="pin" onPress={() => pinClip($, id, box, !clip.isPinned)}>{clip.isPinned ? 'Unpin' : 'Pin'}</Button>,
          canCreate(cfg) && !isFixed && <Button key="prompt" onPress={toPrompt}>Make it a prompt</Button>,
          askButton(box),
        ))
    }

    if (open) {
      const key = open.view === 'new' ? NEW : `edit:${open.id}`
      const entry = entryOf(open.id)
      if (entry && entry.source !== 'library') {
        const body = await bodyOf($, entry)
        if ('error' in body) return page(entry.name, <Text>{clean(body.error)}</Text>)
        return fixed(entry.name, body.body)
      }
      const d = await draftOf($, cfg, key)
      if ('error' in d) return page(entry?.name ?? 'Prompt', <Text>{clean(d.error)}</Text>)
      if (d.isStale) d.isSeen = true
      const { fields } = d.edit
      if (isReadOnly(d.edit)) return fixed(entry?.name ?? fields.name, fields.body, 'This prompt holds control characters, so it can only be changed outside Claude Code.')
      const done = {
        onStart: async () => { await update($, saving, () => key) },
        onEnd: async (went: 'saved' | 'closed' | 'kept') => {
          await update($, saving, () => null)
          const now = await read($, opened)
          if (went === 'closed' && now?.view === open.view && now.id === open.id) {
            await update($, opened, () => null)
            await focusMain($, cfg)
          }
        },
      }
      const start = (isDelete = false) => save($, cfg, key, d, isDelete, done)
      const field = (name: keyof PromptFields, label: string, lines: number) => (
        <Box flexDirection="column">
          <Text>{label}</Text>
          <Input key={`${name}:${key}:${d.rev}`} {...(name === 'body' && { autoFocus: true as const })} rows={lines} value={lines > 1 ? cleanLines(fields[name]) : fields[name].replace(/[\s\p{Cc}]/gu, ' ')}
            submitLabel="Keep draft" onInput={v => typed($, key, d, { [name]: v })}
            onSubmit={async v => {
              typed($, key, d, { [name]: lines > 1 ? given(v, d.edit.fields[name]) : v })
              await keepDraft($, key, d)
              if (!d.isStale && !d.isUnkept) $.ui.toast('Draft kept. Press Save to publish it.')
            }} />
        </Box>
      )
      const where = cfg.repo && (open.view === 'new' || !cfg.localDir || !d.edit.path.startsWith(cfg.localDir)) ? (/github\.com/i.test(cfg.repo) ? 'on GitHub' : 'in the repository') : 'on disk'
      return page(open.view === 'new' ? 'New prompt' : entry?.name ?? fields.name,
        d.isStale && <Text color="warning">{STALE}</Text>,
        isDirty(d.edit) && !d.isStale && <Text dimColor>Not saved yet</Text>,
        // No button may come and go above a box: the terminal keeps the keyboard by position, so typing would land in another box (measured).
        field('name', 'Name', 1),
        field('description', 'Description', 1),
        field('body', 'Prompt', tall(isDirty(d.edit) ? 13 : 11)),
        busy === null && d.theirs && conflict(d, where), // its buttons can do nothing while another save runs
        d.why && <Text color="error">{d.why}</Text>,
        busy !== null ? <Text>{SAVING}</Text>
          : d.isAsking ? ask(fields.name, d, () => start(true))
          : bar(
            <Button key="save" variant="primary" onPress={() => { start(); return focusMain($, cfg) }}>Save</Button>,
            <Button key="use" onPress={() => usePrompt($, cfg, key, false)}>Use</Button>,
            <Button key="send" onPress={() => usePrompt($, cfg, key, true)}>Send</Button>,
            <Button key="copy" onPress={() => copy($, d.edit.fields.body)}>Copy</Button>,
            open.view === 'edit' && askButton(d),
            isDirty(d.edit) && <Button key="discard" onPress={async () => { await discard($, key, d); await (open.view === 'new' || !entry ? visit($, cfg, null) : focusMain($, cfg)) }}>Discard</Button>,
          ))

      function conflict(d: Draft, where: string) {
        const { raw, isDelete } = d.theirs!
        const what = raw === null
          ? `This prompt was deleted ${where} since you opened it. Your version is safe here and has not been sent.`
          : isDelete ? `This prompt changed ${where} since you opened it, so it was not deleted.`
          : `This prompt changed ${where} since you opened it. Your version is safe here and has not been sent.`
        return (
          <Box flexDirection="column" gap={1}>
            <Text color="warning">{what}</Text>
            {raw !== null && <Text dimColor>{cleanLines(raw)}</Text>}
            {bar(
              <Button key="mine" onPress={async () => { await takeMine($, key, d); start(isDelete); await focusMain($, cfg) }}>{isDelete ? 'Delete anyway' : 'Keep mine'}</Button>,
              <Button key="theirs" onPress={async () => { await ((await takeTheirs($, key, d)) ? focusMain($, cfg) : visit($, cfg, null)) }}>Use theirs</Button>,
            )}
          </Box>
        )
      }
    }

    const turnTo = async (to: Tab) => { await update($, tab, () => to); await focusMain($, cfg) }
    const tabs = bar(
      <Button key="tab:prompts" variant={at === 'prompts' ? 'primary' : 'secondary'} onPress={() => turnTo('prompts')}>{`Prompts ${index.entries.length}`}</Button>,
      <Button key="tab:clippings" variant={at === 'clippings' ? 'primary' : 'secondary'} onPress={() => turnTo('clippings')}>{`Clippings ${index.clips.length}`}</Button>,
    )

    if (at === 'clippings') {
      const box = await newClipBox($)
      const now = await $.clock.now()
      return (
        <Box flexDirection="column" gap={1}>
          {tabs}
          {hint}
          <Input key={`new:${box.rev}`} autoFocus rows={4} value={cleanLines(box.text)} placeholder="Paste or type anything. No name needed." submitLabel="Keep"
            onInput={v => typedNewClip($, box, v)} onSubmit={v => keepNew($, v)} />
          <Box flexDirection="column" overflowY="scroll">
            {!index.clips.length && <Text dimColor>No clippings.</Text>}
            {index.clips.map(c => row(
              `${c.isPinned ? 'Pinned: ' : ''}${c.name ? `${c.name}: ` : ''}${clipTitle(c.text)} (${[c.project, age(now - c.createdAt)].filter(Boolean).join(', ')})`,
              <Button key={`insert:${c.id}`} label={`Insert ${clipTitle(c.text)}`} onPress={() => insert($, c.text)}>Insert</Button>,
              <Button key={`copy:${c.id}`} label={`Copy ${clipTitle(c.text)}`} onPress={() => copy($, c.text)}>Copy</Button>,
              <Button key={`open:${c.id}`} label={`Open ${clipTitle(c.text)}`} onPress={goTo({ view: 'clip', id: c.id })}>Open</Button>,
            ))}
          </Box>
        </Box>
      )
    }

    const hits = listed(q)
    const stored = await storedEdits($)
    const gone = stored.filter(k => k !== NEW && !entryOf(k.slice('edit:'.length)))
    const toOpen = (x: PromptEntry): Open => (x.source === 'clipping' ? { view: 'clip', id: x.ref! } : { view: 'edit', id: idOf(x) })
    return (
      <Box flexDirection="column" gap={1}>
        {tabs}
        {hint}
        <Input key="q" autoFocus value={q} placeholder="Filter prompts" submitLabel="use" onInput={v => update($, query, () => v)}
          onSubmit={v => { const first = v.trim() ? listed(v)[0] : undefined; return first && usePrompt($, cfg, idOf(first.x), false) }} />
        <Box flexDirection="column" overflowY="scroll">
          {gone.map(k => row(`${pathOf(k).split('/').at(-1)!.replace(/\.md$/i, '')}: Not saved yet`,
            <Button key={`open:${k}`} onPress={goTo({ view: 'edit', id: k.slice('edit:'.length) })}>Open</Button>))}
          {!hits.length && <Text dimColor>{index.entries.length ? 'No prompt matches.' : 'No prompts.'}</Text>}
          {hits.map(({ x, isShadowed }) => row(`${line(x, isShadowed)}${x.ref && stored.includes(editKey(x.ref)) ? ' (Not saved yet)' : ''}`,
            <Button key={`use:${idOf(x)}`} variant="primary" label={`Use ${x.name}`} onPress={() => usePrompt($, cfg, idOf(x), false)}>Use</Button>,
            <Button key={`open:${idOf(x)}`} label={`Open ${x.name}`} onPress={goTo(toOpen(x))}>Open</Button>))}
        </Box>
        {bar(
          canCreate(cfg) && <Button key="new" onPress={goTo({ view: 'new', id: 'new' })}>{stored.includes(NEW) ? 'New prompt (Not saved yet)' : 'New prompt'}</Button>,
          <Button key="sync" onPress={() => startSync($, cfg)}>Sync</Button>,
        )}
      </Box>
    )
  })
}

// The preview follows the typing after a pause: a draw on each key could put back a value the box has already left behind.
let showing: { cancel(): void } | undefined
function showSoon($: EngineInterface): void {
  showing?.cancel()
  showing = $.clock.after(400, () => redraw($))
}
