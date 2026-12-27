import { atom, read, update } from 'claude-code'
import type { EngineInterface, On, SessionUsage, TurnUsage } from 'claude-code'

import type { Charts } from '../types'
import { EMPTY } from './empty'

const PANE = 'jstack-charts'
const TURNS = 40
const NONE: Charts = { turns: [], context: null, models: {} }
const charts = atom({ plugin: 'jstack', key: 'charts' } as const, NONE, { shape: 'charts-1' })
const meter = atom({ plugin: 'jstack', key: 'meter' } as const, EMPTY)

export const short = (n: number) => (n < 1000 ? `${n}` : n < 1e6 ? `${(n / 1e3).toFixed(1)}k` : `${(n / 1e6).toFixed(1)}M`)
// A control character makes the engine refuse the whole band, and a line break splits the row
export const clean = (s: string) => s.replace(/[\s\p{Cc}]+/gu, ' ').trim()
export const esc = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
const nameOf = (model: string) => model.replace(/\p{Cc}+/gu, ' ').replace(/^.*?claude-/, '')

// The turn's own figures. usage is null for a subagent's turn, whose context is not the main one
export async function countTurn($: EngineInterface, spent: TurnUsage | undefined, usage: SessionUsage | null): Promise<void> {
  const { percent, tokens, window } = usage?.context ?? {}
  if (!spent && percent === undefined) return
  await update($, charts, prev => {
    const next = { ...prev }
    if (percent !== undefined) {
      next.turns = [...prev.turns, percent].slice(-TURNS)
      next.context = tokens === undefined || window === undefined ? null : { tokens, window }
    }
    if (spent) {
      const m = prev.models[spent.model] ?? { fresh: 0, output: 0, cached: 0 }
      next.models = {
        ...prev.models,
        [spent.model]: {
          fresh: m.fresh + spent.input_tokens + spent.cache_creation_input_tokens,
          output: m.output + spent.output_tokens,
          cached: m.cached + spent.cache_read_input_tokens,
        },
      }
    }
    return next
  }, { lasts: 'transcript' })
}
export async function toggleCharts($: EngineInterface): Promise<void> {
  try {
    const opened = (await $.ui.panes()).find(p => p.id === PANE)
    // Closed even behind another panel's tab: only a new one comes to the front
    if (opened) await $.ui.close({ id: PANE })
    if (opened?.isShown) return
    if ((await $.ui.open({ id: PANE, title: 'Charts', closeOnEscape: true })).isPlaced) return
    await $.ui.close({ id: PANE }) // left open, it would appear unasked once an app that draws panels attaches
    $.ui.toast('the charts cannot be shown here')
  } catch (err) {
    $.ui.toast(`could not open or close the charts: ${err instanceof Error ? err.message : String(err)}`)
  }
}

