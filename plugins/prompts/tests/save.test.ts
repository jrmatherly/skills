import { expect, test } from 'claude-code/testing'
import type { EngineInterface } from 'claude-code'
import { type Change, openFromFolder, openFromRepo, saveToFolder, saveToRepo } from '../hooks/save'
import { type Answer, fakeRun } from './fakes'

const repo = 'https://example.com/prompts.git'
const opts = { repo, branch: 'main', dataDir: '/data' }
const change: Change = { path: 'p/a.md', base: 'blob1', text: 'mine', subject: 'Update a' }

// A remote the fake git reads: `tips` in the order fetches find them, each commit's blob at the path, and each blob's text.
function remote(over: { tips?: string[]; blobs?: Record<string, string | null>; texts?: Record<string, string>; answer?: Answer } = {}) {
  const tips = [...(over.tips ?? ['tip1'])]
  const blobs: Record<string, string | null> = { HEAD: 'blob1', tip1: 'blob1', ...over.blobs }
  const texts: Record<string, string> = { blob1: 'old', ...over.texts }
  let tip = ''
  let commits = 0
  const f = fakeRun(argv => {
    const special = over.answer?.(argv)
    if (special && (special instanceof Error || Object.keys(special).length)) return special
    const last = argv.at(-1)!
    if (argv.includes('fetch')) { tip = tips.length > 1 ? tips.shift()! : tips[0]!; return {} }
    if (argv.includes('commit')) { commits++; blobs[`mine${commits}`] = 'blobMine'; return {} }
    if (last === 'FETCH_HEAD') return { stdout: `${tip}\n` }
    if (argv.includes('--verify')) {
      const blob = blobs[last.slice(0, last.indexOf(':'))]
      return blob ? { stdout: `${blob}\n` } : { exitCode: 1 }
    }
    if (argv.includes('rev-parse')) return { stdout: `mine${commits}\n` }
    if (argv.includes('cat-file')) return { stdout: texts[last] ?? '' }
    return {}
  })
  const written: Record<string, string | null> = {}
  const $ = {
    process: { run: f.run },
    fs: { write: async (p: string, t: string) => { written[p] = t; return { isSet: true, version: 1 } }, remove: async (p: string) => { written[p] = null } },
  } as unknown as Pick<EngineInterface, 'fs' | 'process'>
  const steps = () => f.argvs().map(a => a.replace(/save-[a-z0-9]+/g, 'save-X'))
  return { $, steps, calls: f.calls, written, commits: () => commits }
}

test('fetches, compares, commits only that path in its own worktree and pushes the commit by hash', async () => {
  const r = remote()
  expect(await saveToRepo(r.$, opts, change)).toEqual({ isSaved: true, base: 'blobMine' })
  expect(r.steps()).toEqual([
    'git init /data/library',
    `git -C /data/library fetch --depth 1 -- ${repo} main`,
    'git -C /data/library rev-parse FETCH_HEAD',
    'git -C /data/library rev-parse --verify --quiet tip1:p/a.md',
    'git -C /data/library cat-file blob blob1',
    'git -C /data/library -c core.symlinks=false worktree prune',
    'git -C /data/library -c core.symlinks=false worktree add --detach /data/save-X tip1',
    'git -C /data/save-X add -A -- p/a.md',
    'git -C /data/save-X commit -m Update a -- p/a.md',
    'git -C /data/save-X rev-parse HEAD',
    `git -C /data/save-X push -- ${repo} mine1:refs/heads/main`,
    'git -C /data/library -c core.symlinks=false worktree remove --force /data/save-X',
    'git -C /data/library rev-parse --verify --quiet mine1:p/a.md',
  ])
  expect(Object.entries(r.written).map(([p, t]) => [p.replace(/save-[a-z0-9]+/, 'save-X'), t])).toEqual([['/data/save-X/p/a.md', 'mine']])
  expect(r.calls.find(c => c.argv.includes('commit'))?.init?.timeoutMs).toBe(120_000)
  expect(r.calls.every(c => c.init?.env?.GIT_TERMINAL_PROMPT === '0')).toBe(true)
})

test('a deletion removes the file and leaves no blob', async () => {
  const r = remote({ answer: argv => (argv.at(-1) === 'mine1:p/a.md' ? { exitCode: 1 } : {}) })
  expect(await saveToRepo(r.$, opts, { ...change, text: null })).toEqual({ isSaved: true, base: null })
  expect(Object.values(r.written)).toEqual([null])
})

