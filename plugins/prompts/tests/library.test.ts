import { expect, test } from 'claude-code/testing'
import type { EngineInterface, FsEntry } from 'claude-code'
import { parseLibraryFile, readLibrary } from '../hooks/library'

test('front matter name, description, aliases win over the file name', () => {
  expect(parseLibraryFile('/r/x/Code Review.md', '---\nname: review\ndescription: Review the diff\naliases: [cr]\n---\nReview $ARGUMENTS'))
    .toEqual({ name: 'review', aliases: ['cr'], description: 'Review the diff', source: 'library', body: 'Review $ARGUMENTS', ref: '/r/x/Code Review.md' })
})

test('CRLF and quoted values parse', () => {
  expect(parseLibraryFile('/r/x/Code Review.md', '---\r\nname: review\r\ndescription: "Review: the diff"\r\naliases: [cr]\r\n---\r\nReview $ARGUMENTS'))
    .toEqual({ name: 'review', aliases: ['cr'], description: 'Review: the diff', source: 'library', body: 'Review $ARGUMENTS', ref: '/r/x/Code Review.md' })
})

test('no front matter: the slugged file name', () => {
  expect(parseLibraryFile('/r/-Code Review-.md', 'hi')).toEqual(expect.objectContaining({ name: 'code-review', description: '', body: 'hi' }))
})

test('an empty slug is skipped', () => {
  expect(parseLibraryFile('/r/!!!.md', 'hi')).toBeNull()
})

test('readLibrary skips dot-folders, links, README.md and large files, and reports a cap', async () => {
  const f = (name: string, size = 2): FsEntry => ({ name, kind: 'file', size, mtimeMs: 1, isLink: false }) as FsEntry
  const d = (name: string): FsEntry => ({ name, kind: 'dir', size: 0, mtimeMs: 0, isLink: false }) as FsEntry
  const tree: Record<string, FsEntry[]> = {
    '/lib': [f('a.md'), f('README.md'), d('.git'), { name: 'link.md', kind: 'other', size: 0, mtimeMs: 0, isLink: true } as FsEntry, f('big.md', 300 * 1024), d('sub')],
    '/lib/.git': [f('x.md')],
    '/lib/sub': [f('c.md'), f('b.md'), f('d.txt'), f('README.md')],
  }
  const fake = {
    fs: {
      list: async (p: string) => { const e = tree[p]; if (!e) throw new Error(`${p} failed: ENOENT`); return e },
      read: async (p: string) => `body of ${p}`,
    },
  } as unknown as Pick<EngineInterface, 'fs'>

  const all = await readLibrary(fake, ['/lib', '/missing'])
  expect(all.entries.map((e: { ref?: string }) => e.ref)).toEqual(['/lib/a.md', '/lib/sub/b.md', '/lib/sub/c.md'])
  expect(all.capped).toBeUndefined()

  const capped = await readLibrary(fake, ['/lib'], { maxFiles: 2 })
  expect(capped.entries).toHaveLength(2)
  expect(capped.capped).toContain('2')
})
