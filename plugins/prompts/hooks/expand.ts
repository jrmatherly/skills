import type { PromptEntry } from './library'

// `lists` come in resolution order (clipping, library, snippetslab), each sorted; the first entry with a name wins.
export function merge(lists: PromptEntry[][]): { entries: PromptEntry[]; shadowed: PromptEntry[] } {
  const seen = new Set<string>()
  const entries: PromptEntry[] = []
  const shadowed: PromptEntry[] = []
  for (const entry of lists.flat()) {
    if (seen.has(entry.name)) shadowed.push(entry)
    else { seen.add(entry.name); entries.push(entry) }
  }
  return { entries, shadowed }
}

export const find = (entries: PromptEntry[], name: string): PromptEntry | undefined =>
  entries.find(e => e.name === name) ?? entries.find(e => e.aliases.includes(name))

// split/join, not replace, so `$&` in args stays literal
export const expand = (body: string, args: string): string =>
  body.includes('$ARGUMENTS') ? body.split('$ARGUMENTS').join(args) : args ? `${body}\n\n${args}` : body

const TRIGGER = /(^|\s);;([a-z0-9][a-z0-9-]*)/gi

export const findTriggers = (text: string): string[] =>
  [...new Set(Array.from(text.matchAll(TRIGGER), m => m[2]!))]

// A function replacer, so `$&` or `$1` in a body stays literal
export const replaceTriggers = (text: string, bodies: Map<string, string>): string =>
  text.replace(TRIGGER, (m, pre: string, name: string) => (bodies.has(name) ? pre + bodies.get(name) : m))
