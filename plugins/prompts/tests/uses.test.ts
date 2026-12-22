import { expect, test } from 'claude-code/testing'
import type { PromptEntry } from '../hooks/library'
import { countUse, mostUsed, useCounts } from '../hooks/uses'
import { fakeStore } from './fakes'

const e = (name: string): PromptEntry => ({ name, aliases: [], description: '', source: 'library', body: name, ref: `/${name}.md` })
const names = (list: PromptEntry[]) => list.map(x => x.name)

test('counts add up, ties sort by name, and a deleted or unused prompt is not returned', async () => {
  const $ = { store: fakeStore({ 'use:junk': 'x' }) }
  for (const name of ['b', 'c', 'a', 'b', 'gone', 'gone', 'gone']) await countUse($, name)
  expect((await useCounts($)).get('b')).toBe(2)
  const entries = ['c', 'a', 'b', 'junk', 'unused'].map(e)
  expect(names(await mostUsed($, entries, 4))).toEqual(['b', 'a', 'c'])
  expect(names(await mostUsed($, entries, 1))).toEqual(['b'])
})

test('two sessions counting at once lose nothing', async () => {
  const $ = { store: fakeStore() }
  await Promise.all([countUse($, 'a'), countUse($, 'a')])
  expect((await useCounts($)).get('a')).toBe(2)
})
