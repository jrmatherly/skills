import type { EngineInterface, Timer } from 'claude-code'
import { getClip, removeClip, updateClip } from './clips'
import { type Config, dataDir, index, rebuildIndex, refreshClips, RESERVED, rows, sync } from './core'
import { clean, editPromptFile, hasControl, LIMITS, message, newPromptFile, parseLibraryFile, type PromptFields, slug } from './library'
import { type Base, openFromFolder, openFromRepo, type RepoOpts, saveToFolder, saveToRepo } from './save'

// What is typed in the panel. The maps here hold the text of every open box: each draw and each button reads them, never the
// store, because a box drawn again from a delayed write loses what was typed since (measured). Only the store write waits.
const SAVE_AFTER_MS = 400
type Kept = { timer?: Timer; busy?: Promise<void> }

// One write at a time per box, or the second would carry a version the first has just replaced.
function writeNow(k: Kept, write: () => Promise<void>): Promise<void> {
  k.timer?.cancel()
  k.timer = undefined
  return (k.busy = (k.busy ?? Promise.resolve()).catch(() => {}).then(write))
}
function writeSoon($: EngineInterface, k: Kept, write: () => Promise<void>): void {
  k.timer?.cancel()
  k.timer = $.clock.after(SAVE_AFTER_MS, () => void writeNow(k, write))
}
export function redraw($: EngineInterface): void {
  $.ui.invalidate('ui.render')
}

// ---- Prompt files ----

// `raw` and `base` are the file as it was opened, `path` its absolute path. `clip` is the clipping a new prompt came from.
export type Edit = { path: string; raw: string; base: Base; fields: PromptFields; clip?: { id: string; version: number } }
export type Draft = Kept & {
  edit: Edit
  version: number // of the stored copy, 0 without one
  rev: number // part of each box's key, so that text the plugin replaces is drawn even over the same value
  isStale?: boolean
  isSeen?: boolean // the panel has said that it is stale
  isAsking?: boolean
  isMarked?: boolean // drawn as not saved yet
  isUnkept?: boolean // the store refused the last write, so memory holds the only copy
  why?: string // why the last save did not go through
  theirs?: { raw: string | null; base: Base; isDelete: boolean }
}

export const NEW = 'edit:new'
const FILE = 'edit:library:'
export const editKey = (path: string) => FILE + path
export const pathOf = (key: string) => key.slice(FILE.length)
const drafts = new Map<string, Draft>()

const fieldsOf = (path: string, raw: string): PromptFields => {
  const e = parseLibraryFile(path, raw)
  return { name: e?.name ?? '', description: e?.description ?? '', body: e?.body ?? '' }
}
const textOf = (e: Edit): string => (e.path ? editPromptFile(e.path, e.raw, e.fields) : newPromptFile(e.fields).text)
export const isDirty = (e: Edit): boolean => (e.path ? textOf(e) !== e.raw : Object.values(e.fields).some(v => v.trim() !== ''))
export const isReadOnly = (e: Edit): boolean => hasControl(e.raw)
export const canCreate = (cfg: Config) => !!(cfg.repo || cfg.localDir)

const isEdit = (v: unknown): v is Edit => {
  const e = v as Partial<Edit> | null | undefined
  return typeof e?.path === 'string' && typeof e.raw === 'string' && typeof e.fields?.name === 'string' && typeof e.fields.description === 'string' && typeof e.fields.body === 'string'
}

async function repoRoot($: EngineInterface): Promise<string> {
  return `${await dataDir($)}/library/`
}
const inRepo = (root: string, path: string) => path.slice(root.length).split('/').filter(p => p && p !== '.').join('/')
async function repoOpts($: EngineInterface, cfg: Config): Promise<RepoOpts> {
  return { repo: cfg.repo, branch: cfg.branch, dataDir: await dataDir($) }
}

export async function draftOf($: EngineInterface, cfg: Config, key: string): Promise<Draft | { error: string }> {
  const held = drafts.get(key)
  if (held) return held
  const { value, version } = await $.store.get(key, { isVersioned: true })
  let edit: Edit = { path: '', raw: '', base: null, fields: fieldsOf('', '') }
  if (isEdit(value)) edit = value
  else if (key !== NEW) {
    const path = pathOf(key)
    const root = cfg.repo ? await repoRoot($) : undefined
    const opened = root && path.startsWith(root) ? await openFromRepo($, await repoOpts($, cfg), inRepo(root, path)) : await openFromFolder($, path)
    if ('error' in opened) return opened
    edit = { path, ...opened, fields: fieldsOf(path, opened.raw) }
  }
  const now = drafts.get(key) // another draw may have loaded it meanwhile
  if (now) return now
  const d: Draft = { edit, version, rev: 0 }
  d.isMarked = isDirty(edit)
  drafts.set(key, d)
  return d
}

