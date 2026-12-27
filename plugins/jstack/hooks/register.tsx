import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Board, Step } from '../types'
import { registerMeter, syncMeter, watchUsage } from './meter'
import { stepPill } from './pills'
import { withTip } from './tip'

const board = atom({ plugin: 'jstack', key: 'board' } as const, null)
const OPS = 'set (playbook, steps), done (index), skip (index, reason), add (text), show'
const MARK = { todo: ' ', done: 'x', skip: '-' } as const
const STATES = new Set(Object.keys(MARK))
const NO_LIST = 'no list yet; call set first'
type Op = { op: 'set'; playbook: string; steps: string[] } | { op: 'done' | 'skip'; index: number; reason?: string } | { op: 'add'; text: string } | { op: 'show' }
function isStep(x: unknown): x is Step {
  if (typeof x !== 'object' || x === null) return false
  const s = x as Record<string, unknown>
  return typeof s.text === 'string' && typeof s.state === 'string' && STATES.has(s.state) && (s.reason === undefined || typeof s.reason === 'string')
}

// A kept value comes back from the transcript, which an older build wrote or anyone can edit
function toBoard(x: unknown): Board | null {
  if (typeof x !== 'object' || x === null) return null
  const b = x as Record<string, unknown>
  if (typeof b.playbook !== 'string' || !Array.isArray(b.steps) || !b.steps.every(isStep)) return null
  return normalize(b.playbook, b.steps)
}
function normalize(playbook: string, steps: Step[]): Board {
  const current = steps.findIndex(s => s.state === 'todo')
  return { playbook, steps, current: current === -1 ? steps.length : current }
}
function show(b: Board): string {
  const lines = b.steps.map((s, i) =>
    `${i + 1}. [${MARK[s.state]}] ${s.text}${s.state === 'skip' && s.reason ? ` (skip: ${s.reason})` : ''}`)
  return [b.playbook, ...lines].join('\n')
}
function rowText(b: Board, columns: number): string {
  const done = b.steps.filter(s => s.state === 'done').length
  const step = b.steps[b.current]
  const text = step
    ? `${b.playbook} · step ${b.current + 1}/${b.steps.length} · ${done} done: ${step.text}`
    : `${b.playbook} · ${b.steps.length}/${b.steps.length} finished · ${done} done`
  return cut(text, columns)
}
// Measure and cut by code point, not UTF-16 unit, so a wide character is never split
function cut(text: string, columns: number): string {
  const cps = Array.from(text)
  return cps.length > columns ? cps.slice(0, Math.max(0, columns - 1)).join('') + '…' : text
}
// A control character makes the engine refuse the whole band, and a line break splits the row
const clean = (s: string) => s.replace(/[\s\p{Cc}]+/gu, ' ').trim()
function parse(input: Record<string, unknown>, size: number): Op | string {
  const str = (k: string) => (typeof input[k] === 'string' && clean(input[k] as string)) || undefined
  switch (input.op) {
    case 'set': {
      const playbook = str('playbook')
      const steps = (Array.isArray(input.steps) ? input.steps : []).map(s => (typeof s === 'string' ? clean(s) : ''))
      return playbook && steps.length && steps.every(s => s !== '')
        ? { op: 'set', playbook, steps }
        : 'set needs playbook (string) and steps (non-empty string array)'
    }
    case 'done':
    case 'skip': {
      if (size === 0) return NO_LIST
      const index = Number(input.index)
      if (!Number.isInteger(index) || index < 1 || index > size) return `${input.op} needs index between 1 and ${size}`
      if (input.op === 'skip' && !str('reason')) return 'skip needs reason (string)'
      return { op: input.op, index, reason: str('reason') }
    }
    case 'add': {
      if (size === 0) return NO_LIST
      const text = str('text')
      return text ? { op: 'add', text } : 'add needs text (string)'
    }
    case 'show':
      return size === 0 ? NO_LIST : { op: 'show' }
    default:
      return `unknown op ${JSON.stringify(input.op)}; valid ops: ${OPS}`
  }
}
function apply(prev: Board | null, op: Op): Board | null {
  if (op.op === 'set') return normalize(op.playbook, op.steps.map(text => ({ text, state: 'todo' as const })))
  if (!prev || op.op === 'show') return prev
  if (op.op === 'add') return normalize(prev.playbook, [...prev.steps, { text: op.text, state: 'todo' }])
  const steps = prev.steps.map((s, i) => (i === op.index - 1 ? { ...s, state: op.op, reason: op.reason } : s))
  return normalize(prev.playbook, steps)
}
const list = async ($: EngineInterface): Promise<Board | null> => toBoard(await read($, board))
// shortcut: one-off cleanup of the lists that builds before 2026-12-22 stored, one key per session; delete after 2027-03
async function dropStoredLists($: EngineInterface): Promise<void> {
  const old = (await $.store.keys()).filter(k => k.startsWith('steps:'))
  await Promise.all(old.map(k => $.store.delete(k)))
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    // First: a call below that fails ends this hook, and without the timer the cache countdown would stand still
    watchUsage($)
    await $.tool.register({
      name: 'step',
      description:
        'Mirror the j-mode playbook todolist into the band above the prompt. Call with op "set" (playbook, steps) when you open the todolist, ' +
        'then "done" (index) or "skip" (index, reason) per step, "add" (text) for a new step, "show" to print it. Indexes start at 1. No model call, nothing runs.',
      inputSchema: {
        type: 'object',
        required: ['op'],
        properties: {
          op: { type: 'string', enum: ['set', 'done', 'skip', 'add', 'show'] },
          playbook: { type: 'string', description: 'The playbook name, for set.' },
          steps: { type: 'array', items: { type: 'string' }, description: 'The step texts in order, for set.' },
          index: { type: 'integer', minimum: 1, description: 'The step number, for done and skip.' },
          reason: { type: 'string', description: 'Why the step is skipped, for skip.' },
          text: { type: 'string', description: 'The new step, for add.' },
        },
      },
      isDeferred: false,
    })
    await syncMeter($, false)
    void dropStoredLists($).catch(() => undefined)
    return next(e)
  }).catch(($, e, next) => next(e))

  // These three reset $.state. The engine brings the list and the charts back after a resume or a fork (lasts); the meter is re-read here
  on('classic.SessionStart', { source: ['clear', 'resume', 'fork'] }, async ($, e, next) => {
    await syncMeter($, e.source === 'clear')
    return next(e)
  }).catch(($, e, next) => next(e))

  // The summary may drop the step calls. A row, not a prompt.compose section: the engine keeps
  // sending the section a thread started with, so the model would read an outdated list
  on('classic.SessionStart', { source: 'compact' }, async ($, e, next) => {
    const r = await next(e)
    // A subagent's own compaction raises this too, and the list is the main session's
    const b = e.agent_id === undefined ? await list($) : null
    if (!b || b.steps.length === 0) return r
    const text = `The playbook todolist at this compaction, as the jstack step band shows it:\n${show(b)}`
    return { ...r, additionalContext: [...(r.additionalContext ?? []), text] }
  }).catch(($, e, next) => next(e))

  on('tool.call', { tool: 'mcp__jstack__step' }, async ($, e) => {
    if (e.agentId !== undefined) return { result: 'step: ignored; the band shows the main session only, keep your own todolist' }
    // The tool's arguments arrive flat on the event beside `tool`, so the event is the input
    const input = e as unknown as Record<string, unknown>
    // Parse and apply inside the updater, so two calls in one turn both land
    const out: { refusal: string | null } = { refusal: null }
    const after = await update($, board, kept => {
      const prev = toBoard(kept)
      // update reruns this on a version miss, so a refusal from the first pass must not survive
      out.refusal = null
      const op = parse(input, prev?.steps.length ?? 0)
      if (typeof op === 'string') {
        out.refusal = op
        return prev
      }
      return apply(prev, op)
    }, { lasts: 'transcript' })
    if (out.refusal !== null) return { result: `step: ${out.refusal}` }
    return { result: after ? show(after) : `step: ${NO_LIST}` }
  }).catch(($, e, next) => ({ result: `step: the tool failed (${next.error.kind}); call show to read the list` }))

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const b = await list($)
    if (!b || b.steps.length === 0) return next(e)
    const { Box, Text } = $.ui.resolve(e)
    const below = await next(e)
    if (e.surface === 'desktop') {
      const { Svg } = $.ui.resolve(e)
      const p = stepPill(b)
      // The widest pill takes about 40 columns
      const text = cut(b.steps[b.current]?.text ?? 'All steps finished', Math.max(20, e.props.bodyColumns - 40))
      return (
        <Box flexDirection="column">
          <Box key="step-row" flexDirection="row" alignItems="center" gap="sm">
            {withTip({ Box, Text }, p.key, <Svg key={p.key} source={p.source} alt={p.alt} />, p.tip, 'below')}
            <Text wrap="truncate-end">{text}</Text>
          </Box>
          {below}
        </Box>
      )
    }
    return (
      <Box flexDirection="column">
        <Text color="suggestion" wrap="truncate-end">{rowText(b, e.props.bodyColumns)}</Text>
        {below}
      </Box>
    )
  }).catch(($, e, next) => next(e))

  registerMeter(on)
}