const W = 560
// Given to the Svg too: without one Desktop drew these about 150 px high, whatever the types say of the markup's own height
const CONTEXT_H = 212
const modelsHeight = (rows: number) => 48 + rows * 28
// The drawing has its own surface, so its inks stay readable when the app's theme and the system's differ
const svg = (h: number, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${h}" width="${W}" height="${h}" font-family="system-ui, sans-serif" font-size="12"><style>
.s{fill:#fff}.t{fill:#191919}.m{fill:#666}.b{fill:#257de0}.g{stroke:#e7e7e7}.a{stroke:#c2c2c2}.r{stroke:#666}.o{paint-order:stroke;stroke:#fff;stroke-width:3px}.h{fill:transparent}.h:hover{fill:#19191914}
@media (prefers-color-scheme: dark){.s{fill:#191919}.t{fill:#efefef}.m{fill:#9c9c9c}.b{fill:#338ced}.g{stroke:#303030}.a{stroke:#474747}.r{stroke:#9c9c9c}.o{stroke:#191919}.h:hover{fill:#efefef1f}}
</style><rect class="s" width="${W}" height="${h}" rx="8"/>${body}</svg>`

function contextChart(turns: number[], newest: string): string {
  const top = 24, base = 184, left = 44, right = W - 16
  const y = (p: number) => base - ((base - top) * Math.min(100, p)) / 100
  const slot = (right - left) / Math.max(turns.length, 12)
  const w = Math.min(24, slot - 2)
  const last = turns.length - 1
  const grid = [0, 25, 50, 75, 100].map(p => `<line class="${p ? 'g' : 'a'}" x1="${left}" x2="${right}" y1="${y(p)}" y2="${y(p)}"/><text class="m" x="${left - 8}" y="${y(p) + 4}" text-anchor="end">${p}%</text>`)
  const bars = turns.map((p, i) => {
    const x = left + slot * i + (slot - w) / 2, r = Math.min(4, w / 2, base - y(p))
    return `<path class="b" d="M${x} ${base}V${y(p) + r}q0 ${-r} ${r} ${-r}h${w - 2 * r}q${r} 0 ${r} ${r}V${base}Z"/>`
  })
  // Clear of the latest bar's own label, which is at the left early in a session
  const label = turns.length < 6 ? `x="${right}" text-anchor="end"` : `x="${left + 4}"`
  const limit = `<line class="r" x1="${left}" x2="${right}" y1="${y(85)}" y2="${y(85)}" stroke-width="1.5" stroke-dasharray="6 4"/><text class="m o" ${label} y="${y(85) - 5}">nearly full, 85%</text>`
  const now = `<text class="t o" x="${left + slot * (last + 0.5)}" y="${y(turns[last]!) - 6}" text-anchor="middle" font-weight="600">${turns[last]}%</text>`
  const hits = turns.map((p, i) => `<rect class="h" x="${left + slot * i}" y="${top}" width="${slot}" height="${base - top}"><title>${i === last ? newest : last - i === 1 ? '1 turn ago' : `${last - i} turns ago`}: ${p}%</title></rect>`)
  // Under the last bar, which is far from the right edge early in a session; `older` needs room beside it
  const ends = `${turns.length < 4 ? '' : `<text class="m" x="${left}" y="203">older</text>`}<text class="m" x="${Math.max(left + 60, left + slot * turns.length)}" y="203" text-anchor="end">${newest.toLowerCase()}</text>`
  return svg(CONTEXT_H, [...grid, ...bars, limit, now, ...hits, ends].join(''))
}
type Row = [name: string, fresh: number, output: number, cached: number]
const HEADS = ['New input', 'Output', 'Cached input']
// A scale per column: cached input runs to hundreds of times the output
function modelChart(rows: Row[]): string {
  const first = 128, step = (W - first - 8) / 3, room = step - 62
  const cells = HEADS.map((head, c) => {
    const x = first + step * c
    const max = Math.max(1, ...rows.map(r => r[c + 1] as number))
    return `<text class="m" x="${x}" y="24">${head}</text>${rows.map((r, i) => {
      const v = r[c + 1] as number, y = 38 + i * 28, w = v ? Math.max(2, (v / max) * room) : 0, k = Math.min(4, w)
      return `<path class="b" d="M${x} ${y}h${w - k}q${k} 0 ${k} ${k}v${14 - 2 * k}q0 ${k} ${-k} ${k}h${k - w}Z"/><text class="t" x="${x + w + 6}" y="${y + 11}">${short(v)}</text><rect class="h" x="${x}" y="${y - 6}" width="${step - 4}" height="26"><title>${esc(r[0])}: ${v.toLocaleString('en-US')} ${head.toLowerCase()} tokens</title></rect>`
    }).join('')}`
  })
  const names = rows.map((r, i) => `<text class="t" x="16" y="${49 + i * 28}">${esc(r[0].replace(/-\d{8}$/, '').slice(0, 16))}</text>`)
  return svg(modelsHeight(rows.length), [...cells, ...names].join(''))
}

export function registerCharts(on: On): void {
  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { turns: finished, context, models } = await read($, charts)
    // Until a turn has ended with a reading, the band's own stands in
    const early = finished.length === 0 ? (await read($, meter)).contextPercent : null
    const turns = early === null ? finished : [early]
    const { Box, Text } = $.ui.resolve(e)
    // The terminal has no Svg, so it gets the same figures as text
    const Svg = e.surface === 'desktop' ? $.ui.resolve(e).Svg : null
    const rows = Object.entries(models)
      .map(([model, t]): Row => [nameOf(model), t.fresh, t.output, t.cached])
      .sort((a, b) => b[1] + b[2] + b[3] - a[1] - a[2] - a[3])
    if (turns.length === 0 && rows.length === 0) return <Text dimColor>The charts start with the first reply.</Text>
    const now = early !== null ? `${early}% full` : turns.length === 0 ? 'No reading yet' : `${turns.at(-1)}% full at the last turn${context ? `: ${short(context.tokens)} of ${short(context.window)} tokens` : ''}`
    const lines = rows.map(([name, fresh, output, cached]) => `${name}: ${short(fresh)} new, ${short(output)} out, ${short(cached)} cached`)
    return (
      <Box flexDirection="column">
        <Text weight="semibold">{early === null ? 'Context at the end of each turn' : 'Context so far'}</Text>
        <Text dimColor>{now}</Text>
        {turns.length === 0 ? null : Svg ? <Svg key="context" height={CONTEXT_H} source={contextChart(turns, early === null ? 'Latest turn' : 'So far')} alt={`Context per turn, oldest first: ${turns.map(p => `${p}%`).join(', ')}`} isInteractive /> : <Text>{turns.map(p => `${p}%`).join(' ')}</Text>}
        {rows.length > 0 ? <Text> </Text> : null}
        {rows.length > 0 ? <Text weight="semibold">Tokens by model, subagents included</Text> : null}
        {Svg && rows.length > 0 ? <Text dimColor>Each column has its own scale</Text> : null}
        {Svg && rows.length > 0 ? <Svg key="models" height={modelsHeight(rows.length)} source={modelChart(rows)} alt={lines.join('; ')} isInteractive /> : lines.map(l => <Text key={l}>{l}</Text>)}
      </Box>
    )
  })
}
