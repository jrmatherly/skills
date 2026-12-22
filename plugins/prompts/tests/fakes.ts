import type { EngineInterface, ProcessRunInit, ProcessRunResult } from 'claude-code'

type Store = EngineInterface['store']

// A Map-backed $.store with versions that honours ifVersion, as the kit's mock.store answers only a loaded plugin.
export function fakeStore(entries: Record<string, unknown> = {}): Store {
  let next = 0
  const map = new Map(Object.entries(entries).map(([k, value]) => [k, { value, version: ++next }]))
  const at = (key: string) => map.get(key)?.version ?? 0
  return {
    get: (async (key: string, o?: { isVersioned: true }) => (o ? { value: map.get(key)?.value, version: at(key) } : map.get(key)?.value)) as Store['get'],
    set: (async (key: string, value: unknown, o?: { ifVersion: number }) => {
      if (o && o.ifVersion !== at(key)) return { isSet: false, version: at(key) }
      map.set(key, { value: JSON.parse(JSON.stringify(value)), version: ++next })
      return o ? { isSet: true, version: next } : undefined
    }) as Store['set'],
    delete: (async (key: string, o?: { ifVersion: number }) => {
      if (o && o.ifVersion !== at(key)) return { isDeleted: false, version: at(key) }
      map.delete(key)
      return o ? { isDeleted: true, version: 0 } : undefined
    }) as Store['delete'],
    keys: async () => [...map.keys()],
  }
}

export type Answer = (argv: readonly string[]) => Partial<ProcessRunResult> | Error

// A recorded $.process.run; `answer` picks each call's result by its argv.
export function fakeRun(answer: Answer) {
  const calls: { argv: readonly string[]; init?: ProcessRunInit }[] = []
  const run = async (argv: readonly string[], init?: ProcessRunInit) => {
    calls.push({ argv, init })
    const a = answer(argv)
    if (a instanceof Error) throw a
    return { exitCode: 0, stdout: '', stderr: '', ...a } as ProcessRunResult
  }
  return { run, calls, argvs: () => calls.map(c => c.argv.join(' ')) }
}