let sending: Draft | undefined // the one being saved

// Before a box is opened: what is stored wins, so another session's edit and a newer file are seen. A draft that is being
// saved, waits for an answer, could not be stored or is stale without the person knowing stays, or that would be lost.
export async function reopen($: EngineInterface, key: string): Promise<void> {
  const d = drafts.get(key)
  if (!d) return
  if (d.timer || d.isUnkept) await keepDraft($, key, d)
  await d.busy
  d.isAsking = false
  if (d !== sending && !d.theirs && !d.isUnkept && (!d.isStale || d.isSeen)) drafts.delete(key)
}

export async function storedEdits($: EngineInterface): Promise<string[]> {
  return (await $.store.keys()).filter(k => k === NEW || k.startsWith(FILE)).sort()
}

async function writeEdit($: EngineInterface, key: string, d: Draft): Promise<void> {
  if (d.isStale) return
  const isNowDirty = isDirty(d.edit)
  try {
    if (isNowDirty) {
      const { isSet, version } = await $.store.set(key, d.edit, { ifVersion: d.version })
      if (isSet) d.version = version
      else d.isStale = true
    } else if (d.version > 0 && (await $.store.delete(key, { ifVersion: d.version })).isDeleted) d.version = 0
    d.isUnkept = false
  } catch (x) {
    d.isUnkept = true
    $.ui.toast(`Your edit could not be kept: ${clean(message(x))}`)
  }
  if (d.isStale || isNowDirty !== d.isMarked) {
    d.isMarked = isNowDirty
    redraw($)
  }
}

export function typed($: EngineInterface, key: string, d: Draft, fields: Partial<PromptFields>): void {
  d.edit = { ...d.edit, fields: { ...d.edit.fields, ...fields } }
  if (d.edit.clip && !isDirty(d.edit)) d.edit = { ...d.edit, clip: undefined } // emptied: what is typed next is not the clipping's
  writeSoon($, d, () => writeEdit($, key, d))
}
export function keepDraft($: EngineInterface, key: string, d: Draft): Promise<void> {
  return writeNow(d, () => writeEdit($, key, d))
}

async function replace($: EngineInterface, key: string, d: Draft, edit: Edit): Promise<void> {
  Object.assign(d, { edit, rev: d.rev + 1, theirs: undefined, why: undefined })
  await keepDraft($, key, d)
  redraw($)
}

// Back to the file as it was opened, or to an empty new prompt.
export function discard($: EngineInterface, key: string, d: Draft): Promise<void> {
  return replace($, key, d, { path: d.edit.path, raw: d.edit.raw, base: d.edit.base, fields: fieldsOf(d.edit.path, d.edit.raw) })
}

export async function newFrom($: EngineInterface, cfg: Config, from: { id: string; version: number; name: string; text: string }): Promise<boolean> {
  await reopen($, NEW)
  const d = await draftOf($, cfg, NEW)
  if ('error' in d || isDirty(d.edit)) return false
  await replace($, NEW, d, { ...d.edit, fields: { name: from.name, description: '', body: from.text }, clip: { id: from.id, version: from.version } })
  return true
}

function problem(key: string, e: Edit): string | undefined {
  const name = slug(e.fields.name)
  if (!name) return 'Type a name with a letter or a digit in it.'
  if (!e.fields.body.trim()) return 'The prompt is empty.'
  if (new TextEncoder().encode(textOf(e)).length > LIMITS.maxBytes) return 'The prompt is over 256 KiB, which is more than the plugin reads.'
  if (e.path && name === fieldsOf(e.path, e.raw).name) return undefined
  if (RESERVED.includes(name)) return `${name} is a /p subcommand. Pick another name.`
  if (key === NEW && name === 'readme') return 'The plugin never reads a README as a prompt. Pick another name.'
  if (rows().some(r => r.x.name === name && r.x.ref !== e.path && r.x.ref !== e.clip?.id)) return `There is already a prompt named ${name}. Pick another name.`
  return undefined
}

type Done = { onStart: () => Promise<void>; onEnd: (went: 'saved' | 'closed' | 'kept') => Promise<void> }

// Starts a save and returns: signing can take longer than the 10 s a press may (measured). A second one meanwhile does nothing.
export function save($: EngineInterface, cfg: Config, key: string, d: Draft, isDelete: boolean, done: Done): void {
  if (sending) return
  const why = isDelete ? undefined : problem(key, d.edit) ?? (d.edit.path && !isDirty(d.edit) ? 'Nothing has changed.' : undefined)
  d.why = why && `Not saved: ${why}`
  if (d.why) return redraw($)
  sending = d
  void (async () => {
    let went: 'saved' | 'closed' | 'kept' = 'kept'
    try {
      await done.onStart()
      went = await run($, cfg, key, d, isDelete)
    } catch (x) { d.why = clean(message(x)) } finally { sending = undefined }
    if (d.why) {
      d.why = `Not ${isDelete ? 'deleted' : 'saved'}: ${d.why}`
      $.ui.toast(d.why) // the panel may be closed by now
    }
    await done.onEnd(went)
    redraw($)
  })().catch(x => $.ui.toast(clean(message(x))))
}

