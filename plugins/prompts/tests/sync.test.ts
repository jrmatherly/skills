import { expect, test } from 'claude-code/testing'
import type { EngineInterface, ProcessRunInit, ProcessRunResult } from 'claude-code'
import { syncRepo } from '../hooks/sync'
import { fakeStore } from './fakes'

const repo = 'https://example.com/prompts.git'
const opts = { repo, branch: 'main', dataDir: '/data', refreshHours: 24 }
const HOUR = 3600_000

// A recorded $.process.run; `answer` picks each call's result by its argv.
function fake(store: Record<string, unknown> = {}, now = 10 * HOUR, answer: (argv: readonly string[]) => Partial<ProcessRunResult> | Error = () => ({})) {
  const calls: { argv: readonly string[]; init?: ProcessRunInit }[] = []
  const $ = {
    store: fakeStore(store),
    clock: { now: async () => now },
    process: {
      run: async (argv: readonly string[], init?: ProcessRunInit) => {
        calls.push({ argv, init })
        const a = answer(argv)
        if (a instanceof Error) throw a
        return { exitCode: 0, stdout: '', stderr: '', ...a } as ProcessRunResult
      },
    },
  } as unknown as Pick<EngineInterface, 'store' | 'clock' | 'process'>
  return { $, calls, argvs: () => calls.map(c => c.argv.join(' ')) }
}

test('first sync inits, fetches by URL and resets', async () => {
  const f = fake()
  const status = await syncRepo(f.$, opts)
  expect(f.argvs()).toEqual([
    'git init /data/library',
    `git -C /data/library fetch --depth 1 -- ${repo} main`,
    'git -C /data/library reset --hard FETCH_HEAD',
  ])
  for (const c of f.calls) {
    expect(c.init).toEqual({ env: { GIT_TERMINAL_PROMPT: '0', GIT_SSH_COMMAND: 'ssh -o BatchMode=yes', GCM_INTERACTIVE: 'never' }, timeoutMs: 60_000 })
  }
  expect(status).toEqual({ lastSync: 10 * HOUR, repo, branch: 'main' })
  expect(await f.$.store.get('sync')).toEqual(status)
  expect(await f.$.store.get('sync-claim')).toBeUndefined()
})

test('a fresh sync skips; stale or a changed repo syncs', async () => {
  const sync = { lastSync: 10 * HOUR, repo, branch: 'main' }
  const fresh = fake({ sync }, 11 * HOUR)
  expect(await syncRepo(fresh.$, opts)).toEqual(sync)
  expect(fresh.calls).toHaveLength(0)

  const stale = fake({ sync }, 35 * HOUR)
  expect((await syncRepo(stale.$, opts)).lastSync).toBe(35 * HOUR)
  expect(stale.calls).toHaveLength(3)

  const moved = fake({ sync }, 11 * HOUR)
  expect(await syncRepo(moved.$, { ...opts, repo: 'https://example.com/other.git' })).toEqual({ lastSync: 11 * HOUR, repo: 'https://example.com/other.git', branch: 'main' })
  expect(moved.calls).toHaveLength(3)

  const branch = fake({ sync }, 11 * HOUR)
  await syncRepo(branch.$, { ...opts, branch: 'dev' })
  expect(branch.calls).toHaveLength(3)

  const forced = fake({ sync }, 11 * HOUR)
  await syncRepo(forced.$, { ...opts, force: true })
  expect(forced.calls).toHaveLength(3)
})

test('a failed fetch keeps the error and resolves', async () => {
  const sync = { lastSync: 1, repo, branch: 'main' }
  const f = fake({ sync }, 30 * HOUR, argv => (argv.includes('fetch') ? { exitCode: 128, stderr: 'fatal: could not read Username' } : {}))
  const status = await syncRepo(f.$, opts)
  expect(status.error).toContain('fatal: could not read Username')
  expect(status.lastSync).toBe(1)
  expect(f.argvs().some(a => a.includes('reset'))).toBe(false)
  expect(await f.$.store.get('sync')).toEqual(status)
  expect(await f.$.store.get('sync-claim')).toBeUndefined()
})

