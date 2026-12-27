import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On, RenderPropsOf, SessionUsage } from 'claude-code'

const BAND: RenderPropsOf['AbovePrompt'] = { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 160, scroll: { offset: 0, bodyRows: 10 }, view: {} }
const COMMANDS = ['simplify', 'code-review', 'remember:remember', 'ponytail:ponytail']
const USAGE: SessionUsage = {
  startedAt: 0,
  context: { tokens: 76000, window: 200000, percent: 38 },
  rateLimits: [{ kind: 'five_hour', percentUsed: 12, resetsAt: '2026-10-22T15:40:00Z' }, { kind: 'seven_day', percentUsed: 60 }],
  cost: { usd: 0.42 },
}
type World = { commandFails?: boolean; surfaces?: ('terminal' | 'desktop')[]; commands?: string[]; usage?: SessionUsage; spawned?: { model: string; agentId: string }[]; hasPackage?: boolean; scripts?: string; details?: boolean; board?: boolean; memory?: string; daemonDown?: boolean; daemonHangs?: boolean; dashboardRefusals?: number; dashboardHangs?: boolean; dashboardOther?: boolean; usageDown?: boolean; storeDown?: boolean; listDown?: boolean; unreadable?: string; existsFails?: boolean; whileReading?: () => Promise<void> }
function world(on: On, w: World = {}) {
  const ran: unknown[] = []
  const toasts: string[] = []
  const fetched: string[] = []
  const spawned = [...(w.spawned ?? [])]
  const files: Record<string, string> = { '/home/u/.claude/.ponytail-active': 'full\n' }
  if (w.hasPackage !== false) files['/home/u/package.json'] = w.scripts ?? '{"scripts":{"check":"x"}}'
  if (w.board) files['/home/u/.config/ponytail/band/board.html'] = '<html>'
  if (w.memory) {
    files['/home/u/.hindsight/coding-agent.json'] = w.memory
    files['/home/u/.hindsight/profiles/coding-agent.ui.port'] = '29001\n'
  }
  mock.env(on, { HOME: '/home/u' })
  const saved = new Map<string, unknown>(w.details ? [['details', true]] : [])
  on('store.get', ($, e) => (w.storeDown ? ({ deny: 'refused' } as never) : { value: saved.get(e.key) }))
  on('store.set', ($, e) => { saved.set(e.key, e.value); return { value: undefined } })
  // The step module's session.start and SessionStart hooks run first and need these
  on('session.id', () => ({ value: 'S1' }))
  on('tool.register', ($, e) => ({ value: { tool: 'mcp__jstack__' + e.name } }))
  on('session.start', () => ({ cwd: '/home/u' }))
  on('session.surfaces', () => ({ value: w.surfaces ?? ['terminal', 'desktop'] }))
  on('session.cwd', () => ({ value: '/home/u' }))
  on('classic.SessionStart', () => ({}))
  on('command.list', () => w.listDown ? ({ deny: 'refused' } as never) : ({ value: (w.commands ?? COMMANDS).map(name => ({ name, description: '', source: 'plugin' }) as never) }))
  on('command.run', ($, e) => { if (w.commandFails) throw new Error('gone'); ran.push({ command: e.command, args: e.args }); return { text: '' } })
  on('session.usage', async () => { const value = w.usage ?? USAGE; await w.whileReading?.(); return w.usageDown ? ({ deny: 'refused' } as never) : { value } })
  on('fs.read', ($, e) => (e.path in files && e.path !== w.unreadable ? { value: files[e.path]! } : ({ deny: 'missing' } as never)))
  on('fs.exists', ($, e) => (w.existsFails && e.path === w.unreadable ? ({ deny: 'refused' } as never) : { value: e.path in files }))
  on('agent.spawn', () => ({ ...(spawned.shift() ?? { model: 'opus' }) }))
  on('turn.complete', () => ({ text: '' }))
  on('turn.step', async function* ($, e) { yield CHUNK as never; return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn', usage: USAGE_1 } as never })
  on('ui.toast', ($, e) => { toasts.push(e.text); return { value: undefined } })
  const daemon: { down: boolean; whileLocal?: () => Promise<void>; isReplaced?: boolean; whileAsleep?: () => Promise<void> } = { down: w.daemonDown ?? false }
  let refusals = w.dashboardRefusals ?? 0
  on('http.fetch', async ($, e) => { fetched.push(e.url); if (daemon.isReplaced) return new Promise<never>(() => {}); if (e.url.startsWith('http://127.0.0.1')) await daemon.whileLocal?.(); if (e.url.endsWith('/api/health')) { if (w.dashboardHangs) return new Promise<never>(() => {}); if (refusals-- > 0) return { deny: 'refused' } as never; if (w.dashboardOther) return { value: { status: 404, ok: false, headers: {}, text: '' } } } if (w.daemonHangs) return new Promise<never>(() => {}); return daemon.down ? ({ deny: 'refused' } as never) : { value: { status: 200, ok: true, headers: {}, text: '{}' } } })
  // The probes' waits; every other wait is the clock's below
  on('clock.sleep', { ms: [1000, 2000] }, async () => { await daemon.whileAsleep?.(); return (daemon.isReplaced ? ({ deny: 'the draw was replaced' } as never) : daemon.whileLocal ? new Promise<never>(() => {}) : { value: undefined }) })
  const draws = { count: 0 }
  on('ui.render', () => { draws.count++; return { type: 'Text', props: {}, children: ['below'] } })
  const clock = mock.clock(on)
  return { ran, toasts, saved, files, fetched, daemon, clock, draws }
}

const start = ($: Engine) => $.session.start({ surface: 'terminal', isInteractive: true, cwd: '/home/u' })
const USAGE_1 = { model: 'claude-opus-5-5', input_tokens: 1000, output_tokens: 200, cache_read_input_tokens: 3000, cache_creation_input_tokens: 0 }
const CHUNK = { kind: 'text', index: 0, text: 'hi' }
// One model request, as the engine streams it; answers the chunks that came through
async function step($: Engine, extra: Record<string, unknown> = {}): Promise<unknown[]> {
  const chunks: unknown[] = []
  for await (const chunk of $.turn.step({ turnId: 't1', index: 0, model: 'claude-opus-5-5', messageCount: 1, ...extra } as never)) chunks.push(chunk)
  return chunks
}
const complete = ($: Engine, extra: Record<string, unknown> = {}) =>
  $.turn.complete({ answer: '', durationMs: 65000, isAborted: false, reason: 'answer', turnId: 't1', usage: USAGE_1, ...extra } as never)
async function turn($: Engine, extra: Record<string, unknown> = {}): Promise<void> {
  await step($, 'agentId' in extra ? { agentId: extra.agentId } : {})
  await complete($, extra)
}
const spawn = ($: Engine, subagentType = 'Explore') => $.agent.spawn({ subagentType, description: 'look', prompt: 'look', tool_use_id: 'tu', background: true, fork: false, parentModel: 'opus' } as never)
const mount = ($: Engine, surface: 'terminal' | 'desktop' = 'terminal', props = BAND) =>
  $.ui.mount({ plugin: 'jstack', surface, component: 'AbovePrompt', props })

type Node = { props: Record<string, unknown>; children: unknown[] }
// A tile's lines (caption, value, optional sub) as drawn, in order
async function tile(ui: { find: (q: { key: string }) => Promise<{ children: unknown[] } | undefined> }, name: string) {
  const lines = ((await ui.find({ key: `tile-${name}` }))?.children ?? []) as Node[]
  return { text: lines.map(l => l.children.join('')), props: lines.map(l => l.props) }
}
const PASS = { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false }
// The Memory button's text and its Text props
async function memoryButton(ui: { find: (q: { key: string }) => Promise<{ children: unknown[] } | undefined> }) {
  const label = ((await ui.find({ key: 'memory' }))?.children ?? [])[0] as Node | undefined
  return label ? { text: label.children.join(''), props: label.props } : undefined
}

test('collapsed by default: context, the two menus and More, no metrics', async ($, on) => {
  world(on)
  await start($)
  await turn($)
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await mount($, surface)
    const context = await ui.find({ type: 'Text', text: 'context 38%' })
    if (surface === 'terminal') expect(context?.props.color).toBe('success')
    else expect(context).toBeUndefined()
    expect(await ui.find({ type: 'Text', text: /^cost/ })).toBeUndefined()
    if (surface === 'terminal') {
      expect((await ui.find({ key: 'level' }))?.props.value).toBe('full')
      const options = (await ui.find({ key: 'actions' }))?.props.options as { label: string }[]
      expect(options.map(o => o.label)).toEqual(['…', 'Simplify', 'Review', 'Remember', 'Board', 'Check'])
    } else {
      expect((await ui.find({ key: 'level' }))?.props.label).toBe('Level: full')
      expect((await ui.find({ key: 'actions' }))?.props.label).toBe('Actions')
    }
    expect((await ui.find({ key: 'details' }))?.props.label).toBe('More')
    expect(await ui.find({ type: 'Text', text: 'below' })).toBeDefined()
    await ui.unmount()
  }
})
test('More draws the metrics row, flips to Less and persists', async ($, on) => {
  const { saved } = world(on)
  await start($)
  await turn($)
  const ui = await mount($)
  await ui.press({ key: 'details' })
  const cost = await tile(ui, 'cost')
  expect(cost.text).toEqual(['cost', '$0.42'])
  expect(cost.props[0]?.dimColor).toBe(true)
  expect(cost.props[1]?.weight).toBe('semibold')
  expect((await tile(ui, 'tokens')).text).toEqual(['tokens', '1.0k in · 200 out', '3.0k cached'])
  expect((await tile(ui, 'turns')).text).toEqual(['turns', '1'])
  expect((await tile(ui, 'time')).text).toEqual(['agent time', '1m 5s'])
  const [label, value, sub] = (await tile(ui, 'limit-five_hour')).text
  expect([label, value]).toEqual(['5h quota', '12%'])
  expect(sub).toMatch(/^resets \d{1,2}:\d{2} [AP]M$/)
  expect((await tile(ui, 'limit-seven_day')).text).toEqual(['7d quota', '60%'])
  expect((await ui.find({ key: 'details' }))?.props.label).toBe('Less')
  expect(saved.get('details')).toBe(true)
  await ui.unmount()
})
test('a stored details: true starts expanded', async ($, on) => {
  world(on, { details: true })
  await start($)
  await turn($)
  const ui = await mount($)
  expect(await ui.find({ type: 'Text', text: '$0.42' })).toBeDefined()
  expect((await ui.find({ key: 'details' }))?.props.label).toBe('Less')
})
test('context is warning from 60, error from 85, and n/a dim before a reading', async ($, on) => {
  const usage = { ...USAGE, context: { window: 200000 } as SessionUsage['context'] }
  world(on, { usage })
  await start($)
  let ui = await mount($)
  expect((await ui.find({ type: 'Text', text: 'context n/a' }))?.props.dimColor).toBe(true)
  await ui.unmount()
  for (const [percent, color] of [[70, 'warning'], [90, 'error']] as const) {
    usage.context = { window: 200000, percent }
    await turn($)
    ui = await mount($)
    expect((await ui.find({ type: 'Text', text: `context ${percent}%` }))?.props.color).toBe(color)
    await ui.unmount()
  }
})
test('a limit at 96% draws in the error colour, 85% in warning', async ($, on) => {
  world(on, { details: true, usage: { ...USAGE, rateLimits: [{ kind: 'five_hour', percentUsed: 96 }, { kind: 'seven_day', percentUsed: 85 }] } })
  await start($)
  await turn($)
  const ui = await mount($)
  expect((await ui.find({ type: 'Text', text: '96%' }))?.props.color).toBe('error')
  expect((await ui.find({ type: 'Text', text: '85%' }))?.props.color).toBe('warning')
})
test('the Level menu runs Ponytail and the Actions menu runs its pick', async ($, on) => {
  const { ran } = world(on)
  let checks = 0
  on('process.run', () => { checks++; return { value: PASS } })
  await start($)
  const ui = await mount($)
  await ui.select({ key: 'level', value: 'lite' })
  await ui.select({ key: 'actions', value: 'simplify' })
  await ui.select({ key: 'actions', value: '' })
  await ui.select({ key: 'actions', value: 'check' })
  expect(ran).toEqual([{ command: 'ponytail:ponytail', args: 'lite' }, { command: 'simplify', args: '' }])
  expect(checks).toBe(1)
})
test('Check toasts the tail of a failure and a pass', async ($, on) => {
  const { toasts } = world(on)
  const results = [{ ...PASS, exitCode: 1, stdout: 'boom\n', stderr: 'ELIFECYCLE Command failed' }, PASS]
  on('process.run', () => ({ value: results.shift()! }))
  await start($)
  const ui = await mount($)
  await ui.select({ key: 'actions', value: 'check' })
  await ui.select({ key: 'actions', value: 'check' })
  expect(toasts).toEqual(['pnpm check failed: boom', 'pnpm check passed'])
})
test("Board opens Ponytail's board page and toasts a failed open", async ($, on) => {
  const { toasts } = world(on, { board: true })
  const opened: unknown[] = []
  const results = [PASS, { ...PASS, exitCode: 1, stderr: 'no such file\n' }]
  on('process.run', ($, e) => { opened.push(e.argv); return { value: results.shift()! } })
  await start($)
  const ui = await mount($)
  await ui.select({ key: 'actions', value: 'board' })
  await ui.select({ key: 'actions', value: 'board' })
  const board = '/home/u/.config/ponytail/band/board.html'
  expect(opened).toEqual([['open', board], ['open', board]])
  expect(toasts).toEqual(['could not open the board: no such file'])
})
test('Board without a board page toasts instead of opening', async ($, on) => {
  const { toasts } = world(on)
  const opened: unknown[] = []
  on('process.run', ($, e) => { opened.push(e.argv); return { value: PASS } })
  await start($)
  const ui = await mount($)
  await ui.select({ key: 'actions', value: 'board' })
  expect(opened).toEqual([])
  expect(toasts).toEqual(['Ponytail has not built the board yet; it writes it after the first turn'])
})
const MEMORY = '{"optInOnly":true,"optInPaths":["~"],"embedVersion":"1.1.0"}'
test('Memory is its own button: it shows the state, starts the Hindsight dashboard, opens its recorded port, and toasts a failed start', async ($, on) => {
  const { toasts, fetched } = world(on, { memory: MEMORY })
  const argv: unknown[] = []
  const results = [PASS, PASS, { ...PASS, exitCode: 1, stderr: 'uv: no such tool\n' }]
  on('process.run', ($, e) => { argv.push(e.argv); return { value: results.shift()! } })
  await start($)
  await turn($)
  const ui = await mount($)
  const options = (await ui.find({ key: 'actions' }))?.props.options as { label: string }[]
  expect(options.map(o => o.label)).toEqual(['…', 'Simplify', 'Review', 'Remember', 'Board', 'Check'])
  const memory = await memoryButton(ui)
  expect(memory?.text).toBe('Memory · on')
  expect(memory?.props.color).toBe('success')
  expect(fetched).toEqual(['http://127.0.0.1:9077/health'])
  await ui.press({ key: 'memory' })
  await ui.press({ key: 'memory' })
  const startUi = ['uvx', 'hindsight-embed@1.1.0', '-p', 'coding-agent', 'ui', 'start', '--hostname', '127.0.0.1']
  expect(argv).toEqual([startUi, ['open', 'http://localhost:29001'], startUi])
  expect(toasts).toEqual(['starting the memory dashboard…', 'starting the memory dashboard…', 'could not start the memory dashboard: uv: no such tool'])
  await ui.press({ key: 'details' })
  expect(await ui.find({ key: 'tile-memory' })).toBeUndefined()
})
// What hindsight-embed leaves on stderr when its own 30 s wait for the dashboard runs out: Rich's last progress frame, then the
// failure panel. The port file is 29001; the panel names the port the embed tried
const TIMED_OUT = { ...PASS, exitCode: 1, stderr: "╭─ Starting UI (coding-agent @ :29002) ─╮\n│  Starting UI for profile 'coding-agent'...  │\n│  ⏳ Waiting for UI... (29s elapsed)          │\n╰──────────────────────────────────╯\n╭─ ✗ UI Failed (Timeout) (:29002) ─╮\n│                                  │\n│  UI failed to start (timeout)    │\n│                                  │\n│  See full log: /home/u/ui.log    │\n│                                  │\n╰──────────────────────────────────╯\n" }
test('a start that times out while the dashboard is still installing waits for the page on the port the embed tried, then opens it', async ($, on) => {
  const { toasts, fetched } = world(on, { memory: MEMORY, dashboardRefusals: 3 })
  const argv: unknown[] = []
  on('process.run', ($, e) => { argv.push(e.argv); return { value: argv.length === 1 ? TIMED_OUT : PASS } })
  await start($)
  const ui = await mount($)
  await ui.press({ key: 'memory' })
  expect(argv[1]).toEqual(['open', 'http://localhost:29002'])
  expect(fetched.filter(u => u === 'http://127.0.0.1:29002/api/health').length).toBe(4)
  expect(toasts).toEqual(['starting the memory dashboard…', 'the dashboard has not answered yet, waiting up to 90 s more…'])
})
test('a start that times out and never answers toasts the failure panel alone, without its borders', async ($, on) => {
  const { toasts } = world(on, { memory: MEMORY, dashboardRefusals: Infinity })
  const argv: unknown[] = []
  on('process.run', ($, e) => { argv.push(e.argv); return { value: TIMED_OUT } })
  await start($)
  const ui = await mount($)
  await ui.press({ key: 'memory' })
  expect(argv.length).toBe(1)
  expect(toasts.at(-1)).toBe('could not start the memory dashboard: ✗ UI Failed (Timeout) (:29002) UI failed to start (timeout) See full log: /home/u/ui.log')
})
test('a dashboard port that accepts but never answers does not hold the button', async ($, on) => {
  const { toasts } = world(on, { memory: MEMORY, dashboardHangs: true })
  on('process.run', () => ({ value: TIMED_OUT }))
  await start($)
  const ui = await mount($)
  await ui.press({ key: 'memory' })
  await ui.press({ key: 'memory' })
  expect(toasts.filter(t => t.startsWith('could not start the memory dashboard')).length).toBe(2)
})
test('another process answering on the dashboard port is not taken for the dashboard', async ($, on) => {
  const { toasts } = world(on, { memory: MEMORY, dashboardOther: true })
  const argv: unknown[] = []
  on('process.run', ($, e) => { argv.push(e.argv); return { value: TIMED_OUT } })
  await start($)
  const ui = await mount($)
  await ui.press({ key: 'memory' })
  expect(argv.length).toBe(1)
  expect(toasts.at(-1)).toBe('could not start the memory dashboard: ✗ UI Failed (Timeout) (:29002) UI failed to start (timeout) See full log: /home/u/ui.log')
})
test('a failed start toasts the panel the CLI prints on stdout past installer noise on stderr, and the exit code when it says nothing', async ($, on) => {
  const { toasts } = world(on, { memory: MEMORY })
  const results = [{ ...PASS, exitCode: 1, stderr: 'Installed 3 packages in 12ms\n', stdout: '╭─ ✗ Error ─╮\n│ Failed to start daemon (required for UI) │\n╰───────────╯\n' }, { ...PASS, exitCode: 137 }]
  on('process.run', () => ({ value: results.shift()! }))
  await start($)
  const ui = await mount($)
  await ui.press({ key: 'memory' })
  await ui.press({ key: 'memory' })
  expect(toasts.filter(t => t.startsWith('could not'))).toEqual(['could not start the memory dashboard: ✗ Error Failed to start daemon (required for UI)', 'could not start the memory dashboard: exit 137, no output'])
})
test('a failed start that is not the dashboard wait toasts at once, even when it says timeout', async ($, on) => {
  const { toasts, fetched } = world(on, { memory: MEMORY })
  on('process.run', () => ({ value: { ...PASS, exitCode: 1, stderr: '╭─ ✗ Daemon Failed (Timeout) (:9077) ─╮\n│  Daemon failed to start (timeout)  │\n╰────────────────────────────────────╯\n' } }))
  await start($)
  const ui = await mount($)
  const probes = fetched.length
  await ui.press({ key: 'memory' })
  expect(fetched.length).toBe(probes)
  expect(toasts).toEqual(['starting the memory dashboard…', 'could not start the memory dashboard: ✗ Daemon Failed (Timeout) (:9077) Daemon failed to start (timeout)'])
})
test('the daemon probe is cached across draws and cleared when the button starts the daemon', async ($, on) => {
  const { fetched } = world(on, { memory: MEMORY })
  on('process.run', () => ({ value: PASS }))
  await start($)
  const ui = await mount($)
  await ui.unmount()
  await mount($)
  expect(fetched.length).toBe(1)
  await (await mount($)).press({ key: 'memory' })
  await mount($)
  expect(fetched.length).toBe(2)
})
test('Memory says down when the daemon does not answer, on the configured port, and relabels on the same band after a press brings it up', async ($, on) => {
  const { fetched, daemon } = world(on, { memory: '{"apiPort":9100}', daemonDown: true })
  on('process.run', () => ({ value: PASS }))
  await start($)
  const ui = await mount($)
  const memory = await memoryButton(ui)
  expect(memory?.text).toBe('Memory · down')
  expect(memory?.props.color).toBe('warning')
  expect(fetched).toEqual(['http://127.0.0.1:9100/health'])
  daemon.down = false
  await ui.press({ key: 'memory' })
  expect((await memoryButton(ui))?.text).toBe('Memory · on')
  expect(fetched.length).toBe(2)
})
const REMOTE = '{"serverMode":"self-hosted","apiUrl":"https://memory.example.com","apiToken":"secret","apiPort":9100}'
test('a self-hosted server that answers shows on, and a press runs no process', async ($, on) => {
  const { toasts, fetched } = world(on, { memory: REMOTE })
  const argv: unknown[] = []
  on('process.run', ($, e) => { argv.push(e.argv); return { value: PASS } })
  await start($)
  const ui = await mount($)
  expect((await memoryButton(ui))?.text).toBe('Memory · on')
  await ui.press({ key: 'memory' })
  expect(argv).toEqual([])
  expect(toasts).toEqual(['memory is set to a self-hosted server; the band cannot start it or open its dashboard'])
  expect(fetched).toEqual(['https://memory.example.com/health'])
})
test('a trailing slash in apiUrl still reaches the server\'s /health', async ($, on) => {
  const { fetched } = world(on, { memory: REMOTE.replace('example.com', 'example.com/') })
  await start($)
  expect((await memoryButton(await mount($)))?.text).toBe('Memory · on')
  expect(fetched).toEqual(['https://memory.example.com/health'])
})
test('a self-hosted server that does not answer shows down, and a press still runs no process', async ($, on) => {
  const { fetched } = world(on, { memory: REMOTE, daemonDown: true })
  const argv: unknown[] = []
  on('process.run', ($, e) => { argv.push(e.argv); return { value: PASS } })
  await start($)
  const ui = await mount($)
  expect((await memoryButton(ui))?.text).toBe('Memory · down')
  await ui.press({ key: 'memory' })
  expect(argv).toEqual([])
  expect(fetched.every(u => u === 'https://memory.example.com/health')).toBe(true)
})
test('switching the config to a self-hosted server probes it instead of reusing the local answer', async ($, on) => {
  const { files, fetched, daemon } = world(on, { memory: MEMORY })
  await start($)
  const ui = await mount($)
  expect((await memoryButton(ui))?.text).toBe('Memory · on')
  await ui.unmount()
  files['/home/u/.hindsight/coding-agent.json'] = REMOTE
  daemon.down = true
  expect((await memoryButton(await mount($)))?.text).toBe('Memory · down')
  expect(fetched).toEqual(['http://127.0.0.1:9077/health', 'https://memory.example.com/health'])
})
test('a switch to a self-hosted server while the local probe is pending still probes the server', async ($, on) => {
  const { files, fetched, daemon } = world(on, { memory: MEMORY })
  await start($)
  daemon.whileLocal = async () => {
    files['/home/u/.hindsight/coding-agent.json'] = REMOTE
    await mount($)
  }
  await mount($)
  // The late local answer must not have replaced the server's
  expect((await memoryButton(await mount($)))?.text).toBe('Memory · on')
  expect(fetched).toEqual(['http://127.0.0.1:9077/health', 'https://memory.example.com/health'])
})
test('a probe that never answers still draws the band, as down', async ($, on) => {
  world(on, { memory: MEMORY, daemonHangs: true })
  await start($)
  const ui = await mount($)
  expect((await memoryButton(ui))?.text).toBe('Memory · down')
  expect((await ui.find({ key: 'details' }))?.props.label).toBe('More')
})
test('a draw whose calls are refused, as when the engine replaces it, does not take the band away from the next one', async ($, on) => {
  const { daemon } = world(on, { memory: MEMORY })
  await start($)
  daemon.isReplaced = true
  expect((await (await mount($)).find({ key: 'details' }))?.props.label).toBe('More')
  daemon.isReplaced = false
  expect((await (await mount($)).find({ key: 'details' }))?.props.label).toBe('More')
})
test('draws that overlap while the daemon hangs still cache the answer', async ($, on) => {
  const { fetched, daemon } = world(on, { memory: MEMORY, daemonHangs: true })
  await start($)
  // The first draw's wait ends only after a second draw, still waiting, has started its own probe
  daemon.whileAsleep = async () => {
    daemon.whileAsleep = () => new Promise<never>(() => {})
    mount($).catch(() => undefined)
    while (fetched.length < 2) await Promise.resolve()
  }
  await mount($)
  expect((await memoryButton(await mount($)))?.text).toBe('Memory · down')
  expect(fetched.length).toBe(2)
})
test('Memory follows the config at click time: a local embed checkout and profile, the default port when none is recorded, and the kill switch', async ($, on) => {
  const { toasts, files } = world(on, { memory: '{"embedPackagePath":"/src/embed","daemonProfile":"lab","apiPort":9100}', details: true })
  const argv: unknown[] = []
  on('process.run', ($, e) => { argv.push(e.argv); return { value: PASS } })
  await start($)
  await turn($)
  const ui = await mount($)
  await ui.press({ key: 'memory' })
  expect(argv).toEqual([['uv', 'run', '--directory', '/src/embed', 'hindsight-embed', '-p', 'lab', 'ui', 'start', '--hostname', '127.0.0.1'], ['open', 'http://localhost:19100']])
  expect((await memoryButton(ui))?.text).toBe('Memory · on')
  await ui.unmount()
  files['/home/u/.hindsight/coding-agent.json'] = '{"disabled":true}'
  const off = await mount($)
  await off.press({ key: 'memory' })
  expect(argv.length).toBe(2)
  expect(toasts).toEqual(['starting the memory dashboard…', 'memory is off; `hindsight-memory on` first'])
  const memory = await memoryButton(off)
  expect(memory?.text).toBe('Memory · off')
  expect(memory?.props.dimColor).toBe(true)
  await off.unmount()
  files['/home/u/.hindsight/coding-agent.json'] = '{nope'
  expect((await memoryButton(await mount($)))?.text).toBe('Memory · n/a')
  files['/home/u/.hindsight/coding-agent.json'] = '[]'
  expect((await memoryButton(await mount($)))?.text).toBe('Memory · n/a')
})
test('a port file that is not a number falls back to the default port', async ($, on) => {
  const { files } = world(on, { memory: MEMORY })
  files['/home/u/.hindsight/profiles/coding-agent.ui.port'] = 'abc\n'
  const argv: unknown[] = []
  on('process.run', ($, e) => { argv.push(e.argv); return { value: PASS } })
  await start($)
  const ui = await mount($)
  await ui.press({ key: 'memory' })
  expect(argv[1]).toEqual(['open', 'http://localhost:19077'])
})
test('without a Hindsight config there is no Memory button and no probe', async ($, on) => {
  const { fetched } = world(on, { details: true })
  await start($)
  await turn($)
  const ui = await mount($)
  expect(await ui.find({ key: 'memory' })).toBeUndefined()
  expect(fetched).toEqual([])
})
test('a command missing from command.list leaves its action out', async ($, on) => {
  world(on, { commands: ['code-review'] })
  await start($)
  const ui = await mount($)
  const options = (await ui.find({ key: 'actions' }))?.props.options as { label: string }[]
  expect(options.map(o => o.label)).toEqual(['…', 'Review', 'Check'])
  expect(await ui.find({ key: 'level' })).toBeUndefined()
})
test('with nothing to act on there is no Actions menu', async ($, on) => {
  world(on, { commands: [], hasPackage: false })
  await start($)
  const ui = await mount($)
  expect(await ui.find({ key: 'actions' })).toBeUndefined()
  expect(await ui.find({ key: 'details' })).toBeDefined()
})
test('a package.json with other scripts but no check offers no Check', async ($, on) => {
  world(on, { scripts: '{"scripts":{"test":"x"}}' })
  await start($)
  const ui = await mount($)
  const options = (await ui.find({ key: 'actions' }))?.props.options as { label: string }[]
  expect(options.map(o => o.label)).toEqual(['…', 'Simplify', 'Review', 'Remember', 'Board'])
})
test('the agents row summarises, then lists type and model family and persists', async ($, on) => {
  const { saved } = world(on, { spawned: [{ model: 'us.anthropic.claude-opus-5-5-v1', agentId: 'a1' }, { model: 'sonnet', agentId: 'a2' }] })
  await start($)
  await spawn($)
  await spawn($)
  const ui = await mount($)
  expect((await ui.find({ type: 'Text', text: /^agents/ }))?.text).toBe('agents · 2 running · 0 done')
  expect(await ui.find({ type: 'Text', text: 'Explore · opus' })).toBeUndefined()
  expect((await ui.find({ key: 'agents' }))?.props.label).toBe('▸')
  await ui.press({ key: 'agents' })
  expect(await ui.find({ type: 'Text', text: 'Explore · opus' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: 'Explore · sonnet' })).toBeDefined()
  expect((await ui.find({ key: 'agents' }))?.props.label).toBe('▾')
  expect(saved.get('agentsOpen')).toBe(true)
})
test('a finished agent counts as done once, and a resume is not a new run', async ($, on) => {
  world(on, { spawned: [{ model: 'claude-opus-5-5', agentId: 'a1' }, { model: 'sonnet', agentId: 'a2' }, { model: 'claude-opus-5-5', agentId: 'a1' }] })
  await start($)
  await spawn($)
  await spawn($)
  await turn($, { agentId: 'a1' })
  await turn($, { agentId: 'a1' })
  await $.agent.spawn({ subagentType: 'Explore', description: 'again', prompt: 'more', tool_use_id: 'tu', background: true, fork: false, parentModel: 'opus', resume: { agentId: 'a1' } } as never)
  await turn($, { agentId: 'a1' })
  const ui = await mount($)
  expect((await ui.find({ type: 'Text', text: /^agents/ }))?.text).toBe('agents · 1 running · 1 done')
})
test('the band yields to a survey', async ($, on) => {
  world(on, { details: true })
  await start($)
  await turn($)
  const ui = await mount($, 'terminal', { ...BAND, hasSurvey: true })
  expect(await ui.find({ type: 'Text', text: /cost|context/ })).toBeUndefined()
  expect(await ui.find({ key: 'details' })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: 'below' })).toBeDefined()
})
test('a /clear restarts the counters and keeps the menus and the details choice', async ($, on) => {
  world(on, { details: true, usage: { startedAt: 0, context: { window: 200000 }, rateLimits: [] } })
  await start($)
  await turn($)
  await $.classic.SessionStart({ source: 'clear' })
  let ui = await mount($)
  expect(await ui.find({ type: 'Text', text: /^turns/ })).toBeUndefined()
  expect(await ui.find({ key: 'actions' })).toBeDefined()
  await ui.unmount()
  await turn($)
  ui = await mount($)
  expect((await tile(ui, 'turns')).text).toEqual(['turns', '1'])
  const cost = await tile(ui, 'cost')
  expect(cost.text).toEqual(['cost', 'n/a'])
  expect(cost.props[1]?.dimColor).toBe(true)
})
test('a new SessionUsage.startedAt restarts the counters without a classic hook', async ($, on) => {
  const usage = { ...USAGE }
  world(on, { usage, details: true })
  await start($)
  await turn($)
  await turn($)
  usage.startedAt = 99
  await turn($)
  const ui = await mount($)
  expect((await tile(ui, 'turns')).text).toEqual(['turns', '1'])
  expect(await ui.find({ type: 'Text', text: '3.0k cached' })).toBeDefined()
})
test('the first startedAt reading keeps the agents spawned before it', async ($, on) => {
  world(on, { spawned: [{ model: 'opus', agentId: 'a1' }] })
  await start($)
  await spawn($)
  await turn($)
  const ui = await mount($)
  expect((await ui.find({ type: 'Text', text: /^agents/ }))?.text).toBe('agents · 1 running · 0 done')
})
test('the metrics row wraps with no width, and below sits directly under the root', async ($, on) => {
  world(on, { details: true })
  await start($)
  await turn($)
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await mount($, surface)
    const metrics = await ui.find({ key: surface === 'terminal' ? 'metrics' : 'pills' })
    expect(metrics?.props.flexWrap).toBe('wrap')
    expect('width' in (metrics?.props ?? { width: 0 })).toBe(false)
    const root = JSON.parse(JSON.stringify(await ui.drawn())) as { children: { children?: unknown[] }[] }
    expect(root.children.some(c => c.children?.[0] === 'below')).toBe(true)
    await ui.unmount()
  }
})
test('expanded before the first turn draws no metrics row', async ($, on) => {
  const { clock } = world(on, { details: true, usage: { ...USAGE, cost: { usd: 0 } } })
  await start($)
  await clock.advance(TICK)
  const ui = await mount($)
  expect(await ui.find({ key: 'metrics' })).toBeUndefined()
  expect(await ui.find({ key: 'actions' })).toBeDefined()
})
test('the step row draws above the meter, and the band below comes last', async ($, on) => {
  world(on, { details: true })
  await start($)
  await turn($)
  await $.tool.call({ tool: 'mcp__jstack__step', op: 'set', playbook: 'Feature', steps: ['Name the shape'] })
  const ui = await mount($)
  const drawn = JSON.stringify(await ui.drawn())
  const at = (text: string) => drawn.indexOf(text)
  expect(at('Feature · step 1/1') >= 0 && at('Feature · step 1/1') < at('context 38%') && at('context 38%') < at('$0.42') && at('$0.42') < at('"below"')).toBe(true)
  await ui.unmount()
})
// Long enough for the band's timer to have read the figures again
const TICK = 10_000
const MIN = 60_000
test('context, cost and quota move while a turn is still running', async ($, on) => {
  const usage = { ...USAGE }
  const { clock } = world(on, { usage, details: true })
  await start($)
  const ui = await mount($)
  await clock.advance(TICK)
  expect(await ui.find({ type: 'Text', text: 'context 38%' })).toBeDefined()
  usage.context = { window: 200000, percent: 71 }
  usage.cost = { usd: 1.5 }
  usage.rateLimits = [{ kind: 'five_hour', percentUsed: 44 }]
  await clock.advance(TICK)
  expect((await ui.find({ type: 'Text', text: 'context 71%' }))?.props.color).toBe('warning')
  expect((await tile(ui, 'cost')).text).toEqual(['cost', '$1.50'])
  expect((await tile(ui, 'limit-five_hour')).text).toEqual(['5h quota', '44%'])
  // Turns are counted when they end, not when the figures are read
  expect((await tile(ui, 'turns')).text).toEqual(['turns', '0'])
})
test('a resumed session has its figures from the start', async ($, on) => {
  world(on, { details: true })
  await start($)
  const ui = await mount($)
  expect(await ui.find({ type: 'Text', text: 'context 38%' })).toBeDefined()
  expect((await tile(ui, 'cost')).text).toEqual(['cost', '$0.42'])
})
test('a compaction, which leaves no fill until the next reply, drops the old one', async ($, on) => {
  const w: World = { usage: { ...USAGE } }
  const { clock } = world(on, w)
  await start($)
  await turn($)
  const ui = await mount($)
  w.usage = { ...USAGE, context: { window: 200000 } }
  await clock.advance(TICK)
  expect(await ui.find({ type: 'Text', text: 'context n/a' })).toBeDefined()
})
test('a restart seen by the timer first clears the counters once, and the next turn counts', async ($, on) => {
  const usage = { ...USAGE }
  const { clock } = world(on, { usage, details: true })
  await start($)
  await turn($)
  await turn($)
  usage.startedAt = 99
  await clock.advance(TICK)
  const ui = await mount($)
  expect((await tile(ui, 'turns')).text).toEqual(['turns', '0'])
  await turn($)
  expect((await tile(ui, 'turns')).text).toEqual(['turns', '1'])
})
test('an unanswered usage read leaves the last figures and the timer going', async ($, on) => {
  const w: World = { usage: { ...USAGE } }
  const { clock } = world(on, w)
  await start($)
  await turn($)
  const ui = await mount($)
  w.usageDown = true
  w.usage = { ...USAGE, context: { window: 200000, percent: 50 } }
  await clock.advance(TICK)
  expect(await ui.find({ type: 'Text', text: 'context 38%' })).toBeDefined()
  w.usageDown = false
  await clock.advance(TICK)
  expect(await ui.find({ type: 'Text', text: 'context 50%' })).toBeDefined()
})
// By its text: the kit does not find a Text by key
async function cacheCell(ui: { find: (q: { type: string; text: RegExp }) => Promise<{ text: string; props: Record<string, unknown> } | undefined> }) {
  return ui.find({ type: 'Text', text: /^cache/ })
}
test('the prompt cache counts down by the minute, warns near the end, then says what a cold one costs', async ($, on) => {
  const usage: SessionUsage = { ...USAGE, promptCache: { isWarm: true, expiresAt: 60 * MIN, ttl: '1h', recacheTokens: 219982 } }
  const { clock } = world(on, { usage })
  await start($)
  await turn($)
  const ui = await mount($)
  expect((await cacheCell(ui))?.text).toBe('cache 60m')
  expect((await cacheCell(ui))?.props.dimColor).toBe(true)
  await clock.advance(18 * MIN)
  expect((await cacheCell(ui))?.text).toBe('cache 42m')
  await clock.advance(31 * MIN)
  expect((await cacheCell(ui))?.text).toBe('cache 11m')
  expect((await cacheCell(ui))?.props.color).toBeUndefined()
  await clock.advance(MIN)
  expect((await cacheCell(ui))?.text).toBe('cache 10m')
  expect((await cacheCell(ui))?.props.color).toBe('warning')
  await clock.advance(10 * MIN)
  usage.promptCache = { ...usage.promptCache!, isWarm: false }
  await clock.advance(TICK)
  expect((await cacheCell(ui))?.text).toBe('cache cold · 220.0k to re-cache')
  expect((await cacheCell(ui))?.props.color).toBe('warning')
})
test('a failed read at session start does not stop the countdown', async ($, on) => {
  const w: World = { listDown: true, usage: { ...USAGE, promptCache: { isWarm: true, expiresAt: 5 * MIN, ttl: '5m', recacheTokens: 5000 } } }
  const { clock } = world(on, w)
  await start($)
  await turn($)
  const ui = await mount($)
  w.usage = { ...USAGE, promptCache: { isWarm: false, expiresAt: 5 * MIN, ttl: '5m', recacheTokens: 5000 } }
  await clock.advance(6 * MIN)
  expect((await cacheCell(ui))?.text).toBe('cache cold · 5.0k to re-cache')
})
test('a five-minute cache warns only in its last minute', async ($, on) => {
  const { clock } = world(on, { usage: { ...USAGE, promptCache: { isWarm: true, expiresAt: 5 * MIN, ttl: '5m' } } })
  await start($)
  await turn($)
  const ui = await mount($)
  expect((await cacheCell(ui))?.text).toBe('cache 5m')
  expect((await cacheCell(ui))?.props.color).toBeUndefined()
  await clock.advance(3 * MIN)
  expect((await cacheCell(ui))?.text).toBe('cache 2m')
  expect((await cacheCell(ui))?.props.color).toBeUndefined()
  await clock.advance(MIN)
  expect((await cacheCell(ui))?.text).toBe('cache 1m')
  expect((await cacheCell(ui))?.props.color).toBe('warning')
})
test('no cache figure, or caching turned off, draws nothing, and a cold one of unknown size only says cold', async ($, on) => {
  const usage: SessionUsage = { ...USAGE }
  world(on, { usage })
  await start($)
  await turn($)
  const ui = await mount($)
  expect(await cacheCell(ui)).toBeUndefined()
  usage.promptCache = { isWarm: false, ttl: '1h', recacheTokens: 5000 }
  await turn($)
  expect(await cacheCell(ui)).toBeUndefined()
  usage.promptCache = { isWarm: false, expiresAt: 0, ttl: '1h' }
  await turn($)
  expect((await cacheCell(ui))?.text).toBe('cache cold')
})
test('an idle session with a cold cache stops redrawing', async ($, on) => {
  const { clock, draws } = world(on, { usage: { ...USAGE, promptCache: { isWarm: false, expiresAt: 0, ttl: '1h', recacheTokens: 5000 } } })
  await start($)
  await turn($)
  await mount($)
  await clock.advance(MIN)
  const settled = draws.count
  await clock.advance(60 * MIN)
  expect(draws.count).toBe(settled)
})
test('a reading that a /clear overtakes does not bring the old figures back', async ($, on) => {
  const w: World = { details: true }
  const { clock } = world(on, w)
  await start($)
  await turn($)
  w.usage = { ...USAGE, context: { window: 200000, percent: 50 } }
  w.whileReading = async () => { w.whileReading = undefined; await $.classic.SessionStart({ source: 'clear' }) }
  await clock.advance(TICK)
  const ui = await mount($)
  expect(await ui.find({ type: 'Text', text: '$0.42' })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: 'context n/a' })).toBeDefined()
})
test('a weekly or spend-limit reset names its day, a five-hour one only its time', async ($, on) => {
  world(on, { details: true, usage: { ...USAGE, rateLimits: [{ kind: 'five_hour', percentUsed: 12, resetsAt: '2026-10-22T15:40:00Z' }, { kind: 'seven_day', percentUsed: 60, resetsAt: '2026-10-28T15:40:00Z' }, { kind: 'spend_limit', percentUsed: 5, resetsAt: '2026-10-28T15:40:00Z' }] } })
  await start($)
  await turn($)
  const ui = await mount($)
  expect((await tile(ui, 'limit-five_hour')).text[2]).toMatch(/^resets \d{1,2}:\d{2} [AP]M$/)
  for (const kind of ['seven_day', 'spend_limit']) expect((await tile(ui, `limit-${kind}`)).text[2]).toMatch(/^resets (Wed|Thu) Oct (28|29), \d{1,2}:\d{2} [AP]M$/)
})
for (const source of ['resume', 'fork'] as const)
  test(`after a ${source} the band has its menus and Memory button`, async ($, on) => {
    world(on, { memory: MEMORY })
    await $.classic.SessionStart({ source })
    const ui = await mount($)
    expect(await ui.find({ key: 'actions' })).toBeDefined()
    expect((await memoryButton(ui))?.text).toBe('Memory · on')
  })