test('a prompt changed since it was opened is not written', async () => {
  const r = remote({ blobs: { tip1: 'blob2' }, texts: { blob2: 'theirs' } })
  expect(await saveToRepo(r.$, opts, change)).toEqual({ isChanged: true, theirs: 'theirs', base: 'blob2' })
  expect(r.steps().some(s => s.includes('worktree'))).toBe(false)
  const gone = remote({ blobs: { tip1: null } })
  expect(await saveToRepo(gone.$, opts, change)).toEqual({ isChanged: true, theirs: null, base: null })
})

test('text that is already there counts as saved', async () => {
  const r = remote({ blobs: { tip1: 'blob2' }, texts: { blob2: 'mine' } })
  expect(await saveToRepo(r.$, opts, change)).toEqual({ isSaved: true, base: 'blob2' })
  expect(r.commits()).toBe(0)
  const gone = remote({ blobs: { tip1: null } })
  expect(await saveToRepo(gone.$, opts, { ...change, text: null })).toEqual({ isSaved: true, base: null })
})

test('a refused push is retried once, on the tip that moved', async () => {
  let pushes = 0
  const r = remote({ tips: ['tip1', 'tip2'], blobs: { tip2: 'blob1' }, answer: argv => (argv.includes('push') && pushes++ === 0 ? { exitCode: 1, stderr: 'rejected' } : {}) })
  expect(await saveToRepo(r.$, opts, change)).toEqual({ isSaved: true, base: 'blobMine' })
  expect(r.commits()).toBe(2)
  expect(r.steps().filter(s => s.includes('worktree add')).map(s => s.slice(-4))).toEqual(['tip1', 'tip2'])
})

test('a push refused because the same prompt moved is a change', async () => {
  const r = remote({ tips: ['tip1', 'tip2'], blobs: { tip2: 'blob2' }, texts: { blob2: 'theirs' }, answer: argv => (argv.includes('push') ? { exitCode: 1, stderr: 'rejected' } : {}) })
  expect(await saveToRepo(r.$, opts, change)).toEqual({ isChanged: true, theirs: 'theirs', base: 'blob2' })
})

test('a refused push with the tip unmoved answers the error', async () => {
  const r = remote({ answer: argv => (argv.includes('push') ? { exitCode: 1, stderr: 'permission denied' } : {}) })
  expect(await saveToRepo(r.$, opts, change)).toEqual({ error: 'git push failed (1): permission denied' })
  expect(r.commits()).toBe(1)
})

test('a refused signature or a lost network answers the error and removes the worktree', async () => {
  for (const [step, answer] of [['commit', { exitCode: 128, stderr: 'failed to sign' }], ['push', new Error('git push: timed out')]] as const) {
    const r = remote({ answer: argv => (argv.includes(step) ? answer : {}) })
    expect(await saveToRepo(r.$, opts, change)).toEqual({ error: expect.stringMatching(/failed to sign|timed out/) })
    expect(r.steps()).toContain('git -C /data/library -c core.symlinks=false worktree remove --force /data/save-X')
  }
  const offline = remote({ answer: argv => (argv.includes('fetch') ? { exitCode: 128, stderr: 'could not resolve host' } : {}) })
  expect(await saveToRepo(offline.$, opts, change)).toEqual({ error: 'git fetch failed (128): could not resolve host' })
  expect(offline.steps().some(s => s.includes('worktree'))).toBe(false)
})

test('credentials in the URL never reach the error', async () => {
  const stderr = "fatal: unable to access 'https://me:ghp_secret@example.com/p.git'"
  for (const step of ['fetch', 'push']) {
    const r = remote({ answer: argv => (argv.includes(step) ? { exitCode: 128, stderr } : {}) })
    const out = JSON.stringify(await saveToRepo(r.$, { ...opts, repo: 'https://me:ghp_secret@example.com/p.git' }, change))
    expect(out).toContain('https://***@example.com')
    expect(out).not.toContain('ghp_secret')
  }
})

test('a new prompt whose file now exists is a change, not an overwrite', async () => {
  const r = remote()
  expect(await saveToRepo(r.$, opts, { ...change, base: null })).toEqual({ isChanged: true, theirs: 'old', base: 'blob1' })
  expect(r.commits()).toBe(0)
})

test('a path with .. is refused and runs no git', async () => {
  const r = remote()
  expect(await saveToRepo(r.$, opts, { ...change, path: 'p/../../x.md' })).toEqual({ error: expect.stringContaining('..') })
  expect(await saveToFolder(r.$, { ...change, path: '/p/../x.md' })).toEqual({ error: expect.stringContaining('..') })
  expect(r.steps()).toEqual([])
  expect(r.written).toEqual({})
})