async function run($: EngineInterface, cfg: Config, key: string, d: Draft, isDelete: boolean): Promise<'saved' | 'closed' | 'kept'> {
  const sent = d.edit
  const name = slug(sent.fields.name) || fieldsOf(sent.path, sent.raw).name
  const root = cfg.repo ? await repoRoot($) : undefined
  if (!root && sent.path.startsWith(await repoRoot($).catch(() => '\0'))) {
    d.why = 'this prompt belongs to a repository that is no longer set. Copy its text into a new one.'
    return 'kept'
  }
  const file = newPromptFile(sent.fields).fileName
  const path = sent.path || `${(root ? root + cfg.folder : cfg.localDir).replace(/\/+$/, '')}/${file}`
  const text = isDelete ? null : textOf(sent)
  const isRepo = root !== undefined && path.startsWith(root)
  const change = { path: isRepo ? inRepo(root, path) : path, base: sent.base, text, subject: `${isDelete ? 'Delete' : sent.path ? 'Update' : 'Add'} ${name}` }
  const saved = isRepo ? await saveToRepo($, await repoOpts($, cfg), change) : await saveToFolder($, change)
  if ('error' in saved) {
    d.why = clean(saved.error)
    return 'kept'
  }
  if ('isChanged' in saved) {
    if (sent.path) d.theirs = { raw: saved.theirs, base: saved.base, isDelete }
    else d.why = `${file} already exists. Pick another name, or press Sync and edit that one.`
    if (sent.path) $.ui.toast(`${name} changed since you opened it, so nothing was ${isDelete ? 'deleted' : 'saved'}. Open it to choose.`)
    return 'kept'
  }
  d.theirs = undefined // answered: this save landed
  // Nothing from here on may fail the save: the text is where it belongs.
  const synced = await (isRepo ? sync($, cfg, true) : rebuildIndex($, cfg)).catch(x => ({ error: message(x), isBusy: false }))
  $.ui.toast(`${isDelete ? 'Deleted' : 'Saved'} ${name}.${synced?.isBusy || synced?.error ? ' Press Sync to see it in the list.' : ''}`)
  if (sent.clip && !d.isStale) {
    // Edited since, the clipping holds text the prompt doesn't, so it stays.
    await removeClip($, sent.clip.id, sent.clip.version).catch(x => $.ui.toast(`The clipping it came from could not be removed: ${clean(message(x))}`))
    await refreshClips($)
  }
  const isTypedOn = d.edit !== sent && textOf(d.edit) !== text // while the save ran
  if (isDelete || (key === NEW && !isTypedOn)) {
    await forget($, key, d)
    return 'closed'
  }
  const edit: Edit = { path, raw: text!, base: saved.base, fields: d.edit.fields }
  if (key === NEW) { // what was typed on belongs to the prompt that now exists
    await forget($, key, d)
    const next: Draft = { edit, version: 0, rev: 0, isMarked: true }
    drafts.set(editKey(path), next)
    await keepDraft($, editKey(path), next)
    return 'closed'
  }
  d.edit = edit
  await keepDraft($, key, d)
  return 'saved'
}

async function forget($: EngineInterface, key: string, d: Draft): Promise<void> {
  await writeNow(d, async () => {
    if (d.version > 0) await $.store.delete(key, { ifVersion: d.version }).catch(x => $.ui.toast(clean(message(x))))
  })
  if (drafts.get(key) === d) drafts.delete(key)
}

// Mine over theirs: only the fields that were edited here, so what they changed in the others stays.
export async function takeMine($: EngineInterface, key: string, d: Draft): Promise<void> {
  const { theirs, edit } = d
  if (!theirs) return
  if (theirs.raw === null) return replace($, key, d, { ...edit, base: theirs.base })
  const was = fieldsOf(edit.path, edit.raw)
  const now = fieldsOf(edit.path, theirs.raw)
  const mine = edit.fields
  await replace($, key, d, {
    ...edit, raw: theirs.raw, base: theirs.base,
    fields: {
      name: slug(mine.name) === was.name ? now.name : mine.name,
      description: clean(mine.description) === was.description ? now.description : mine.description,
      body: mine.body.trim() === was.body ? now.body : mine.body,
    },
  })
}