type Drawn = { findAll: (q: { type: string }) => Promise<{ props: Record<string, unknown> }[]> }
// The figures: a control's drawing sits in a Button of the same label
const alts = async (ui: Drawn) => {
  const controls = new Set((await ui.findAll({ type: 'Button' })).map(b => b.props.label))
  return (await ui.findAll({ type: 'Svg' })).map(n => String(n.props.alt)).filter(a => !controls.has(a))
}
const source = async (ui: Drawn, alt: RegExp) => String((await ui.findAll({ type: 'Svg' })).find(n => alt.test(String(n.props.alt)))?.props.source)
// The hover texts, in the order drawn
const tips = async (ui: { findAll: (q: { type: string }) => Promise<{ text: string; props: Record<string, unknown> }[]> }) => (await ui.findAll({ type: 'Box' })).filter(b => b.props.display === 'none').map(b => b.text)
// The mock clock starts at 0, so these windows are 53% and 12% through
const LIMITS: SessionUsage['rateLimits'] = [{ kind: 'five_hour', percentUsed: 20, resetsAt: new Date(140 * MIN).toISOString() }, { kind: 'seven_day', percentUsed: 82, resetsAt: new Date(148 * 60 * MIN).toISOString() }]
test('Desktop draws a pill per figure, and the terminal none', async ($, on) => {
  world(on, { usage: { ...USAGE, rateLimits: LIMITS, promptCache: { isWarm: true, expiresAt: 43 * MIN, ttl: '1h' } } })
  await start($)
  await turn($)
  const ui = await mount($, 'desktop')
  expect(await alts(ui)).toEqual([
    'Context 38% full',
    'Prompt cache warm for 43m',
    '5h quota 20% used, 53% of its time passed, resets in 2h 20m',
    '1.0k tokens in',
    '200 tokens out',
    '3.0k tokens read from the cache',
    'Session cost $0.42',
  ])
  expect(await ui.find({ type: 'Text', text: /^(context|cache)/ })).toBeUndefined()
  expect(await source(ui, /^5h/)).toContain('class="success"')
  expect(await alts(await mount($, 'terminal'))).toEqual([])
})
test('in Desktop More adds only what the pills leave out', async ($, on) => {
  world(on, { details: true, usage: { ...USAGE, rateLimits: LIMITS } })
  await start($)
  await turn($)
  const ui = await mount($, 'desktop')
  expect(await alts(ui)).toContain('7d quota 82% used, 12% of its time passed, resets in 6d 4h')
  expect(await source(ui, /^7d quota/)).toContain('class="warning"')
  const more = (await alts(ui)).slice(7)
  expect(more.slice(0, 2)).toEqual(['1 turn', 'Agent time 1m 5s'])
  expect(more[2]).toMatch(/^5h resets \d{1,2}:\d{2} [AP]M$/)
  expect(more[3]).toMatch(/^7d resets \w{3} \w{3} \d{2}, \d{1,2}:\d{2} [AP]M$/)
  await ui.press({ key: 'details' })
  // Collapsed, the weekly quota goes too
  expect((await alts(ui)).length).toBe(6)
  expect((await alts(ui)).some(a => a.startsWith('7d'))).toBe(false)
})
test('the pills say what is missing: no context yet, a cold cache, a quota without a reset', async ($, on) => {
  world(on, { usage: { startedAt: 0, context: { window: 200000 }, rateLimits: [{ kind: 'spend_limit', percentUsed: 97 }], promptCache: { isWarm: false, expiresAt: 0, ttl: '1h', recacheTokens: 219982 } } })
  await start($)
  const ui = await mount($, 'desktop')
  expect(await alts(ui)).toEqual(['Context not known yet', 'Prompt cache cold, 220.0k tokens to re-cache', 'spend quota 97% used'])
  expect(await source(ui, /^spend/)).toContain('class="error"')
  expect((await ui.findAll({ type: 'Svg' })).some(n => /NaN|undefined/.test(String(n.props.source)))).toBe(false)
})
test('tokens move with each request, a subagent\'s included, and turns only when one ends', async ($, on) => {
  world(on, { details: true })
  await start($)
  const ui = await mount($)
  await step($)
  expect((await tile(ui, 'tokens')).text).toEqual(['tokens', '1.0k in · 200 out', '3.0k cached'])
  await step($, { agentId: 'a1' })
  await complete($)
  expect((await tile(ui, 'tokens')).text).toEqual(['tokens', '2.0k in · 400 out', '6.0k cached'])
  expect((await tile(ui, 'turns')).text).toEqual(['turns', '1'])
})
test('an idle band redraws for a weekly countdown once an hour, not once a minute', async ($, on) => {
  const { clock, draws } = world(on, { usage: { ...USAGE, rateLimits: [LIMITS[1]!] } })
  await start($)
  await mount($, 'desktop')
  await clock.advance(MIN)
  const settled = draws.count
  await clock.advance(50 * MIN)
  expect(draws.count).toBe(settled)
  await clock.advance(20 * MIN)
  expect(draws.count).toBe(settled + 1)
})
test('an idle terminal does not redraw for a countdown only the pills show', async ($, on) => {
  const { clock, draws } = world(on, { surfaces: ['terminal'], usage: { ...USAGE, rateLimits: [LIMITS[0]!] } })
  await start($)
  await mount($)
  await clock.advance(MIN)
  const settled = draws.count
  await clock.advance(60 * MIN)
  expect(draws.count).toBe(settled)
})
test('a turn whose requests the engine hid counts its tokens when it ends', async ($, on) => {
  world(on, { details: true })
  await start($)
  await complete($, { agentId: 'fork', turnId: 'hidden' })
  await turn($)
  expect((await tile(await mount($), 'tokens')).text).toEqual(['tokens', '2.0k in · 400 out', '6.0k cached'])
})
test('a request that a /clear overtakes adds nothing to the new session', async ($, on) => {
  const w: World = { details: true }
  world(on, w)
  await start($)
  await turn($)
  w.whileReading = async () => { w.whileReading = undefined; await $.classic.SessionStart({ source: 'clear' }) }
  await step($)
  const ui = await mount($, 'desktop')
  expect(await alts(ui)).toEqual(['Context not known yet'])
})
test('a quota window shows its time with a clock slightly behind, and goes once it has reset', async ($, on) => {
  const usage: SessionUsage = { ...USAGE, rateLimits: [{ kind: 'five_hour', percentUsed: 97, resetsAt: new Date(300 * MIN + 20_000).toISOString() }] }
  const { clock } = world(on, { usage })
  await start($)
  const ui = await mount($, 'desktop')
  expect(await alts(ui)).toContain('5h quota 97% used, 0% of its time passed, resets in 5h 0m')
  usage.rateLimits = [{ kind: 'five_hour', percentUsed: 97, resetsAt: new Date(2 * MIN).toISOString() }]
  await clock.advance(TICK)
  expect((await alts(ui)).some(a => a.startsWith('5h'))).toBe(true)
  await clock.advance(2 * MIN)
  expect((await alts(ui)).some(a => a.startsWith('5h'))).toBe(false)
})
test('in Desktop every pill, figure or control, has its hover text, and the terminal has none', async ($, on) => {
  world(on, { memory: MEMORY, details: true, spawned: [{ model: 'claude-opus-5-5', agentId: 'a1' }] })
  await start($)
  await spawn($)
  await turn($)
  const ui = await mount($, 'desktop')
  await ui.press({ key: 'actions' })
  expect(await ui.findAll({ type: 'Select' })).toEqual([])
  const cards = await tips(ui)
  expect(cards.length).toBe((await ui.findAll({ type: 'Svg' })).length)
  expect(cards.every(c => c.length > 10)).toBe(true)
  // The kit's lookup leaves `hover` out of the props, so it is counted in the drawing
  expect(JSON.stringify(await ui.drawn()).split('"hover":{"display":"flex"}').length - 1).toBe(cards.length)
  expect(await ui.find({ type: 'Text', text: 'Hindsight memory is running on this machine. Press to open its dashboard.' })).toBeDefined()
  expect(JSON.stringify(await (await mount($, 'terminal')).drawn()).includes('"hover"')).toBe(false)
})
test('in Desktop Level and Actions open their choices as pills, one at a time, and a pick runs and closes them', async ($, on) => {
  const { ran } = world(on)
  await start($)
  const ui = await mount($, 'desktop')
  expect(await ui.find({ key: 'level:lite' })).toBeUndefined()
  await ui.press({ key: 'level' })
  await ui.press({ key: 'actions' })
  expect(await ui.find({ key: 'level:lite' })).toBeUndefined()
  await ui.press({ key: 'action:simplify' })
  expect(await ui.find({ key: 'action:simplify' })).toBeUndefined()
  await ui.press({ key: 'level' })
  await ui.press({ key: 'level:lite' })
  expect(ran).toEqual([{ command: 'simplify', args: '' }, { command: 'ponytail:ponytail', args: 'lite' }])
  await ui.press({ key: 'level' })
  await ui.press({ key: 'level' })
  expect(await ui.find({ key: 'level:lite' })).toBeUndefined()
})
test('in Desktop Agents lists the running agents as pills, their type cleaned and escaped', async ($, on) => {
  world(on, { spawned: [{ model: 'claude-opus-5-5', agentId: 'a1' }] })
  await start($)
  expect(await (await mount($, 'desktop')).find({ key: 'agents' })).toBeUndefined()
  await spawn($, '<b>&\u001bx')
  const ui = await mount($, 'desktop')
  expect(await alts(ui)).toContain('Agents: 1 running, 0 done')
  await ui.press({ key: 'agents' })
  expect(await source(ui, /^<b>& x on opus/)).toContain('&#60;b&#62;&#38; x')
  await turn($, { agentId: 'a1' })
  expect(await ui.find({ key: 'agents' })).toBeUndefined()
})
test('a gateway quota has one name in its pill and its reset', async ($, on) => {
  world(on, { details: true, usage: { ...USAGE, rateLimits: [{ kind: 'spend_limit', percentUsed: 9, resetsAt: '2026-10-28T15:40:00Z' }] } })
  await start($)
  await turn($)
  const drawn = await alts(await mount($, 'desktop'))
  expect(drawn).toContain('spend quota 9% used')
  expect(drawn.some(a => a.startsWith('spend resets '))).toBe(true)
})
test('a turn end that a /clear overtakes adds nothing to the new session', async ($, on) => {
  const w: World = { details: true }
  world(on, w)
  await start($)
  await turn($)
  await step($)
  w.whileReading = async () => { w.whileReading = undefined; await $.classic.SessionStart({ source: 'clear' }) }
  await complete($)
  expect(await alts(await mount($, 'desktop'))).toEqual(['Context not known yet'])
  // The kit's /clear leaves the charts, so they hold the first turn's reading and not a second one
  expect(await (await $.ui.mount({ plugin: 'jstack', surface: 'terminal', component: 'Pane', requestId: 'jstack-charts', props: {} as never })).find({ type: 'Text', text: '38%' })).toBeDefined()
})
test('the reply passes through the token count untouched', async ($, on) => {
  world(on)
  await start($)
  expect(await step($)).toEqual([CHUNK])
})
test('a request that could not be counted is made up for when its turn ends', async ($, on) => {
  let refusals = 0
  world(on, { details: true })
  on('state.set', { plugin: 'jstack', key: 'meter' }, ($, e, next) => (refusals-- > 0 ? ({ deny: 'refused' } as never) : next(e)))
  await start($)
  refusals = 1
  await turn($)
  expect((await tile(await mount($), 'tokens')).text[1]).toBe('1.0k in · 200 out')
})
test('the pills draw their figures, gauges, mark and colours', async ($, on) => {
  world(on, { memory: MEMORY, daemonDown: true, usage: { ...USAGE, context: { window: 200000, percent: 90 }, rateLimits: LIMITS, promptCache: { isWarm: true, expiresAt: 8 * MIN, ttl: '1h' } } })
  await start($)
  await turn($)
  const ui = await mount($, 'desktop')
  const context = await source(ui, /^Context/)
  expect(context).toContain('>90%</text>')
  expect(context).toMatch(/class="error" x="[\d.]+" y="10" width="39.6"/)
  expect(await source(ui, /^5h/)).toMatch(/class="success" x="[\d.]+" y="10" width="8.8".*class="k"/)
  expect(await source(ui, /^Prompt cache/)).toMatch(/class="b w"[^>]*>8m</)
  expect(await source(ui, /^Memory: down/)).toContain('<circle class="warning"')
})
test('tokens written to the cache count as tokens in', async ($, on) => {
  world(on, { details: true })
  await start($)
  await complete($, { turnId: 'hidden', usage: { ...USAGE_1, cache_creation_input_tokens: 4000 } })
  expect((await tile(await mount($), 'tokens')).text[1]).toBe('5.0k in · 200 out')
  expect(await alts(await mount($, 'desktop'))).toContain('5.0k tokens in')
})
test('in Desktop Memory opens its dashboard, and the band yields to a survey', async ($, on) => {
  world(on, { memory: MEMORY })
  let runs = 0
  on('process.run', () => { runs++; return { value: PASS } })
  await start($)
  await (await mount($, 'desktop')).press({ key: 'memory' })
  expect(runs).toBe(2)
  expect(await (await mount($, 'desktop', { ...BAND, hasSurvey: true })).find({ key: 'details' })).toBeUndefined()
})
test('a pick whose command cannot run says so', async ($, on) => {
  const { toasts } = world(on, { commandFails: true })
  await start($)
  const ui = await mount($, 'desktop')
  await ui.press({ key: 'actions' })
  await ui.press({ key: 'action:simplify' })
  await ui.press({ key: 'level' })
  await ui.press({ key: 'level:lite' })
  expect(toasts.length).toBe(2)
  expect(toasts.every(t => /^could not run the command: \S/.test(t))).toBe(true)
})
test('in Desktop the open menu and the chosen level are filled, and nothing else is', async ($, on) => {
  world(on)
  await start($)
  const ui = await mount($, 'desktop')
  const filled = async () => (await ui.findAll({ type: 'Svg' })).filter(n => String(n.props.source).includes('.o{fill:#00000017')).map(n => n.props.alt)
  expect(await filled()).toEqual([])
  await ui.press({ key: 'level' })
  expect(await filled()).toEqual(['Level: full', 'full'])
  await ui.press({ key: 'actions' })
  expect(await filled()).toEqual(['Actions'])
})
test('the hover texts of the figures say what each one means', async ($, on) => {
  world(on, { usage: { ...USAGE, rateLimits: [...LIMITS, { kind: 'spend_limit', percentUsed: 9 }], promptCache: { isWarm: true, expiresAt: 43 * MIN, ttl: '1h' } }, details: true, spawned: [{ model: 'claude-opus-5-5', agentId: 'a1' }] })
  await start($)
  await spawn($)
  await turn($)
  const ui = await mount($, 'desktop')
  await ui.press({ key: 'agents' })
  const drawn = await tips(ui)
  expect(drawn.slice(0, drawn.indexOf('Ponytail: how hard Claude aims for the smallest change. Press to choose.'))).toEqual([
    'Context window: 38% full. Amber from 60%, red from 85%.',
    'Prompt cache: 43m until it expires. A message sent before then reuses it and costs less.',
    '5h quota: 20% used. The mark is the time passed, 53%: a bar beyond it uses the quota faster than it lasts. Resets in 2h 20m.',
    '7d quota: 82% used. The mark is the time passed, 12%: a bar beyond it uses the quota faster than it lasts. Resets in 6d 4h.',
    'spend quota: 9% used.',
    'Tokens sent to Claude that were not in the cache, since the session started or was resumed. Subagents included.',
    'Tokens Claude wrote since the session started or was resumed. Subagents included.',
    'Tokens read from the prompt cache, which cost less, since the session started or was resumed. Subagents included.',
    'What the whole session has cost so far. An estimate, not your bill.',
    'Subagents: running now, and finished.',
    'Turns finished since the session started or was resumed.',
    'How long Claude worked in the turns finished since the session started or was resumed.',
    'When your 5h quota starts again.',
    'When your 7d quota starts again.',
    'A running subagent: its type and its model.',
  ])
})
test('the hover texts of the controls say what a press does', async ($, on) => {
  world(on, { spawned: [{ model: 'claude-opus-5-5', agentId: 'a1' }] })
  await start($)
  await spawn($)
  const ui = await mount($, 'desktop')
  const controls = async () => { const t = await tips(ui); return t.slice(t.findIndex(x => x.startsWith('Ponytail:'))) }
  await ui.press({ key: 'level' })
  expect(await controls()).toEqual([
    'Ponytail: how hard Claude aims for the smallest change. Press to choose.',
    'Press to choose a command to run: Simplify, Review, Remember, Board, Check.',
    'Show the weekly quota, the turns, the agent time and when each quota resets.',
    'Open or close a panel with the context per turn and the tokens per model.',
    'List the running subagents.',
    'Turn Ponytail off.',
    'Set Ponytail to lite.',
    'Set Ponytail to full.',
    'Set Ponytail to ultra.',
  ])
  await ui.press({ key: 'actions' })
  await ui.press({ key: 'details' })
  await ui.press({ key: 'agents' })
  const open = await controls()
  expect(open[2]).toBe('Hide the weekly quota, the turns, the agent time and when each quota resets.')
  expect(open[4]).toBe('Hide the running subagents.')
  expect(open.slice(5)).toEqual([
    'Have Claude simplify the code that changed.',
    'Have Claude review the current change for bugs.',
    'Save a handoff note for the next session.',
    "Open Ponytail's task board.",
    'Run `pnpm check` in this folder.',
  ])
})
test('the hover texts say what is missing: no context yet and a cold cache', async ($, on) => {
  const usage: SessionUsage = { startedAt: 0, context: { window: 200000 }, rateLimits: [], promptCache: { isWarm: false, expiresAt: 0, ttl: '1h', recacheTokens: 219982 } }
  const { clock } = world(on, { usage })
  await start($)
  const ui = await mount($, 'desktop')
  expect((await tips(ui)).slice(0, 2)).toEqual(['How full the context window is. Known after the next reply.', 'The prompt cache has expired. The next message caches 220.0k tokens again.'])
  usage.promptCache = { isWarm: false, expiresAt: 0, ttl: '1h' }
  await clock.advance(TICK)
  expect((await tips(ui))[1]).toBe('The prompt cache has expired. The next message caches the conversation again.')
})
for (const [name, w, tip] of [
  ['down', { memory: MEMORY, daemonDown: true }, 'Hindsight memory on this machine does not answer. Press to start it and open its dashboard.'],
  ['off', { memory: '{"disabled":true}' }, 'Hindsight memory is switched off: `disabled` is set in its config file.'],
  ['unreadable', { memory: '{nope' }, 'Hindsight memory: its config file could not be read.'],
  ['on your own server', { memory: REMOTE }, 'Hindsight memory is running on your own server.'],
  ['down on your own server', { memory: REMOTE, daemonDown: true }, 'Hindsight memory on your own server does not answer.'],
] as [string, World, string][])
  test(`the hover text of a Memory that is ${name}`, async ($, on) => {
    world(on, w)
    await start($)
    expect((await tips(await mount($, 'desktop'))).filter(t => t.startsWith('Hindsight'))).toEqual([tip])
  })
