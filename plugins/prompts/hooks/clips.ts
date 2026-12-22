import type { EngineInterface } from 'claude-code'
import { clean, message, slug, type PromptEntry } from './library'

type Store = Pick<EngineInterface, 'store'>
// One store key per clipping, so a set or a delete is atomic. `version` is the store's, not part of the value.
export type Clip = { id: string; text: string; name?: string; project: string; createdAt: number; isPinned?: true; version: number }
export type Stale = { isStale: true }

const PREFIX = 'clip:'
const SCRATCH = 'scratch:' // where a named clipping was kept before clippings
const MAX_BYTES = 64 * 1024

const isTooLong = (text: string) => new TextEncoder().encode(text).length > MAX_BYTES
export const namedId = (name: string) => `named-${slug(name)}`

const refusal = (text: string): string | undefined =>
  !text.trim() ? 'There is no text to keep.' : isTooLong(text) ? 'The text is over 64 KiB, so it was not saved.' : undefined

const parse = (key: string, value: unknown, version: number): Clip | undefined => {
  const v = value as Partial<Clip> | null | undefined
  if (typeof v !== 'object' || v === null || typeof v.text !== 'string') return undefined
  return {
    id: key.slice(PREFIX.length),
    text: v.text,
    ...(typeof v.name === 'string' && { name: v.name }),
    project: typeof v.project === 'string' ? v.project : '',
    createdAt: typeof v.createdAt === 'number' ? v.createdAt : 0,
    ...(v.isPinned && { isPinned: true as const }),
    version,
  }
}
const stored = ({ id: _, version: __, ...value }: Clip) => value

export async function getClip($: Store, id: string): Promise<Clip | undefined> {
  const { value, version } = await $.store.get(PREFIX + id, { isVersioned: true })
  return parse(PREFIX + id, value, version)
}

export async function listClips($: Store): Promise<Clip[]> {
  const keys = (await $.store.keys()).filter(k => k.startsWith(PREFIX))
  const clips = await Promise.all(keys.map(k => getClip($, k.slice(PREFIX.length))))
  return clips.filter(c => c !== undefined)
    .sort((a, b) => Number(b.isPinned ?? false) - Number(a.isPinned ?? false) || b.createdAt - a.createdAt || (a.id < b.id ? -1 : 1))
}

export async function addClip($: Store, clip: Omit<Clip, 'id' | 'version'>): Promise<Clip | { error: string }> {
  const error = refusal(clip.text)
  if (error) return { error }
  const id = `${clip.createdAt}-${Math.random().toString(36).slice(2, 10)}`
  try {
    const { isSet, version } = await $.store.set(PREFIX + id, clip, { ifVersion: 0 })
    return isSet ? { ...clip, id, version } : { error: 'The clipping was not saved. Try again.' }
  } catch (x) { return { error: `The clipping was not saved: ${message(x)}` } } // e.g. the store's own size cap
}

export async function updateClip($: Store, id: string, version: number, patch: { text?: string; isPinned?: boolean }): Promise<Clip | { error: string } | Stale> {
  const error = patch.text === undefined ? undefined : refusal(patch.text)
  if (error) return { error }
  try {
    const now = await getClip($, id)
    if (!now || now.version !== version) return { isStale: true }
    const { isPinned, ...rest } = { ...now, ...patch }
    const next: Clip = { ...rest, ...(isPinned && { isPinned: true as const }) }
    const set = await $.store.set(PREFIX + id, stored(next), { ifVersion: version })
    return set.isSet ? { ...next, version: set.version } : { isStale: true }
  } catch (x) { return { error: `The clipping was not saved: ${message(x)}` } }
}

// With `at`, only while the clipping stands at that version.
export async function removeClip($: Store, id: string, at?: number): Promise<boolean> {
  const version = at ?? (await $.store.get(PREFIX + id, { isVersioned: true })).version
  return version > 0 && (await $.store.delete(PREFIX + id, { ifVersion: version })).isDeleted
}

// A name has one clipping, whichever session saves it: a second save replaces the first and keeps its pin.
export async function saveNamed($: Store, name: string, text: string, at: { project: string; createdAt: number }): Promise<{ name: string; isReplaced: boolean } | { error: string }> {
  const key = slug(name)
  if (!key) return { error: `"${name}" has no letters or digits to name it by.` }
  if (isTooLong(text)) return { error: `"${key}" is over 64 KiB, so it was not saved.` }
  try {
    const old = await getClip($, namedId(key))
    await $.store.set(PREFIX + namedId(key), { ...at, text, name: key, ...(old?.isPinned && { isPinned: true }) })
    return { name: key, isReplaced: old !== undefined }
  } catch (x) { return { error: `"${key}" was not saved: ${message(x)}` } }
}

// Each scratchpad prompt becomes a named clipping, and its old key goes only once its text is under a new one.
export async function migrateScratch($: Store, now: number): Promise<void> {
  for (const key of (await $.store.keys()).filter(k => k.startsWith(SCRATCH))) {
    const { value: text, version } = await $.store.get(key, { isVersioned: true })
    if (typeof text !== 'string') continue
    const name = key.slice(SCRATCH.length)
    const clip = { text, project: '', createdAt: now }
    const { isSet } = await $.store.set(PREFIX + namedId(name), { ...clip, name }, { ifVersion: 0 })
    let isKept = isSet || (await getClip($, namedId(name)))?.text === text
    // A name already taken by other text keeps both. The fixed id makes a second run write no second copy.
    for (const id of [`scratch-${name}`, `scratch-${name}-${now}`]) isKept ||= (await $.store.set(PREFIX + id, clip, { ifVersion: 0 })).isSet || (await getClip($, id))?.text === text
    if (isKept) await $.store.delete(key, { ifVersion: version })
  }
}

export const clipTitle = (text: string): string => clean(text.split('\n').find(l => clean(l)) ?? '').slice(0, 60)

export const asEntry = (clip: Clip): PromptEntry | undefined =>
  clip.name ? { name: clip.name, aliases: [], description: '', source: 'clipping', body: clip.text, ref: clip.id } : undefined
