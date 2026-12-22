import type { EngineInterface } from 'claude-code'
import { message } from './library'
import { GIT_ENV, masked } from './sync'

export type Base = string | number | null // the version it was opened at: a git blob, a file version, or null for a new prompt
export type Opened = { raw: string; base: Base }
export type Change = { path: string; base: Base; text: string | null; subject: string } // text null deletes; path is inside the repository, or absolute for local_dir
export type Saved = { isSaved: true; base: Base } | { isChanged: true; theirs: string | null; base: Base } | { error: string }
export type RepoOpts = { repo: string; branch: string; dataDir: string }
type Fs = Pick<EngineInterface, 'fs'>
type Git = Pick<EngineInterface, 'fs' | 'process'>

const failed = (x: unknown): { error: string } => ({ error: masked(message(x)) })
const hasDotDot = (path: string) => path.split(/[\\/]/).includes('..')
const NOT_TEXT = 'The file is not plain UTF-8 text, so it can only be changed outside Claude Code.' // its bytes would not survive a save

// Rejects with the step's name, not its argv, which can hold the URL's credentials.
async function git($: Git, dir: string, args: string[], timeoutMs = 60_000): Promise<string> {
  // A link in the repository is checked out as a plain file, so no folder in a save's worktree can lead a write outside it.
  const noLinks = args[0] === 'worktree' ? ['-c', 'core.symlinks=false'] : []
  // Literal, so a file named `a[b].md` is that file and not a pattern.
  const r = await $.process.run(['git', '-C', dir, ...noLinks, ...args], { env: { ...GIT_ENV, GIT_LITERAL_PATHSPECS: '1' }, timeoutMs })
  if (r.exitCode !== 0) throw new Error(`git ${args[0]} failed (${r.exitCode}): ${r.stderr.trim()}`)
  return r.stdout
}

const library = (opts: RepoOpts) => `${opts.dataDir}/library`

async function blobAt($: Git, opts: RepoOpts, commit: string, path: string): Promise<string | null> {
  const r = await $.process.run(['git', '-C', library(opts), 'rev-parse', '--verify', '--quiet', `${commit}:${path}`], { env: GIT_ENV })
  return (r.exitCode === 0 && r.stdout.trim()) || null
}
function textOf($: Git, opts: RepoOpts, blob: string): Promise<string> {
  return git($, library(opts), ['cat-file', 'blob', blob])
}

// The text comes from the blob whose hash is returned, so a save can tell whether the file has changed since.
export async function openFromRepo($: Git, opts: RepoOpts, path: string): Promise<Opened | { error: string }> {
  try {
    const blob = await blobAt($, opts, 'HEAD', path)
    if (!blob) return { error: `${path} is not in the copy of the repository. Run /p sync.` }
    const raw = await textOf($, opts, blob)
    return raw.includes('\uFFFD') ? { error: NOT_TEXT } : { raw, base: blob }
  } catch (x) { return failed(x) }
}

export async function openFromFolder($: Fs, path: string): Promise<Opened | { error: string }> {
  try {
    for (let tries = 0; tries < 3; tries++) {
      const before = (await $.fs.stat(path)).version
      const raw = await $.fs.read(path)
      if (before === undefined) return { error: `${path} has no version to save against.` }
      if ((await $.fs.stat(path)).version !== before) continue // written while it was read
      return raw.includes('\uFFFD') ? { error: NOT_TEXT } : { raw, base: before }
    }
    return { error: `${path} keeps changing. Try again.` }
  } catch (x) { return failed(x) }
}

async function fetchTip($: Git, opts: RepoOpts): Promise<string> {
  await git($, library(opts), ['fetch', '--depth', '1', '--', opts.repo, opts.branch])
  return (await git($, library(opts), ['rev-parse', 'FETCH_HEAD'])).trim()
}

// Commits in a worktree of its own: a sync resets the plugin's copy, and a commit made there could be lost while its push reports success.
async function commitOn($: Git, opts: RepoOpts, tip: string, change: Change, isNew: boolean): Promise<{ commit: string; pushError?: string }> {
  const dir = `${opts.dataDir}/save-${Math.random().toString(36).slice(2, 10)}`
  await git($, library(opts), ['worktree', 'prune'])
  try {
    await git($, library(opts), ['worktree', 'add', '--detach', dir, tip])
    if (change.text === null) await $.fs.remove(`${dir}/${change.path}`)
    else if (isNew) {
      // git tells Review.md from review.md, and most Macs don't
      if (!(await $.fs.write(`${dir}/${change.path}`, change.text, { ifVersion: 0 })).isSet) throw new Error(`${change.path} already exists, with other capitals. Pick another name, or press Sync and edit that one.`)
    } else await $.fs.write(`${dir}/${change.path}`, change.text)
    await git($, dir, ['add', '-A', '--', change.path])
    await git($, dir, ['commit', '-m', change.subject, '--', change.path], 120_000) // signing can wait for a person
    const commit = (await git($, dir, ['rev-parse', 'HEAD'])).trim()
    try {
      await git($, dir, ['push', '--', opts.repo, `${commit}:refs/heads/${opts.branch}`])
      return { commit }
    } catch (x) { return { commit, pushError: message(x) } }
  } finally {
    await git($, library(opts), ['worktree', 'remove', '--force', dir]).catch(() => {}) // a stray checkout harms nothing
  }
}

export async function saveToRepo($: Git, opts: RepoOpts, change: Change): Promise<Saved> {
  if (hasDotDot(change.path)) return { error: `${change.path}: a path with .. is refused.` }
  try {
    const init = await $.process.run(['git', 'init', library(opts)], { env: GIT_ENV })
    if (init.exitCode !== 0) throw new Error(`git init failed (${init.exitCode}): ${init.stderr.trim()}`)
    let tip = await fetchTip($, opts)
    for (let tries = 0; ; tries++) {
      const blob = await blobAt($, opts, tip, change.path)
      const theirs = blob ? await textOf($, opts, blob) : null
      if (theirs === change.text) return { isSaved: true, base: blob } // an earlier push landed although it was reported failed
      if (blob !== change.base) return { isChanged: true, theirs, base: blob }
      const done = await commitOn($, opts, tip, change, blob === null)
      if (done.pushError === undefined) return { isSaved: true, base: await blobAt($, opts, done.commit, change.path) }
      const refused = new Error(done.pushError)
      const now = await fetchTip($, opts).catch(() => { throw refused })
      if (now === tip || tries > 0) throw refused // the tip didn't move, so a retry would only ask for a second signature
      tip = now
    }
  } catch (x) { return failed(x) }
}

export async function saveToFolder($: Fs, change: Change): Promise<Saved> {
  if (hasDotDot(change.path)) return { error: `${change.path}: a path with .. is refused.` }
  const ifVersion = typeof change.base === 'number' ? change.base : 0
  try {
    if (change.text === null) {
      if ((await $.fs.remove(change.path, { ifVersion })).isDeleted) return { isSaved: true, base: null }
    } else {
      const { isSet, version } = await $.fs.write(change.path, change.text, { ifVersion })
      if (isSet) return { isSaved: true, base: version }
    }
    const now = (await $.fs.exists(change.path)) ? await openFromFolder($, change.path) : { raw: null, base: null }
    if ('error' in now) return now
    return now.raw === change.text ? { isSaved: true, base: now.base } : { isChanged: true, theirs: now.raw, base: now.base }
  } catch (x) { return failed(x) }
}