test('a quota of an unknown kind keeps only the letters and digits of its name', async ($, on) => {
  world(on, { usage: { ...USAGE, rateLimits: [{ kind: 'seven_day_opus', percentUsed: 7 }, { kind: '<b>&team</b>_limit', percentUsed: 8 }] as never } })
  await start($)
  const ui = await mount($, 'desktop')
  expect((await alts(ui)).filter(a => a.includes('quota'))).toEqual(['seven day opus quota 7% used', 'b team b quota 8% used'])
})
test('a terminal menu whose command cannot run says so and draws the real level again', async ($, on) => {
  const { toasts, draws } = world(on, { commandFails: true })
  await start($)
  const ui = await mount($)
  const before = draws.count
  await ui.select({ key: 'level', value: 'lite' })
  expect(draws.count).toBe(before + 1)
  await ui.select({ key: 'actions', value: 'simplify' })
  expect(draws.count).toBe(before + 2)
  expect(toasts.length).toBe(2)
  expect(toasts.every(t => /^could not run the command: \S/.test(t))).toBe(true)
})
test('Level is off without its file, and n/a when the file cannot be read or names no known level', async ($, on) => {
  const flag = '/home/u/.claude/.ponytail-active'
  const w: World = { unreadable: flag, existsFails: true }
  const { files, ran } = world(on, w)
  await start($)
  const levels = async () => ((await (await mount($)).find({ key: 'level' }))?.props.options as { value: string }[]).map(o => o.value)
  const shown = async () => (await (await mount($, 'desktop')).find({ key: 'level' }))?.props.label
  expect(await shown()).toBe('Level: n/a')
  expect(await tips(await mount($, 'desktop'))).toContain('Ponytail: its level file could not be read or names no known level. Press to choose a level.')
  w.existsFails = false
  expect(await shown()).toBe('Level: n/a')
  w.unreadable = undefined
  expect(await levels()).toEqual(['off', 'lite', 'full', 'ultra'])
  files[flag] = 'extreme\n'
  expect(await shown()).toBe('Level: n/a')
  const ui = await mount($)
  expect((await ui.find({ key: 'level' }))?.props.value).toBe('n/a')
  expect(await levels()).toEqual(['n/a', 'off', 'lite', 'full', 'ultra'])
  await ui.select({ key: 'level', value: 'n/a' })
  await ui.select({ key: 'level', value: 'lite' })
  expect(ran).toEqual([{ command: 'ponytail:ponytail', args: 'lite' }])
  delete files[flag]
  expect(await shown()).toBe('Level: off')
})
test('figures that fail to read three times in a row say so, stay, redraw no more, and recover', async ($, on) => {
  const w: World = { usage: { ...USAGE, promptCache: { isWarm: false, expiresAt: 0, ttl: '1h' } } }
  const { clock, draws } = world(on, w)
  await start($)
  await turn($)
  const ui = await mount($)
  const desk = await mount($, 'desktop')
  const stale = async () => [(await ui.find({ type: 'Text', text: 'not updating' }))?.props.color, (await alts(desk)).includes('Figures not updating')]
  const figures = await alts(desk)
  const quiet = draws.count
  w.usageDown = true
  await clock.advance(2 * TICK)
  expect(await stale()).toEqual([undefined, false])
  // A miss that shows nothing draws nothing
  expect(draws.count).toBe(quiet)
  await clock.advance(TICK)
  expect(await stale()).toEqual(['warning', true])
  expect((await tips(desk))[0]).toBe('The last few readings of the context, cache, cost and quota failed, so these figures may be out of date.')
  expect(await alts(desk)).toEqual(['Figures not updating', ...figures])
  expect(await ui.find({ type: 'Text', text: 'context 38%' })).toBeDefined()
  const settled = draws.count
  await clock.advance(60 * MIN)
  expect(draws.count).toBe(settled)
  w.usageDown = false
  await clock.advance(TICK)
  expect(await stale()).toEqual([undefined, false])
})
test('a failed reading at session start is not one of the three, and a /clear does not hide that the readings fail', async ($, on) => {
  const { clock } = world(on, { usageDown: true })
  await start($)
  const ui = await mount($, 'desktop')
  const isShown = async () => (await alts(ui)).includes('Figures not updating')
  await clock.advance(2 * TICK)
  expect(await isShown()).toBe(false)
  await clock.advance(TICK)
  expect(await isShown()).toBe(true)
  await $.classic.SessionStart({ source: 'clear' })
  expect(await isShown()).toBe(false)
  await clock.advance(TICK)
  expect(await isShown()).toBe(true)
})
test('a good reading during a turn starts the count of failed readings again', async ($, on) => {
  const w: World = {}
  const { clock } = world(on, w)
  await start($)
  const ui = await mount($, 'desktop')
  const isShown = async () => (await alts(ui)).includes('Figures not updating')
  w.usageDown = true
  await clock.advance(2 * TICK)
  w.usageDown = false
  await step($)
  w.usageDown = true
  await clock.advance(2 * TICK)
  expect(await isShown()).toBe(false)
  await clock.advance(TICK)
  expect(await isShown()).toBe(true)
})
test('a store or a Hindsight config that cannot be checked at session start leaves the menus in place', async ($, on) => {
  world(on, { memory: MEMORY, storeDown: true, unreadable: '/home/u/.hindsight/coding-agent.json', existsFails: true })
  await start($)
  const ui = await mount($)
  expect(await ui.find({ key: 'level' })).toBeDefined()
  expect(await ui.find({ key: 'actions' })).toBeDefined()
  expect((await ui.find({ key: 'details' }))?.props.label).toBe('More')
  expect((await memoryButton(ui))?.text).toBe('Memory · n/a')
})
