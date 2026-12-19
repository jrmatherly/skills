import { expect, test } from 'claude-code/testing'
import { listScratch, removeScratch, saveScratch } from '../hooks/scratch'
import { fakeStore } from './fakes'

test('save, list, overwrite, remove round-trip', async () => {
  const $ = { store: fakeStore() }
  await saveScratch($, 'b', 'two')
  await saveScratch($, 'a', 'one')
  expect((await listScratch($)).map(e => [e.name, e.body, e.source])).toEqual([['a', 'one', 'scratch'], ['b', 'two', 'scratch']])
  await saveScratch($, 'a', 'uno')
  expect((await listScratch($)).map(e => e.body)).toEqual(['uno', 'two'])
  expect(await removeScratch($, 'a')).toBe(true)
  expect(await removeScratch($, 'a')).toBe(false)
  expect((await listScratch($)).map(e => e.name)).toEqual(['b'])
})

test('a save names a slug', async () => {
  const $ = { store: fakeStore() }
  expect(await saveScratch($, 'My Draft', 'x')).toEqual(expect.objectContaining({ name: 'my-draft', body: 'x' }))
  expect((await listScratch($)).map(e => e.name)).toEqual(['my-draft'])
})

test('an entry over 64 KiB is refused', async () => {
  const $ = { store: fakeStore() }
  expect(await saveScratch($, 'big', 'x'.repeat(64 * 1024 + 1))).toEqual({ error: expect.stringContaining('64 KiB') })
  expect(await saveScratch($, 'fits', 'x'.repeat(64 * 1024))).toEqual(expect.objectContaining({ name: 'fits' }))
  expect((await listScratch($)).map(e => e.name)).toEqual(['fits'])
})

test('a name with no letters or digits is refused', async () => {
  const $ = { store: fakeStore() }
  expect(await saveScratch($, '!!!', 'x')).toEqual({ error: expect.any(String) })
  expect(await listScratch($)).toEqual([])
})
