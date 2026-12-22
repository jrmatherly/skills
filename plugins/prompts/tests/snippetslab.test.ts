import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { listSnippets, snippetBody } from '../hooks/snippetslab'

type Mcp = EngineInterface['mcp']
const text = (v: unknown) => ({ content: [{ type: 'text', text: JSON.stringify(v) }], isError: false })
const connected: Mcp['connect'] = async () => ({ isConnected: true, server: 'snippetslab' })
const refused: Mcp['connect'] = async () => ({ isConnected: false, reason: 'unlisted', message: 'not listed' }) as Awaited<ReturnType<Mcp['connect']>>

test("lists a folder's titles as entries", async () => {
  const calls: unknown[] = []
  const call = (async (server: string, tool: string, args?: Record<string, unknown>) => {
    calls.push([server, tool, args])
    // search_snippets answers { snippets: [{ uuid, title, ... }], totalCount } as one text block (measured)
    return text({ snippets: [{ uuid: 'U2', title: 'Zeta Review' }, { uuid: 'U1', title: 'Alpha Draft' }], totalCount: 2 })
  }) as Mcp['call']
  const r = await listSnippets({ mcp: { connect: connected, call } }, 'Prompts')
  expect(r).toEqual({ entries: [
    { name: 'alpha-draft', aliases: [], description: '', source: 'snippetslab', ref: 'U1' },
    { name: 'zeta-review', aliases: [], description: '', source: 'snippetslab', ref: 'U2' },
  ] })
  expect(calls).toEqual([['snippetslab', 'search_snippets', { folders: ['Prompts'], limit: 0 }]])
})

test('not connected is an error, not a throw', async () => {
  const call = (async () => { throw new Error('must not call') }) as Mcp['call']
  expect(await listSnippets({ mcp: { connect: refused, call } }, 'Prompts')).toEqual({ entries: [], error: 'not connected (unlisted)' })
  expect(await snippetBody({ mcp: { connect: refused, call } }, 'U1')).toEqual({ error: 'not connected (unlisted)' })
})

test('body joins fragment contents and asks for no size limit', async () => {
  let got: unknown
  const call = (async (_s: string, _t: string, args?: Record<string, unknown>) => {
    got = args
    // get_snippet answers { snippet: { fragments: [{ content, ... }], ... } } (measured)
    return text({ snippet: { uuid: 'U1', title: 'T', fragments: [{ content: 'one' }, { content: 'two' }] } })
  }) as Mcp['call']
  expect(await snippetBody({ mcp: { connect: connected, call } }, 'U1')).toEqual({ body: 'one\n\ntwo' })
  expect(got).toEqual({ snippet_uuid: 'U1', ignore_size_limit: true })
})

test('a tool error or a throw is reported, structuredContent is read first', async () => {
  const failing = (async () => ({ content: [{ type: 'text', text: 'boom' }], isError: true })) as Mcp['call']
  expect(await listSnippets({ mcp: { connect: connected, call: failing } }, 'P')).toEqual({ entries: [], error: 'boom' })
  const throwing = (async () => { throw new Error('gone') }) as Mcp['call']
  expect(await snippetBody({ mcp: { connect: connected, call: throwing } }, 'U1')).toEqual({ error: 'gone' })
  const structured = (async () => ({ content: [], isError: false, structuredContent: { snippets: [{ uuid: 'U', title: 'S' }] } })) as Mcp['call']
  expect((await listSnippets({ mcp: { connect: connected, call: structured } }, 'P')).entries.map(e => e.name)).toEqual(['s'])
})

test('a rejecting connect is an error, not a throw', async () => {
  const connect = (async () => { throw new Error('mcp down') }) as Mcp['connect']
  const call = (async () => { throw new Error('must not call') }) as Mcp['call']
  expect(await listSnippets({ mcp: { connect, call } }, 'Prompts')).toEqual({ entries: [], error: 'mcp down' })
  expect(await snippetBody({ mcp: { connect, call } }, 'U1')).toEqual({ error: 'mcp down' })
})

test('a snippet with no text, or no fragments list, is an error', async () => {
  for (const snippet of [{ fragments: [{ content: '  ' }, { content: '\n' }] }, { fragments: 'x' }, {}]) {
    const call = (async () => text({ snippet })) as Mcp['call']
    expect(await snippetBody({ mcp: { connect: connected, call } }, 'U1')).toEqual({ error: 'the snippet has no text' })
  }
})

test('a reply that is not JSON says so', async () => {
  const call = (async () => ({ content: [{ type: 'text', text: 'oops' }], isError: false })) as Mcp['call']
  expect(await listSnippets({ mcp: { connect: connected, call } }, 'P')).toEqual({ entries: [], error: 'search_snippets returned no JSON' })
})

test('a reply cut for length says so', async () => {
  const call = (async () => ({ content: [{ type: 'text', text: 'Error: result (108,822 characters across 1 line) exceeds maximum allowed tokens. Output has been saved to /x' }], isError: false })) as unknown as Mcp['call']
  expect(await listSnippets({ mcp: { connect: connected, call } }, 'Prompts')).toEqual({ entries: [], error: 'search_snippets answered with more text than Claude Code passes on' })
})
