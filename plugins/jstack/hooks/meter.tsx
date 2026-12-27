import { atom, read, update } from 'claude-code'
import type { EngineInterface, On, SessionPromptCache, SessionUsage, TurnUsage } from 'claude-code'

import type { Cache, Limit, Meter, Tokens } from '../types'
import { clean, countTurn, registerCharts, short, toggleCharts } from './charts'
import { EMPTY } from './empty'
import { agentPill, agentsPill, contextTone, controlPill, morePills, type Pill, pills, quotaLabel, quotaTone, WINDOWS } from './pills'
import { withTip } from './tip'

const meter = atom({ plugin: 'jstack', key: 'meter' } as const, EMPTY)
const LEVELS = ['off', 'lite', 'full', 'ultra']
const PONYTAIL = 'ponytail:ponytail'
const COMMANDS = [
  { value: 'simplify', label: 'Simplify', command: 'simplify', tip: 'Have Claude simplify the code that changed.' },
  { value: 'review', label: 'Review', command: 'code-review', tip: 'Have Claude review the current change for bugs.' },
  { value: 'remember', label: 'Remember', command: 'remember:remember', tip: 'Save a handoff note for the next session.' },
]

function elapsed(ms: number): string {
  const s = Math.round(ms / 1000)
  if (s < 60) return `${s}s`
  if (s < 3600) return `${Math.floor(s / 60)}m ${s % 60}s`
  return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`
}
// Only the five-hour window always resets within a day, so any other one needs its date
function resetAt(l: Limit): string | undefined {
  const d = new Date(l.resetsAt ?? NaN)
  if (Number.isNaN(d.getTime())) return undefined
  const h = d.getHours()
  const time = `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
  return l.kind === 'five_hour' ? time : `${d.toDateString().slice(0, 10)}, ${time}`
}
// Whole hours from a day up, as the pill shows them, so a weekly window does not redraw an idle band every minute
function toLimit(l: SessionUsage['rateLimits'][number], { now, hasPills }: Reading): Limit {
  const window = WINDOWS[l.kind]?.minutes ?? 0
  const m = Math.ceil((Date.parse(l.resetsAt ?? '') - now) / 60_000)
  // Only the pills count down. The spare minute is for a clock behind the server's
  if (!hasPills || !(m > 0 && m <= window + 1)) return { ...l, minutesLeft: null }
  return { ...l, minutesLeft: m < 1440 ? Math.min(m, window) : Math.floor(m / 60) * 60 }
}
function toCache(c: SessionPromptCache | undefined, now: number): Cache | null {
  // An expired cache still has its expiresAt; without one nothing was cached, as with caching turned off
  if (c?.expiresAt === undefined) return null
  const minutesLeft = c.isWarm ? Math.max(0, Math.ceil((c.expiresAt - now) / 60_000)) : 0
  return { minutesLeft, isLow: minutesLeft <= (c.ttl === '1h' ? 10 : 1), recacheTokens: minutesLeft === 0 ? (c.recacheTokens ?? null) : null }
}
function cacheText(c: Cache): string {
  if (c.minutesLeft > 0) return `cache ${c.minutesLeft}m`
  return c.recacheTokens === null ? 'cache cold' : `cache cold · ${short(c.recacheTokens)} to re-cache`
}
type Reading = { usage: SessionUsage; now: number; hasPills: boolean }
function withUsage(prev: Meter, r: Reading): Meter {
  const { usage, now } = r
  // Only a change from a known value restarts: the first reading must not drop agents spawned before it
  const restarted = prev.startedAt !== null && usage.startedAt !== prev.startedAt
  const m = restarted ? { ...prev, tokens: EMPTY.tokens, turns: 0, busyMs: 0, running: {}, done: 0 } : prev
  return {
    ...m,
    startedAt: usage.startedAt,
    costUsd: usage.cost?.usd ?? m.costUsd,
    // Absent from a compaction to the next reply: the old fill would be wrong by then
    contextPercent: usage.context.percent ?? null,
    // The engine keeps the last response's windows, so an idle session still holds one that has reset since
    limits: usage.rateLimits.filter(l => !(Date.parse(l.resetsAt ?? '') <= now)).map(l => toLimit(l, r)),
    cache: toCache(usage.promptCache, now),
    isStale: false,
  }
}
// Timer readings that failed since the last good reading, whoever made that one. Not in the meter, where a miss that
// shows nothing would redraw the band
let misses = 0
async function readUsage($: EngineInterface): Promise<Reading | null> {
  try {
    const [usage, now, surfaces] = await Promise.all([$.session.usage(), $.clock.now(), $.session.surfaces()])
    misses = 0
    return { usage, now, hasPills: surfaces.includes('desktop') }
  } catch {
    return null
  }
}
// Whether the figures could be read
async function refresh($: EngineInterface): Promise<boolean> {
  const m = await read($, meter)
  const r = await readUsage($)
  if (!r) return false
  const apply = (prev: Meter) => withUsage(prev, r)
  // A write redraws the band, and a draw may probe Hindsight, so only a changed figure is written
  if (JSON.stringify(apply(m)) === JSON.stringify(m)) return true
  // A /clear during the read has reset startedAt, and this reading is of the session before it
  await update($, meter, prev => (prev.startedAt === m.startedAt ? apply(prev) : prev))
  return true
}
// A timer, because the countdowns move in an idle session too, where no event fires. The reading is the engine's own and sends no request
export function watchUsage($: EngineInterface): void {
  const tick = async () => {
    if (!(await refresh($).catch(() => false))) misses++
    // One or two missed readings are no news
    if (misses >= 3 && !(await read($, meter)).isStale) await update($, meter, prev => ({ ...prev, isStale: true }))
  }
  $.clock.every(10_000, () => void tick().catch(() => undefined))
}
// `claude-opus-5-5`, `us.anthropic.claude-opus-5-5-v1` and the alias `opus` all read as `opus`
const family = (model: string) => model.replace(/^.*?claude-/, '').split('-')[0]!
async function toggle($: EngineInterface, key: 'details' | 'agentsOpen'): Promise<void> {
  const m = await update($, meter, prev => ({ ...prev, [key]: !prev[key] }))
  await $.store.set(key, m[key])
}
// Ponytail deletes the file when it is turned off. `n/a` is a file that cannot be read or names no known level
async function readLevel($: EngineInterface, path: string): Promise<string> {
  try {
    const value = (await $.fs.read(path)).trim()
    return LEVELS.includes(value) ? value : 'n/a'
  } catch {
    return (await $.fs.exists(path).catch(() => true)) ? 'n/a' : 'off'
  }
}
async function hasCheckScript($: EngineInterface): Promise<boolean> {
  try {
    const pkg = JSON.parse(await $.fs.read(`${await $.session.cwd()}/package.json`)) as { scripts?: Record<string, unknown> }
    return typeof pkg.scripts?.check === 'string'
  } catch {
    return false
  }
}
// shortcut: the file only; the hooks also take HINDSIGHT_DISABLED, HINDSIGHT_DAEMON_PROFILE, HINDSIGHT_EMBED_VERSION,
// HINDSIGHT_EMBED_PACKAGE_PATH, HINDSIGHT_SERVER_MODE, HINDSIGHT_API_URL and per-path or per-harness overrides, mirror them if the band and the hooks disagree
type MemoryConfig = { disabled?: boolean; daemonProfile?: string; embedVersion?: string; embedPackagePath?: string; apiPort?: number; serverMode?: string; apiUrl?: string }
async function readMemory($: EngineInterface, config: string): Promise<MemoryConfig | null> {
  try {
    const c = JSON.parse(await $.fs.read(config)) as unknown
    return c && typeof c === 'object' && !Array.isArray(c) ? (c as MemoryConfig) : null
  } catch {
    return null
  }
}
// Neither a Select nor a Button reports a pick that rejects, so each action toasts its own failure
async function runCommand($: EngineInterface, command: string, args?: string): Promise<void> {
  try {
    await $.command.run({ command, args })
  } catch (err) {
    // A Select shows the pick until the next draw, and a failed one changes nothing that would draw
    $.ui.invalidate('ui.render')
    $.ui.toast(`could not run the command: ${err instanceof Error ? err.message : String(err)}`)
  }
}
let checking = false
async function check($: EngineInterface): Promise<void> {
  if (checking) {
    $.ui.toast('pnpm check is already running')
    return
  }
  checking = true
  try {
    const r = await $.process.run(['pnpm', 'check'], { cwd: await $.session.cwd(), timeoutMs: 300000 })
    // pnpm writes its script banner and ELIFECYCLE to stderr; the tool's own output is on stdout
    $.ui.toast(r.exitCode === 0 ? 'pnpm check passed' : `pnpm check failed: ${(r.stdout.trim() || r.stderr.trim()).slice(-200)}`)
  } catch (err) {
    $.ui.toast(`pnpm check could not run: ${err instanceof Error ? err.message : String(err)}`)
  } finally {
    checking = false
  }
}

