export type StepState = 'todo' | 'done' | 'skip'
export type Step = { text: string; state: StepState; reason?: string }
export type Board = { playbook: string; steps: Step[]; current: number }

export type Tokens = { input: number; output: number; cacheRead: number; cacheWrite: number }
// minutesLeft is null without a reset time, for a window of unknown length, and where no Desktop draws the pills
export type Limit = { kind: string; percentUsed: number; resetsAt?: string; minutesLeft: number | null }
// The main conversation's prompt cache. Whole minutes, so an idle band redraws once a minute; 0 is a cold one
export type Cache = { minutesLeft: number; isLow: boolean; recacheTokens: number | null }
export type Meter = {
  // SessionUsage.startedAt as last read; a new value means the engine restarted the count
  startedAt: number | null
  costUsd: number | null
  tokens: Tokens
  turns: number
  busyMs: number
  contextPercent: number | null
  limits: Limit[]
  cache: Cache | null
  // The timer's last few readings failed, so the cost, context, limits and cache may be out of date
  isStale: boolean
  // agentId to model and agent type, for the subagents still running
  running: Record<string, { model: string; type: string }>
  done: number
  // Names from $.command.list(), so a button whose command is absent is hidden
  commands: string[]
  levelPath: string | null
  // Ponytail's task board page, set when Ponytail is installed; its band module rebuilds the file after every turn
  boardPath: string | null
  hasCheck: boolean
  // Hindsight coding memory's config file, when it is installed; its kill switch is read on every draw, as the Level file is
  memoryConfig: string | null
  // Persisted in $.store: the metrics row shown, and the running agents listed one per line
  details: boolean
  agentsOpen: boolean
  // Which control's choices are shown in Desktop, where they are a row of pills
  menu: 'level' | 'actions' | null
}

// Percent of the context window at the end of each main turn, oldest first; the last reading in tokens; and each model's tokens
export type Charts = {
  turns: number[]
  context: { tokens: number; window: number } | null
  models: Record<string, { fresh: number; output: number; cached: number }>
}

declare module 'claude-code' {
  interface PluginState {
    jstack: { board: Board | null; meter: Meter; charts: Shaped<Charts> }
  }
}
