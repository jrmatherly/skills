import type { Meter } from '../types'

// The meter before its first reading, for each file that reads it: the engine wants an atom declared where it is read
export const EMPTY: Meter = {
  startedAt: null,
  costUsd: null,
  tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
  turns: 0,
  busyMs: 0,
  contextPercent: null,
  limits: [],
  cache: null,
  isStale: false,
  running: {},
  done: 0,
  commands: [],
  levelPath: null,
  boardPath: null,
  hasCheck: false,
  memoryConfig: null,
  details: false,
  agentsOpen: false,
  menu: null,
}
