import type { EngineInterface } from 'claude-code'

// lastSync, repo and branch record the last success; error the last failure since.
export type SyncStatus = { lastSync?: number; repo?: string; branch?: string; error?: string }
// Returned, never stored: another session holds the sync claim, so this call fetched nothing.
export type SyncResult = SyncStatus & { isBusy?: boolean }

const CLAIM_STALE_MS = 5 * 60_000
// GCM_INTERACTIVE: Git Credential Manager opens browser auth even with terminal prompts off.
export const GIT_ENV = { GIT_TERMINAL_PROMPT: '0', GIT_SSH_COMMAND: 'ssh -o BatchMode=yes', GCM_INTERACTIVE: 'never' }

// git echoes a URL's credentials in its errors; the error is stored, toasted and shown by /p status, so it is also capped.
export const masked = (text: string): string => text.replace(/([a-z][a-z0-9+.-]*:\/\/)[^/\s'"]*@/gi, '$1***@').slice(0, 500)
const failed = (prev: SyncStatus, x: unknown): SyncStatus => ({ ...prev, error: masked(String(x)) })

export async function syncRepo(
  $: Pick<EngineInterface, 'store' | 'clock' | 'process'>,
  opts: { repo: string; branch: string; dataDir: string; refreshHours: number; force?: boolean },
): Promise<SyncResult> {
  let prev: SyncStatus = {}
  try {
    prev = ((await $.store.get('sync')) ?? {}) as SyncStatus
    if (!opts.repo) return prev
    const now = await $.clock.now()
    // refreshHours 0: pull only when forced (a sync or a save) or when repo or branch changed
    const isFresh = prev.lastSync !== undefined && prev.repo === opts.repo && prev.branch === opts.branch && (opts.refreshHours === 0 || now - prev.lastSync < opts.refreshHours * 3600_000)
    if (isFresh && !opts.force) return prev

    // Two sessions don't sync at once: a claim younger than CLAIM_STALE_MS is another session's live run.
    const held = await $.store.get('sync-claim', { isVersioned: true })
    if (typeof held.value === 'number' && now - held.value < CLAIM_STALE_MS) return { ...prev, isBusy: true }
    const claim = await $.store.set('sync-claim', now, { ifVersion: held.version })
    if (!claim.isSet) return { ...prev, isBusy: true }

    let status: SyncStatus
    try {
      const error = await fetchRepo($, opts.repo, opts.branch, `${opts.dataDir}/library`)
      status = error ? failed(prev, error) : { lastSync: now, repo: opts.repo, branch: opts.branch }
    } catch (x) {
      status = failed(prev, x)
    } finally {
      await $.store.delete('sync-claim', { ifVersion: claim.version }).catch(() => {}) // a stale claim expires anyway
    }
    await $.store.set('sync', status)
    return status
  } catch (x) {
    return failed(prev, x)
  }
}

// `--` keeps a repo shaped like an option (`--upload-pack=<cmd>`) an operand.
// Fetching by URL ignores any old remote, so a force-push upstream or a changed repo needs no repair.
// `git init` on an existing repository changes nothing, so it runs every time.
async function fetchRepo($: Pick<EngineInterface, 'process'>, repo: string, branch: string, dir: string): Promise<string | undefined> {
  for (const [step, argv] of [
    ['git init', ['git', 'init', dir]],
    ['git fetch', ['git', '-C', dir, 'fetch', '--depth', '1', '--', repo, branch]],
    ['git reset', ['git', '-C', dir, 'reset', '--hard', 'FETCH_HEAD']],
  ] as const) {
    const r = await $.process.run(argv, { env: GIT_ENV, timeoutMs: 60_000 })
    if (r.exitCode !== 0) return `${step} failed (${r.exitCode}): ${r.stderr.trim()}` // the step, not the argv, which holds the URL
  }
  return undefined
}
