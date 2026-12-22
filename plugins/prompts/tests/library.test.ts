import { expect, test } from 'claude-code/testing'
import type { EngineInterface, FsEntry } from 'claude-code'
import { editPromptFile, newPromptFile, parseLibraryFile, type PromptFields, readLibrary } from '../hooks/library'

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

test('the blank lines around a body are trimmed', () => {
  expect(parseLibraryFile('/r/review.md', '---\ndescription: d\n---\n\nReview the diff\n')?.body).toBe('Review the diff')
  expect(parseLibraryFile('/r/review.md', '\n  Keep  inner\n\nlines\n\n')?.body).toBe('Keep  inner\n\nlines')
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

test('an empty front matter name falls back to the file name', () => {
  expect(parseLibraryFile('/r/Foo Bar.md', '---\nname:\n---\nhi')).toEqual(expect.objectContaining({ name: 'foo-bar', body: 'hi' }))
})

test('a leading BOM and trailing spaces on the --- lines parse', () => {
  expect(parseLibraryFile('/r/x.md', '\uFEFF---  \nname: review\n--- \t\nbody')).toEqual(expect.objectContaining({ name: 'review', body: 'body' }))
})

test('readLibrary skips a too-deep folder and keeps walking', async () => {
  const f = (name: string): FsEntry => ({ name, kind: 'file', size: 2, mtimeMs: 1, isLink: false }) as FsEntry
  const d = (name: string): FsEntry => ({ name, kind: 'dir', size: 0, mtimeMs: 0, isLink: false }) as FsEntry
  const tree: Record<string, FsEntry[]> = {
    '/d': [d('a')],
    '/d/a': [d('deep'), f('z.md')],
    '/d/a/deep': [f('x.md')],
    '/e': [f('w.md')],
  }
  const fake = {
    fs: {
      list: async (p: string) => { const e = tree[p]; if (!e) throw new Error(`${p} failed: ENOENT`); return e },
      read: async (p: string) => `body of ${p}`,
    },
  } as unknown as Pick<EngineInterface, 'fs'>
  const out = await readLibrary(fake, ['/d', '/e'], { maxDepth: 1 })
  expect(out.entries.map((e: { ref?: string }) => e.ref)).toEqual(['/d/a/z.md', '/e/w.md'])
  expect(out.capped).toContain('depth')
})

test('.md and README.md match in any case', async () => {
  const f = (name: string): FsEntry => ({ name, kind: 'file', size: 2, mtimeMs: 1, isLink: false }) as FsEntry
  const fake = {
    fs: { list: async () => [f('X.MD'), f('readme.md'), f('Readme.MD')], read: async (p: string) => `body of ${p}` },
  } as unknown as Pick<EngineInterface, 'fs'>
  expect((await readLibrary(fake, ['/lib'])).entries.map(e => e.name)).toEqual(['x'])
})

test('readLibrary reports a root it cannot list, not a subfolder gone mid-walk', async () => {
  const fake = {
    fs: {
      list: async (p: string) => {
        if (p === '/lib') return [{ name: 'gone', kind: 'dir', size: 0, mtimeMs: 0, isLink: false }] as FsEntry[]
        throw new Error(`${p} failed: ENOENT`)
      },
      read: async (p: string) => `body of ${p}`,
    },
  } as unknown as Pick<EngineInterface, 'fs'>
  expect((await readLibrary(fake, ['/lib', '/typo/'])).errors).toEqual(['cannot read /typo: /typo failed: ENOENT'])
})

test('a file gone since the listing is skipped silently; another read error is reported with its cause', async () => {
  const f = (name: string): FsEntry => ({ name, kind: 'file', size: 2, mtimeMs: 1, isLink: false }) as FsEntry
  const fake = {
    fs: {
      list: async () => [f('a.md'), f('gone.md'), f('locked.md')],
      read: async (p: string) => {
        if (p.endsWith('gone.md')) throw new Error(`${p} failed: ENOENT`)
        if (p.endsWith('locked.md')) throw new Error('EACCES: permission denied')
        return 'A'
      },
    },
  } as unknown as Pick<EngineInterface, 'fs'>
  const out = await readLibrary(fake, ['/lib'])
  expect(out.entries.map(e => e.name)).toEqual(['a'])
  expect(out.errors).toEqual(['cannot read /lib/locked.md: EACCES: permission denied'])
})

test('control characters and line breaks in a description become one space', () => {
  expect(parseLibraryFile('/r/bad.md', '---\ndescription: a\u001b[31mred\u0007\u009b\tb\n---\nB\u0007')).toEqual(expect.objectContaining({ description: 'a [31mred b', body: 'B\u0007' }))
})

const RAW = '---\ndescription: Land a PR with jstack: fix findings\naliases: [land]\nowner: me\n---\nBody\n'
const same = { name: 'pr-land', description: 'Land a PR with jstack: fix findings', body: 'Body' }
const read = (path: string, raw: string): PromptFields => {
  const { name, description, body } = parseLibraryFile(path, raw)!
  return { name, description, body: body! }
}

test('no change gives back the same bytes', () => {
  expect(editPromptFile('pr-land.md', RAW, same)).toBe(RAW)
  for (const raw of ['Body', '\uFEFF---  \r\nname: Code Review\r\n---\r\n\r\nBody\r\n\r\n', '', '---\nnot closed', 'a\r\nb\nc'])
    expect(editPromptFile('x.md', raw, read('x.md', raw))).toBe(raw)
})

test('a body edit keeps every front matter line, known or not', () => {
  expect(editPromptFile('pr-land.md', RAW, { ...same, body: 'New' })).toBe(RAW.replace('Body', 'New'))
})

test('a changed name or description changes that line alone, or adds it', () => {
  expect(editPromptFile('pr-land.md', RAW, { ...same, description: 'Land it' })).toBe(RAW.replace('Land a PR with jstack: fix findings', 'Land it'))
  expect(editPromptFile('pr-land.md', RAW, { ...same, name: 'Ship It' })).toBe(RAW.replace('---\n', '---\nname: ship-it\n'))
  expect(editPromptFile('x.md', '---\nname: a\nname: b\n---\nB', { name: 'c', description: '', body: 'B' })).toBe('---\nname: a\nname: c\n---\nB')
  expect(editPromptFile('pr-land.md', RAW, { ...same, description: '' })).toBe(RAW.replace(' Land a PR with jstack: fix findings', ''))
})

test('CRLF line ends and a missing front matter survive', () => {
  const crlf = '---\r\ndescription: d\r\n---\r\n\r\nBody\r\n'
  expect(editPromptFile('x.md', crlf, { name: 'x', description: 'e', body: 'one\ntwo' })).toBe('---\r\ndescription: e\r\n---\r\n\r\none\r\ntwo\r\n')
  expect(editPromptFile('x.md', 'Body\n', { name: 'x', description: 'd', body: 'Body' })).toBe('---\ndescription: d\n---\nBody\n')
})

test('what is written reads back', () => {
  for (const raw of [RAW, 'Body\n', '', '---\nname: a\n---'])
    for (const description of ['"quoted"', "it's", '"', 'a: b', '', "'a' and 'b'"])
      for (const body of ['New', '---\nx\n---\ny', '---', '', 'a\n\nb'])
        expect(read('x.md', editPromptFile('x.md', raw, { name: 'n', description, body }))).toEqual({ name: 'n', description, body })
})

test('a new prompt is named by its slug', () => {
  expect(newPromptFile({ name: 'My Prompt', description: '', body: 'x' })).toEqual({ fileName: 'my-prompt.md', text: 'x\n' })
  expect(newPromptFile({ name: 'a', description: 'd', body: '---\nx' }).text).toBe('---\ndescription: d\n---\n---\nx\n')
})
