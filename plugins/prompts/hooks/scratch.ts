import type { EngineInterface } from 'claude-code'
import { message, slug, type PromptEntry } from './library'

type Store = Pick<EngineInterface, 'store'>
const PREFIX = 'scratch:' // one key per entry, so a set or a delete is atomic
const MAX_BYTES = 64 * 1024

const entry = (name: string, body: string): PromptEntry => ({ name, aliases: [], description: '', source: 'scratch', body })

export async function listScratch($: Store): Promise<PromptEntry[]> {
  const keys = (await $.store.keys()).filter(k => k.startsWith(PREFIX)).sort()
  const bodies = await Promise.all(keys.map(k => $.store.get(k)))
  return keys.flatMap((k, i) => (typeof bodies[i] === 'string' ? [entry(k.slice(PREFIX.length), bodies[i] as string)] : []))
}

export async function saveScratch($: Store, name: string, body: string): Promise<(PromptEntry & { isReplaced: boolean }) | { error: string }> {
  const key = slug(name)
  if (!key) return { error: `"${name}" has no letters or digits to name it by.` }
  if (new TextEncoder().encode(body).length > MAX_BYTES) return { error: `"${key}" is over 64 KiB, so it was not saved.` }
  let isReplaced: boolean
  try {
    isReplaced = typeof (await $.store.get(PREFIX + key)) === 'string'
    await $.store.set(PREFIX + key, body)
  } catch (x) { return { error: `"${key}" was not saved: ${message(x)}` } } // e.g. the store's own size cap
  return { ...entry(key, body), isReplaced }
}

export async function removeScratch($: Store, name: string): Promise<boolean> {
  const key = PREFIX + slug(name)
  const { version } = await $.store.get(key, { isVersioned: true })
  return version > 0 && (await $.store.delete(key, { ifVersion: version })).isDeleted
}