// False when they deleted it, and there is nothing left to show.
export async function takeTheirs($: EngineInterface, key: string, d: Draft): Promise<boolean> {
  const { theirs, edit } = d
  if (!theirs) return true
  if (theirs.raw === null) {
    await forget($, key, d)
    return false
  }
  await replace($, key, d, { ...edit, raw: theirs.raw, base: theirs.base, fields: fieldsOf(edit.path, theirs.raw) })
  return true
}

// ---- Clippings ----

export type ClipBox = Kept & { text: string; saved: string; version: number; isStale?: boolean; isSeen?: boolean; isAsking?: boolean; isUnkept?: boolean }
const clipBoxes = new Map<string, ClipBox>()

export async function clipBox($: EngineInterface, id: string): Promise<ClipBox | undefined> {
  const held = clipBoxes.get(id)
  if (held) return held
  const clip = await getClip($, id)
  if (!clip) return undefined
  const box = clipBoxes.get(id) ?? { text: clip.text, saved: clip.text, version: clip.version }
  clipBoxes.set(id, box)
  return box
}

async function writeClip($: EngineInterface, id: string, b: ClipBox): Promise<void> {
  if (b.isStale || b.text === b.saved || !b.text.trim()) return // blank is not kept: the last text stays until Delete
  const text = b.text
  const r = await updateClip($, id, b.version, { text })
  b.isUnkept = 'error' in r
  if ('error' in r) return $.ui.toast(clean(r.error))
  if ('isStale' in r) {
    b.isStale = true
    return redraw($)
  }
  Object.assign(b, { saved: text, version: r.version })
  await refreshClips($)
}

export async function reopenClip($: EngineInterface, id: string): Promise<void> {
  const b = clipBoxes.get(id)
  if (b?.timer || b?.isUnkept) await saveClip($, id, b)
  await b?.busy
  if (b && (b.isUnkept || (b.isStale && !b.isSeen))) b.isAsking = false
  else clipBoxes.delete(id)
}
export function typedClip($: EngineInterface, id: string, b: ClipBox, text: string): void {
  b.text = text
  writeSoon($, b, () => writeClip($, id, b))
}
export function saveClip($: EngineInterface, id: string, b: ClipBox): Promise<void> {
  return writeNow(b, () => writeClip($, id, b))
}

export async function pinClip($: EngineInterface, id: string, b: ClipBox, isPinned: boolean): Promise<void> {
  await saveClip($, id, b)
  if (b.isStale) return
  const r = await updateClip($, id, b.version, { isPinned })
  if ('error' in r) return $.ui.toast(clean(r.error))
  if ('isStale' in r) b.isStale = true
  else b.version = r.version
  await refreshClips($)
  redraw($)
}

export async function deleteClip($: EngineInterface, id: string): Promise<void> {
  const b = clipBoxes.get(id)
  b?.timer?.cancel()
  await b?.busy
  clipBoxes.delete(id)
  if (!(await removeClip($, id, b?.version)) && (await getClip($, id))) $.ui.toast('Another session changed this clipping, so it was not deleted. Open it again to see it.')
  await refreshClips($)
}

export const clipOf = (id: string) => index.clips.find(c => c.id === id)

// The box for a new clipping. Sessions share its stored copy, and one that finds it changed keeps its own text in memory.
const CLIP = 'edit:clip'
export type NewClip = Kept & { text: string; version: number; rev: number; isTold?: boolean }
let newClip: NewClip | undefined

export async function newClipBox($: EngineInterface): Promise<NewClip> {
  if (newClip) return newClip
  const { value, version } = await $.store.get(CLIP, { isVersioned: true })
  return (newClip ??= { text: typeof value === 'string' ? value : '', version, rev: 0 })
}
async function writeNewClip($: EngineInterface, b: NewClip): Promise<void> {
  try {
    if (b.text) {
      let set = await $.store.set(CLIP, b.text, { ifVersion: b.version })
      if (!set.isSet && set.version === 0) set = await $.store.set(CLIP, b.text, { ifVersion: 0 }) // the other session has emptied its box since
      if (set.isSet) b.version = set.version
      else if (!b.isTold) $.ui.toast('Another session is using this box, so your text is not stored yet. Press Keep to store it.')
      b.isTold = !set.isSet
    } else if (b.version > 0 && (await $.store.delete(CLIP, { ifVersion: b.version })).isDeleted) b.version = 0
    if (!b.text) b.isTold = false
  } catch (x) { $.ui.toast(`Your text could not be kept: ${clean(message(x))}`) }
}
export function typedNewClip($: EngineInterface, b: NewClip, text: string): void {
  b.text = text
  writeSoon($, b, () => writeNewClip($, b))
}
// A new key empties the box: drawn again with the same value, it keeps what was typed (measured in Desktop).
export async function emptyNewClip($: EngineInterface, b: NewClip): Promise<void> {
  Object.assign(b, { text: '', rev: b.rev + 1 })
  await writeNow(b, () => writeNewClip($, b))
}