test('a rejected process.run resolves with an error', async () => {
  const f = fake({}, 10 * HOUR, () => new Error('git fetch: timed out'))
  const status = await syncRepo(f.$, opts)
  expect(status.error).toContain('timed out')
  expect(await f.$.store.get('sync-claim')).toBeUndefined()
})

test('a live claim from another session skips the run', async () => {
  const live = fake({ 'sync-claim': 10 * HOUR - 60_000 })
  expect(await syncRepo(live.$, opts)).toEqual({ isBusy: true })
  expect(live.calls).toHaveLength(0)

  const old = fake({ 'sync-claim': 10 * HOUR - 6 * 60_000 })
  expect((await syncRepo(old.$, opts)).lastSync).toBe(10 * HOUR)
  expect(old.calls).toHaveLength(3)
})

test('an empty repo runs nothing', async () => {
  const f = fake()
  expect(await syncRepo(f.$, { ...opts, repo: '' })).toEqual({})
  expect(f.calls).toHaveLength(0)
})

test('a repo shaped like an option stays an operand', async () => {
  const f = fake()
  await syncRepo(f.$, { ...opts, repo: '--upload-pack=touch /tmp/pwned' })
  const fetch = f.calls[1]!.argv
  expect(fetch.indexOf('--')).toBeGreaterThan(-1)
  expect(fetch.indexOf('--')).toBeLessThan(fetch.indexOf('--upload-pack=touch /tmp/pwned'))
})

test('a token in a URL is redacted from the stored error', async () => {
  const leak = "fatal: could not read Password for 'https://ghp_secret:x-oauth@github.com': terminal prompts disabled"
  const failed = fake({}, 10 * HOUR, argv => (argv.includes('fetch') ? { exitCode: 128, stderr: leak } : {}))
  const status = await syncRepo(failed.$, opts)
  expect(status.error).toContain("'https://***@github.com'")
  expect(status.error).not.toContain('ghp_secret')
  expect(JSON.stringify(await failed.$.store.get('sync'))).not.toContain('ghp_secret')

  const rejected = fake({}, 10 * HOUR, () => new Error('git fetch https://ghp_secret@github.com/x.git: timed out'))
  const s2 = await syncRepo(rejected.$, opts)
  expect(s2.error).toContain('https://***@github.com/x.git')
  expect(s2.error).not.toContain('ghp_secret')
})

test('refresh 0 pulls only when repo or branch changed, or when forced', async () => {
  const sync = { lastSync: 1, repo, branch: 'main' }
  const kept = fake({ sync }, 1000 * HOUR)
  expect(await syncRepo(kept.$, { ...opts, refreshHours: 0 })).toEqual(sync)
  expect(kept.calls).toHaveLength(0)

  const first = fake({}, 1000 * HOUR)
  await syncRepo(first.$, { ...opts, refreshHours: 0 })
  expect(first.calls).toHaveLength(3)

  const moved = fake({ sync }, 1000 * HOUR)
  await syncRepo(moved.$, { ...opts, refreshHours: 0, branch: 'dev' })
  expect(moved.calls).toHaveLength(3)

  const forced = fake({ sync }, 1000 * HOUR)
  await syncRepo(forced.$, { ...opts, refreshHours: 0, force: true })
  expect(forced.calls).toHaveLength(3)
})

test('a long git error is cut to 500 characters after redaction', async () => {
  const stderr = `fatal: https://ghp_secret@github.com ${'x'.repeat(5000)}`
  const f = fake({}, 10 * HOUR, argv => (argv.includes('fetch') ? { exitCode: 128, stderr } : {}))
  const status = await syncRepo(f.$, opts)
  expect(status.error).toHaveLength(500)
  expect(status.error).toContain('https://***@github.com')
  expect(JSON.stringify(await f.$.store.get('sync'))).not.toContain('ghp_secret')
})