// shortcut: macOS `open` only; add xdg-open and `cmd /c start` when the band runs elsewhere
async function openTarget($: EngineInterface, target: string, what: string): Promise<void> {
  const r = await $.process.run(['open', target])
  if (r.exitCode !== 0) $.ui.toast(`could not open the ${what}: ${r.stderr.trim().slice(-200) || target}`)
}

const DEFAULT_PORT = 9077
const isRemote = (c: MemoryConfig) => c.serverMode === 'self-hosted'
// Server liveness for the Memory button, cached: the band draws on every turn, and a
// /health request per draw would be one per keystroke. A down answer is kept 5 s so
// the label follows a daemon the button just started, and a probe takes at most a second,
// since the draw also carries the engine's own row and a daemon that accepts but never
// answers must not hold both
let probed: { url: string; ok: boolean; at: number } | null = null
async function serverUp($: EngineInterface, signal: AbortSignal, url: string): Promise<boolean> {
  const now = Date.now()
  if (probed && probed.url === url && now - probed.at < (probed.ok ? 30_000 : 5_000)) return probed.ok
  // Not shared between draws: when the engine replaces a draw, every call it made rejects
  const ok = await Promise.race([$.http.fetch(url).then(r => r.ok, () => false), $.clock.sleep(1000).then(() => false, () => false)])
  // So a replaced draw says nothing about the server, and a late answer must not replace that of a later probe
  if (!signal.aborted && (!probed || probed.at < now)) probed = { url, ok, at: now }
  return ok
}
type MemoryState = 'on' | 'off' | 'down' | 'n/a'
// n/a is a config the band can't parse, so it tells an unreadable file from Hindsight not being
// installed; down is the kill switch off but no 2xx from /health in time
async function memoryState($: EngineInterface, signal: AbortSignal, c: MemoryConfig | null): Promise<MemoryState> {
  if (!c) return 'n/a'
  if (c.disabled) return 'off'
  // The hooks drop a trailing slash too; kept, it would ask for //health
  const base = isRemote(c) ? String(c.apiUrl ?? '').replace(/\/$/, '') : `http://127.0.0.1:${c.apiPort ?? DEFAULT_PORT}`
  return base && (await serverUp($, signal, `${base}/health`)) ? 'on' : 'down'
}
function memoryTip(state: MemoryState, c: MemoryConfig | null): string {
  if (state === 'n/a') return 'Hindsight memory: its config file could not be read.'
  if (state === 'off') return 'Hindsight memory is switched off: `disabled` is set in its config file.'
  const where = c && isRemote(c) ? 'your own server' : 'this machine'
  const now = state === 'on' ? `Hindsight memory is running on ${where}.` : `Hindsight memory on ${where} does not answer.`
  return where === 'this machine' ? `${now} Press to ${state === 'on' ? '' : 'start it and '}open its dashboard.` : now
}
const MEMORY_TONE: Partial<Record<MemoryState, 'success' | 'warning'>> = { on: 'success', down: 'warning' }
// The embed's own readiness test, a 200 from /api/health, so another process on the port is not taken for the dashboard.
// 45 tries, 2 s apart, are about 90 s past the embed's wait; the one sleep paces a try and bounds it, as in the daemon
// probe, so a port that accepts but never answers costs no more than one that refuses
async function dashboardUp($: EngineInterface, port: number): Promise<boolean> {
  for (let i = 0; i < 45; i++) {
    const pace = $.clock.sleep(2000)
    if (await Promise.race([$.http.fetch(`http://127.0.0.1:${port}/api/health`).then(r => r.ok, () => false), pace.then(() => false)])) return true
    await pace
  }
  return false
}
let openingMemory = false
async function openMemory($: EngineInterface, config: string): Promise<void> {
  if (openingMemory) {
    $.ui.toast('the memory dashboard is already starting')
    return
  }
  openingMemory = true
  try {
    // Read at click time so `hindsight-memory off` or `upgrade` mid-session is honoured
    const c = await readMemory($, config)
    if (!c) {
      $.ui.toast(`could not read ${config}`)
      return
    }
    if (c.disabled) {
      $.ui.toast('memory is off; `hindsight-memory on` first')
      return
    }
    // `ui start` would bring up a local daemon on its own, older database
    if (isRemote(c)) {
      $.ui.toast('memory is set to a self-hosted server; the band cannot start it or open its dashboard')
      return
    }
    $.ui.toast('starting the memory dashboard…')
    const profile = c.daemonProfile || 'coding-agent'
    // The hook package's own rule for launching the embed (getEmbedCommand in its daemon starter)
    const embed = c.embedPackagePath ? ['uv', 'run', '--directory', c.embedPackagePath, 'hindsight-embed'] : ['uvx', `hindsight-embed@${c.embedVersion || 'latest'}`]
    // Starts the daemon when it is down; a no-op once the dashboard answers
    const r = await $.process.run([...embed, '-p', profile, 'ui', 'start', '--hostname', '127.0.0.1'], { timeoutMs: 180000 })
    // The embed records the dashboard's port per profile next to its logs, but only when its own start saw the page answer; its default is the daemon's port plus 10000
    const recorded = (await $.fs.read(`${await $.env.get('HOME')}/.hindsight/profiles/${profile}.ui.port`).catch(() => '')).trim()
    let port = /^\d+$/.test(recorded) ? Number(recorded) : (c.apiPort ?? DEFAULT_PORT) + 10000
    if (r.exitCode !== 0) {
      // Rich draws the embed's errors as a panel after its progress frames, the CLI's on stdout and the manager's on stderr:
      // keep from the first ✗ title, without the borders and the padding
      const said = `${r.stderr}\n${r.stdout}`.replace(/[\u2500-\u257f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^.*?(?=✗)/, '')
      // The embed waits 30 s for the page, then exits 1 and leaves npx running: a first download of the dashboard package outlasts that wait.
      // Its title names the port it tried, which a timed-out start never records
      const timedOut = /UI Failed \(Timeout\) \(:(\d+)\)/.exec(said)
      if (timedOut) {
        port = Number(timedOut[1])
        $.ui.toast('the dashboard has not answered yet, waiting up to 90 s more…')
      }
      if (!timedOut || !(await dashboardUp($, port))) {
        $.ui.toast(`could not start the memory dashboard: ${said.slice(-200) || `exit ${r.exitCode}, no output`}`)
        return
      }
    }
    probed = null
    $.ui.invalidate('ui.render')
    await openTarget($, `http://localhost:${port}`, 'memory dashboard')
  } catch (err) {
    $.ui.toast(`could not open the memory dashboard: ${err instanceof Error ? err.message : String(err)}`)
  } finally {
    openingMemory = false
  }
}

async function openBoard($: EngineInterface, file: string): Promise<void> {
  try {
    if (!(await $.fs.exists(file))) {
      $.ui.toast('Ponytail has not built the board yet; it writes it after the first turn')
      return
    }
    await openTarget($, file, 'board')
  } catch (err) {
    $.ui.toast(`could not open the board: ${err instanceof Error ? err.message : String(err)}`)
  }
}

// register.tsx's session.start and SessionStart hooks call this, since a plugin may hook session.start once;
// a /clear also restarts the counters, as SessionUsage.startedAt does
export async function syncMeter($: EngineInterface, reset: boolean): Promise<void> {
  const commands = (await $.command.list()).map(c => c.name)
  const home = await $.env.get('HOME')
  const config = (await $.env.get('CLAUDE_CONFIG_DIR')) ?? (home ? `${home}/.claude` : null)
  const levelPath = config ? `${config}/.ponytail-active` : null
  const xdg = (await $.env.get('XDG_CONFIG_HOME')) ?? (home ? `${home}/.config` : null)
  const boardPath = xdg && commands.includes(PONYTAIL) ? `${xdg}/ponytail/band/board.html` : null
  const hindsight = (await $.env.get('HINDSIGHT_CONFIG')) ?? (home ? `${home}/.hindsight/coding-agent.json` : null)
  // Each optional read has its own fallback: one that fails would otherwise take the menus away with it
  const [hasCheck, memoryConfig] = await Promise.all([hasCheckScript($), hindsight && (await $.fs.exists(hindsight).catch(() => true)) ? hindsight : null])
  const details = (await $.store.get('details').catch(() => false)) === true
  const agentsOpen = (await $.store.get('agentsOpen').catch(() => false)) === true
  await update($, meter, prev => ({ ...(reset ? EMPTY : prev), commands, levelPath, boardPath, hasCheck, memoryConfig, details, agentsOpen }))
  // Not on a /clear, where the engine may still answer for the session it ends
  if (!reset) await refresh($).catch(() => undefined)
}

const plus = (t: Tokens, u: TurnUsage): Tokens => ({
  input: t.input + u.input_tokens,
  output: t.output + u.output_tokens,
  cacheRead: t.cacheRead + u.cache_read_input_tokens,
  cacheWrite: t.cacheWrite + u.cache_creation_input_tokens,
})
// As in refresh: a /clear during a read, so what was read or counted is of the session before it
const isOver = (startedAt: number | null, now: Meter) => startedAt !== null && now.startedAt !== startedAt
// Per request, so the figures move during a turn. The usage is read with it: a restarted count is cleared before the request is added
async function countTokens($: EngineInterface, u: TurnUsage): Promise<void> {
  const { startedAt } = await read($, meter)
  const r = await readUsage($)
  await update($, meter, prev => {
    if (isOver(startedAt, prev)) return prev
    const m = r ? withUsage(prev, r) : prev
    return { ...m, tokens: plus(m.tokens, u) }
  })
}
const countedTurns = new Set<string>()

export function registerMeter(on: On): void {
  registerCharts(on)
  on('turn.step', async function* ($, e, next) {
    const r = yield* next(e)
    if (r.usage) {
      // Marked only once it is counted: the turn's end makes up for one that was not
      await countTokens($, r.usage).then(() => countedTurns.add(e.turnId)).catch(() => undefined)
    }
    return r
  })

  on('turn.complete', async ($, e, next) => {
    const { startedAt } = await read($, meter)
    const r = e.agentId === undefined ? await readUsage($) : null
    const turn = { isOver: false }
    // The engine hides the requests of a command that this mod's own menu ran as a fork, so its end brings them all
    const missed = countedTurns.delete(e.turnId) ? undefined : e.usage
    await update($, meter, prev => {
      turn.isOver = isOver(startedAt, prev)
      if (turn.isOver) return prev
      const now = r ? withUsage(prev, r) : prev
      const m = missed ? { ...now, tokens: plus(now.tokens, missed) } : now
      if (e.agentId !== undefined) {
        if (!(e.agentId in m.running)) return m
        const { [e.agentId]: _, ...running } = m.running
        return { ...m, running, done: m.done + 1 }
      }
      return { ...m, turns: m.turns + 1, busyMs: m.busyMs + e.durationMs }
    })
    if (!turn.isOver) await countTurn($, e.usage, r?.usage ?? null)
    return next(e)
  }).catch(($, e, next) => next(e))

  on('agent.spawn', async ($, e, next) => {
    const r = await next(e)
    const { agentId } = r
    // A resumed agent was already counted done once; it is not a new run
    if (agentId !== undefined && e.resume === undefined) await update($, meter, m => ({ ...m, running: { ...m.running, [agentId]: { model: r.model, type: clean(e.subagentType) } } }))
    return r
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const m = await read($, meter)
    const ponytail = m.commands.includes(PONYTAIL)
    const [active, hindsight, below] = await Promise.all([ponytail && m.levelPath ? readLevel($, m.levelPath) : null, m.memoryConfig ? readMemory($, m.memoryConfig) : null, next(e)])
    const memory = m.memoryConfig ? await memoryState($, next.signal, hindsight) : null
    const { Box, Text, Button, Select } = $.ui.resolve(e)
    // Only Desktop is known to draw the pills well, so every other surface keeps the figures as text
    const Svg = e.surface === 'desktop' ? $.ui.resolve(e).Svg : null
    const { boardPath, memoryConfig } = m
    const actions = [
      ...COMMANDS.filter(c => m.commands.includes(c.command)).map(c => ({ value: c.value, label: c.label, tip: c.tip, run: () => runCommand($, c.command) })),
      ...(boardPath ? [{ value: 'board', label: 'Board', tip: "Open Ponytail's task board.", run: () => openBoard($, boardPath) }] : []),
      ...(m.hasCheck ? [{ value: 'check', label: 'Check', tip: 'Run `pnpm check` in this folder.', run: () => check($) }] : []),
    ]
    const level = active ?? 'off'
    const running = Object.entries(m.running)
    const hasMore = m.details && (m.turns > 0 || Boolean(m.costUsd))
    if (Svg) {
      const resets = m.limits.flatMap(l => {
        const at = resetAt(l)
        return at ? [{ kind: l.kind, label: quotaLabel(l.kind), at }] : []
      })
      const figures = [...pills(m), ...(running.length + m.done > 0 ? [agentsPill(running.length, m.done)] : []), ...(hasMore ? morePills(m, elapsed(m.busyMs), resets) : [])]
      const agents = m.agentsOpen ? running.map(([id, a]) => agentPill(id, a.type, family(a.model))) : []
      const ui = { Box, Text }
      const row = (key: string, list: Pill[]) => (
        <Box key={key} flexDirection="row" flexWrap="wrap" gap="xs">
          {list.map(p => withTip(ui, p.key, <Svg key={p.key} source={p.source} alt={p.alt} />, p.tip))}
        </Box>
      )
      // `plain` takes Desktop's grey chip away and leaves its highlight and focus ring
      const control = (key: string, label: string, source: string, tip: string, onPress: () => unknown) =>
        withTip(ui, key, <Button key={key} plain label={label} onPress={() => onPress()}><Svg source={source} alt={label} /></Button>, tip)
      const show = (menu: Meter['menu']) => update($, meter, prev => ({ ...prev, menu: prev.menu === menu ? null : menu }))
      const pick = async (run: () => unknown) => {
        await update($, meter, prev => ({ ...prev, menu: null }))
        await run()
      }
      return (
        <Box flexDirection="column">
          <Box key="band" flexDirection="column" gap="sm">
            {row('pills', figures)}
            {agents.length > 0 ? row('agents-row', agents) : null}
            <Box key="controls" flexDirection="row" flexWrap="wrap" gap="xs">
              {ponytail ? control('level', `Level: ${level}`, controlPill('Level', { value: level, isMenu: true, isOn: m.menu === 'level' }), level === 'n/a' ? 'Ponytail: its level file could not be read or names no known level. Press to choose a level.' : 'Ponytail: how hard Claude aims for the smallest change. Press to choose.', () => show('level')) : null}
              {actions.length > 0 ? control('actions', 'Actions', controlPill('Actions', { isMenu: true, isOn: m.menu === 'actions' }), `Press to choose a command to run: ${actions.map(a => a.label).join(', ')}.`, () => show('actions')) : null}
              {memoryConfig && memory ? control('memory', `Memory: ${memory}`, controlPill('Memory', { value: memory, dot: MEMORY_TONE[memory] ?? 'idle' }), memoryTip(memory, hindsight), () => openMemory($, memoryConfig)) : null}
              {control('details', m.details ? 'Less' : 'More', controlPill(m.details ? 'Less' : 'More', { isOn: m.details }), `${m.details ? 'Hide' : 'Show'} the weekly quota, the turns, the agent time and when each quota resets.`, () => toggle($, 'details'))}
              {control('charts', 'Charts', controlPill('Charts'), 'Open or close a panel with the context per turn and the tokens per model.', () => toggleCharts($))}
              {running.length > 0 ? control('agents', m.agentsOpen ? 'Hide agents' : 'Agents', controlPill('Agents', { isOn: m.agentsOpen }), `${m.agentsOpen ? 'Hide' : 'List'} the running subagents.`, () => toggle($, 'agentsOpen')) : null}
            </Box>
            {m.menu === 'level' && ponytail ? (
              <Box key="level-menu" flexDirection="row" flexWrap="wrap" gap="xs">
                {LEVELS.map(l => control(`level:${l}`, l, controlPill(l, { isOn: l === level }), l === 'off' ? 'Turn Ponytail off.' : `Set Ponytail to ${l}.`, () => pick(() => runCommand($, PONYTAIL, l))))}
              </Box>
            ) : null}
            {m.menu === 'actions' && actions.length > 0 ? (
              <Box key="actions-menu" flexDirection="row" flexWrap="wrap" gap="xs">
                {actions.map(a => control(`action:${a.value}`, a.label, controlPill(a.label), a.tip, () => pick(a.run)))}
              </Box>
            ) : null}
          </Box>
          {below}
        </Box>
      )
    }
    const tiles: { key: string; label: string; value: string; sub?: string; color?: 'error' | 'warning'; isDim?: boolean }[] = [
      { key: 'cost', label: 'cost', value: m.costUsd === null ? 'n/a' : `$${m.costUsd.toFixed(2)}`, isDim: m.costUsd === null },
      { key: 'tokens', label: 'tokens', value: `${short(m.tokens.input + m.tokens.cacheWrite)} in · ${short(m.tokens.output)} out`, sub: `${short(m.tokens.cacheRead)} cached` },
      { key: 'turns', label: 'turns', value: `${m.turns}` },
      { key: 'time', label: 'agent time', value: elapsed(m.busyMs) },
      ...m.limits.map(l => {
        const tone = quotaTone(l.percentUsed), at = resetAt(l)
        return { key: `limit-${l.kind}`, label: `${quotaLabel(l.kind)} quota`, value: `${l.percentUsed}%`, sub: at && `resets ${at}`, color: tone === 'success' ? undefined : tone }
      }),
    ]
    return (
      // The engine's own tree (`below`) refuses to sit under a Box with `width`, so the root has none
      <Box flexDirection="column">
        <Box key="controls" flexDirection="row" flexWrap="wrap" columnGap={2}>
          {m.contextPercent === null ? (
            <Text key="context" dimColor>context n/a</Text>
          ) : (
            <Text key="context" tabular color={contextTone(m.contextPercent)}>{`context ${Math.round(m.contextPercent)}%`}</Text>
          )}
          {m.cache ? (
            <Text key="cache" tabular color={m.cache.isLow ? 'warning' : undefined} dimColor={!m.cache.isLow}>{cacheText(m.cache)}</Text>
          ) : null}
          {m.isStale ? <Text key="stale" color="warning">not updating</Text> : null}
          {ponytail ? (
            <Select key="level" label="Level" options={(level === 'n/a' ? [level, ...LEVELS] : LEVELS).map(l => ({ value: l, label: l }))} value={level} onSelect={l => { if (l !== 'n/a') void runCommand($, PONYTAIL, l) }} />
          ) : null}
          {actions.length > 0 ? (
            // value stays '' so the control reads as a menu; picking '…' does nothing
            <Select key="actions" label="Actions" options={[{ value: '', label: '…' }, ...actions.map(a => ({ value: a.value, label: a.label }))]} value="" onSelect={v => void actions.find(a => a.value === v)?.run()} />
          ) : null}
          {memoryConfig && memory ? (
            <Button key="memory" plain onPress={() => openMemory($, memoryConfig)}>
              <Text key="memory-state" color={MEMORY_TONE[memory]} dimColor={!(memory in MEMORY_TONE)}>{`Memory · ${memory}`}</Text>
            </Button>
          ) : null}
          <Button key="details" plain label={m.details ? 'Less' : 'More'} onPress={() => toggle($, 'details')} />
          <Button key="charts" plain label="Charts" onPress={() => toggleCharts($)} />
        </Box>
        {hasMore ? (
          <Box key="metrics" flexDirection="row" flexWrap="wrap" columnGap={3} rowGap={1}>
            {tiles.map(t => (
              <Box key={`tile-${t.key}`} flexDirection="column">
                <Text size="caption" dimColor>{t.label}</Text>
                <Text weight="semibold" tabular color={t.color} dimColor={t.isDim}>{t.value}</Text>
                {t.sub ? <Text size="caption" dimColor tabular>{t.sub}</Text> : null}
              </Box>
            ))}
          </Box>
        ) : null}
        {running.length + m.done > 0 ? (
          <Box key="agents-row" flexDirection="column">
            <Box flexDirection="row" columnGap={1}>
              <Text wrap="truncate-end">{`agents · ${running.length} running · ${m.done} done`}</Text>
              <Button key="agents" plain label={m.agentsOpen ? '▾' : '▸'} onPress={() => toggle($, 'agentsOpen')} />
            </Box>
            {m.agentsOpen
              ? running.map(([id, a]) => (
                  <Box key={`agent-${id}`} paddingLeft={2}>
                    <Text wrap="truncate-end">{`${a.type} · ${family(a.model)}`}</Text>
                  </Box>
                ))
              : null}
          </Box>
        ) : null}
        {below}
      </Box>
    )
  }).catch(($, e, next) => next(e))
}
