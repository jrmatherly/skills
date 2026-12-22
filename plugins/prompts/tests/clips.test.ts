import { expect, test } from 'claude-code/testing'
import { addClip, asEntry, type Clip, clipTitle, listClips, migrateScratch, removeClip, saveNamed, updateClip } from '../hooks/clips'
import { fakeStore } from './fakes'

const at = (createdAt: number, project = 'x') => ({ createdAt, project })

test('keeps, lists, edits, pins and removes', async () => {
  const $ = { store: fakeStore() }
  const a = await addClip($, { text: 'a\nb', project: 'x', createdAt: 1 }) as Clip
  const b = await addClip($, { text: 'c', project: 'y', createdAt: 2 }) as Clip
  expect((await listClips($)).map(c => c.id)).toEqual([b.id, a.id])
  const pinned = await updateClip($, a.id, a.version, { isPinned: true, text: 'a\nb\n' }) as Clip
  expect((await listClips($)).map(c => c.text)).toEqual(['a\nb\n', 'c'])
  expect(await updateClip($, a.id, a.version, { text: 'late' })).toEqual({ isStale: true })
  await updateClip($, a.id, pinned.version, { isPinned: false })
  expect((await listClips($)).map(c => c.id)).toEqual([b.id, a.id])
  expect(await removeClip($, a.id)).toBe(true)
  expect(await removeClip($, a.id)).toBe(false)
  expect(await updateClip($, a.id, a.version, { text: 'gone' })).toEqual({ isStale: true })
})

test('refuses blank text and over 64 KiB', async () => {
  const $ = { store: fakeStore() }
  for (const text of ['', ' \n ', 'x'.repeat(64 * 1024 + 1), 'é'.repeat(32 * 1024 + 1)])
    expect(await addClip($, { text, ...at(1) })).toEqual({ error: expect.any(String) })
  const kept = await addClip($, { text: 'x'.repeat(64 * 1024), ...at(1) }) as Clip
  expect(await updateClip($, kept.id, kept.version, { text: ' ' })).toEqual({ error: expect.any(String) })
  expect(await saveNamed($, 'big', 'x'.repeat(64 * 1024 + 1), at(1))).toEqual({ error: '"big" is over 64 KiB, so it was not saved.' })
  expect(await listClips($)).toHaveLength(1)
})

test('a name has one clipping, by its slug, and a second save keeps the pin', async () => {
  const $ = { store: fakeStore() }
  expect(await saveNamed($, 'My Draft', 'one', at(1))).toEqual({ name: 'my-draft', isReplaced: false })
  const [first] = await listClips($)
  await updateClip($, first!.id, first!.version, { isPinned: true })
  expect(await saveNamed($, 'my_draft', 'two', at(2))).toEqual({ name: 'my-draft', isReplaced: true })
  const clips = await listClips($)
  expect(clips).toEqual([expect.objectContaining({ id: 'named-my-draft', name: 'my-draft', text: 'two', isPinned: true })])
  expect(asEntry(clips[0]!)).toEqual({ name: 'my-draft', aliases: [], description: '', source: 'clipping', body: 'two', ref: 'named-my-draft' })
  expect(await saveNamed($, '!!!', 'x', at(1))).toEqual({ error: expect.stringContaining('no letters or digits') })
})

test('scratchpad prompts become named clippings, once', async () => {
  const $ = { store: fakeStore({ 'scratch:draft': 'Look at $ARGUMENTS' }) }
  await migrateScratch($, 5)
  await migrateScratch($, 6)
  expect(await listClips($)).toEqual([expect.objectContaining({ name: 'draft', text: 'Look at $ARGUMENTS', project: '', createdAt: 5 })])
  expect(await $.store.keys()).toEqual(['clip:named-draft'])
})

test('a migration that stopped before its delete makes no second copy', async () => {
  const $ = { store: fakeStore({ 'scratch:draft': 'same', 'clip:named-draft': { text: 'same', name: 'draft', project: '', createdAt: 1 } }) }
  await migrateScratch($, 5)
  expect((await listClips($)).map(c => [c.name, c.text])).toEqual([['draft', 'same']])
  expect(await $.store.keys()).toEqual(['clip:named-draft'])
})

test('a clipping edited since keeps its text, and the scratch text is kept beside it', async () => {
  const $ = { store: fakeStore({ 'scratch:draft': 'old', 'clip:named-draft': { text: 'edited', name: 'draft', project: '', createdAt: 1 } }) }
  await migrateScratch($, 5)
  expect((await listClips($)).map(c => [c.name, c.text])).toEqual([[undefined, 'old'], ['draft', 'edited']])
})

test('a value of another shape is skipped', async () => {
  const $ = { store: fakeStore({ 'clip:x': 7, 'clip:y': null, 'clip:z': { text: 1 }, sync: { lastSync: 1 } }) }
  expect(await listClips($)).toEqual([])
})

test('clipTitle drops control characters and blank lines', () => {
  expect(clipTitle('\n\n a\u0007b')).toBe('a b')
  expect(clipTitle('\u0007\nnext')).toBe('next')
  expect(clipTitle('x'.repeat(80))).toHaveLength(60)
})

test('a migration whose write fails leaves the scratchpad prompt', async () => {
  for (const taken of [{}, { 'clip:named-draft': { text: 'edited', name: 'draft', project: '', createdAt: 1 } }]) {
    const store = fakeStore({ 'scratch:draft': 'old', ...taken })
    const { set } = store
    store.set = (async (key: string, value: unknown, o: { ifVersion: number }) => {
      if (o.ifVersion === 0 && !(await store.keys()).includes(key)) throw new Error('store is full')
      return set(key, value, o)
    }) as typeof set
    await expect(migrateScratch({ store }, 5)).rejects.toThrow('store is full')
    expect(await store.get('scratch:draft')).toBe('old')
  }
})

test('a third text of one scratchpad name is kept too', async () => {
  const store = fakeStore({ 'scratch:draft': 'A' })
  await migrateScratch({ store }, 1)
  await store.set('scratch:draft', 'B')
  await migrateScratch({ store }, 2)
  await store.set('scratch:draft', 'C')
  await migrateScratch({ store }, 3)
  expect((await listClips({ store })).map(c => c.text).sort()).toEqual(['A', 'B', 'C'])
  expect((await store.keys()).filter(k => k.startsWith('scratch:'))).toEqual([])
})
