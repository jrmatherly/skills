import type { EngineInterface } from 'claude-code'
import type { PromptEntry } from './library'

type Store = Pick<EngineInterface, 'store'>
const PREFIX = 'use:' // one key per prompt name

export async function countUse($: Store, name: string): Promise<void> {
  // A miss is another session counting the same prompt; a count lost after three is no harm.
  for (let tries = 0; tries < 3; tries++) {
    const { value, version } = await $.store.get(PREFIX + name, { isVersioned: true })
    if ((await $.store.set(PREFIX + name, (typeof value === 'number' ? value : 0) + 1, { ifVersion: version })).isSet) return
  }
}

export async function useCounts($: Store): Promise<Map<string, number>> {
  const keys = (await $.store.keys()).filter(k => k.startsWith(PREFIX))
  const values = await Promise.all(keys.map(k => $.store.get(k)))
  return new Map(keys.flatMap((k, i) => (typeof values[i] === 'number' ? [[k.slice(PREFIX.length), values[i] as number] as const] : [])))
}

export const byUse = (counts: Map<string, number>) => (a: PromptEntry, b: PromptEntry): number =>
  (counts.get(b.name) ?? 0) - (counts.get(a.name) ?? 0) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)

export async function mostUsed($: Store, entries: PromptEntry[], n: number): Promise<PromptEntry[]> {
  const counts = await useCounts($)
  return entries.filter(e => counts.has(e.name)).sort(byUse(counts)).slice(0, n)
}
