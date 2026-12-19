import type { EngineInterface } from 'claude-code'
import { slug, type PromptEntry } from './library'

type Mcp = Pick<EngineInterface, 'mcp'>

// Connects, calls one tool, and returns its JSON result or why it failed; never throws.
async function callTool($: Mcp, tool: string, args: Record<string, unknown>): Promise<{ value: any } | { error: string }> {
  try {
    const c = await $.mcp.connect('snippetslab')
    if (!c.isConnected) return { error: `not connected (${c.reason})` }
    const r = await $.mcp.call(c.server, tool, args)
    const first = r.content[0]
    const text = (first?.type === 'text' && first.text) || ''
    if (r.isError) return { error: text || `${tool} failed` }
    return { value: r.structuredContent ?? JSON.parse(text) }
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) }
  }
}

export async function listSnippets($: Mcp, folder: string): Promise<{ entries: PromptEntry[]; error?: string }> {
  const r = await callTool($, 'search_snippets', { folders: [folder], limit: 0 })
  if ('error' in r) return { entries: [], error: r.error }
  const snippets: { uuid: string; title: string }[] = r.value?.snippets ?? []
  const entries = snippets.filter(s => typeof s?.title === 'string' && typeof s.uuid === 'string')
    .sort((a, b) => (a.title < b.title ? -1 : a.title > b.title ? 1 : 0))
    .map((s): PromptEntry => ({ name: slug(s.title), aliases: [], description: '', source: 'snippetslab', ref: s.uuid }))
    .filter(e => e.name)
  return { entries }
}

export async function snippetBody($: Mcp, uuid: string): Promise<{ body: string } | { error: string }> {
  const r = await callTool($, 'get_snippet', { snippet_uuid: uuid, ignore_size_limit: true })
  if ('error' in r) return r
  const fragments: { content: string }[] = r.value?.snippet?.fragments ?? []
  return { body: fragments.map(f => f.content).join('\n\n').trim() }
}