test('opening takes the text from the blob whose hash it returns', async () => {
  const r = remote()
  expect(await openFromRepo(r.$, opts, 'p/a.md')).toEqual({ raw: 'old', base: 'blob1' })
  expect(r.steps()).toEqual(['git -C /data/library rev-parse --verify --quiet HEAD:p/a.md', 'git -C /data/library cat-file blob blob1'])
  expect(await openFromRepo(remote({ blobs: { HEAD: null } }).$, opts, 'p/a.md')).toEqual({ error: expect.stringContaining('/p sync') })
  expect(await openFromRepo(remote({ texts: { blob1: 'caf\uFFFD' } }).$, opts, 'p/a.md')).toEqual({ error: expect.stringContaining('UTF-8') })
})

// One folder of files with versions; `onRead` runs between the two stats of an open.
function folder(files: Record<string, { text: string; version: number }>, onRead = () => {}) {
  let next = 100
  const at = (p: string) => files[p]?.version ?? 0
  const fs = {
    exists: async (p: string) => p in files,
    stat: async (p: string) => { if (!files[p]) throw new Error('stat failed: ENOENT'); return { kind: 'file', version: at(p) } },
    read: async (p: string) => { const { text } = files[p]!; onRead(); return text },
    write: async (p: string, text: string, o: { ifVersion: number }) => {
      if (o.ifVersion !== at(p)) return { isSet: false, version: at(p) }
      files[p] = { text, version: ++next }
      return { isSet: true, version: next }
    },
    remove: async (p: string, o: { ifVersion: number }) => {
      if (o.ifVersion !== at(p)) return { isDeleted: false, version: at(p) }
      delete files[p]
      return { isDeleted: true, version: 0 }
    },
  }
  return { fs } as unknown as Pick<EngineInterface, 'fs'>
}

test('saveToFolder misses when the file changed, and creates and deletes', async () => {
  const files: Record<string, { text: string; version: number }> = { '/p/a.md': { text: 'old', version: 2 } }
  const $ = folder(files)
  const c = (over: Partial<Change>): Change => ({ path: '/p/a.md', base: 2, text: 'mine', subject: '', ...over })
  expect(await saveToFolder($, c({ base: 1 }))).toEqual({ isChanged: true, theirs: 'old', base: 2 })
  expect(await saveToFolder($, c({ base: null }))).toEqual({ isChanged: true, theirs: 'old', base: 2 })
  expect(await saveToFolder($, c({}))).toEqual({ isSaved: true, base: 101 })
  expect(await saveToFolder($, c({ base: 1 }))).toEqual({ isSaved: true, base: 101 }) // the same text is there
  expect(await saveToFolder($, c({ path: '/p/b.md', base: null }))).toEqual({ isSaved: true, base: 102 })
  expect(await saveToFolder($, c({ base: 101, text: null }))).toEqual({ isSaved: true, base: null })
  expect(await saveToFolder($, c({ base: 101 }))).toEqual({ isChanged: true, theirs: null, base: null })
  expect(Object.keys(files)).toEqual(['/p/b.md'])
})

test('openFromFolder reads again when the file is written meanwhile', async () => {
  const files = { '/p/a.md': { text: 'one', version: 1 } }
  let isFirst = true
  const $ = folder(files, () => { if (isFirst) { isFirst = false; files['/p/a.md'] = { text: 'two', version: 2 } } })
  expect(await openFromFolder($, '/p/a.md')).toEqual({ raw: 'two', base: 2 })
  expect(await openFromFolder($, '/p/none.md')).toEqual({ error: expect.stringContaining('ENOENT') })
})

test('a new prompt whose name differs only in capitals from a file overwrites nothing', async () => {
  const r = remote({ blobs: { tip1: null } })
  const conditions: unknown[] = []
  // The worktree of a case-insensitive disk: the path git doesn't know is there.
  r.$.fs.write = (async (_p: string, _t: string, o?: { ifVersion: number }) => { conditions.push(o); return o ? { isSet: false, version: 1 } : undefined }) as never
  expect(await saveToRepo(r.$, opts, { ...change, base: null })).toEqual({ error: expect.stringContaining('other capitals') })
  expect(conditions).toEqual([{ ifVersion: 0 }])
  expect(r.commits()).toBe(0)
})

test('a push refused again on the moved tip is not tried a third time', async () => {
  const r = remote({ tips: ['tip1', 'tip2', 'tip3', 'tip4'], blobs: { tip2: 'blob1', tip3: 'blob1', tip4: 'blob1' }, answer: argv => (argv.includes('push') ? { exitCode: 1, stderr: 'rejected' } : {}) })
  expect(await saveToRepo(r.$, opts, change)).toEqual({ error: 'git push failed (1): rejected' })
  expect(r.commits()).toBe(2)
})

test('a local file that is not UTF-8 is not opened for editing', async () => {
  expect(await openFromFolder(folder({ '/p/a.md': { text: 'caf\uFFFD', version: 1 } }), '/p/a.md')).toEqual({ error: expect.stringContaining('UTF-8') })
})
