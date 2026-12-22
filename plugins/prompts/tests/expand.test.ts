import { expect, test } from 'claude-code/testing'
import type { PromptEntry, Source } from '../hooks/library'
import { expand, find, findTriggers, merge, replaceTriggers } from '../hooks/expand'

const e = (name: string, source: Source, ref = `/${source}/${name}.md`, aliases: string[] = []): PromptEntry =>
  ({ name, aliases, description: '', source, body: name, ref })

test('a clipping shadows library shadows snippetslab', () => {
  const [s, l, n] = [e('x', 'clipping'), e('x', 'library'), e('x', 'snippetslab')]
  expect(merge([[s], [l], [n]])).toEqual({ entries: [s], shadowed: [l, n] })
})

test('within a source the first wins', () => {
  const [a, b] = [e('x', 'library', '/a/x.md'), e('x', 'library', '/b/x.md')]
  expect(merge([[], [a, b], []])).toEqual({ entries: [a], shadowed: [b] })
})

test('exact name beats alias', () => {
  const review = e('review', 'clipping', '/r.md', ['cr'])
  const cr = e('cr', 'library')
  expect(find([review, cr], 'cr')).toBe(cr)
  expect(find([review, cr], 'review')).toBe(review)
  expect(find([review], 'cr')).toBe(review)
  expect(find([review], 'nope')).toBeUndefined()
})

test('expand everywhere, literal $ in args', () => {
  expect(expand('$ARGUMENTS and $ARGUMENTS', 'a $& b')).toBe('a $& b and a $& b')
  expect(expand('Review', 'auth.ts')).toBe('Review\n\nauth.ts')
  expect(expand('Review', '')).toBe('Review')
  expect(expand('Say $ARGUMENTS.', '')).toBe('Say .')
})

test('findTriggers and replaceTriggers', () => {
  const text = 'hi ;;review and ;;nope http://x;;y'
  expect(findTriggers(text)).toEqual(['review', 'nope'])
  expect(findTriggers(';;a ;;a\n;;b')).toEqual(['a', 'b'])
  expect(replaceTriggers(text, new Map([['review', 'R']]))).toBe('hi R and ;;nope http://x;;y')
  expect(replaceTriggers(';;', new Map([['review', 'R']]))).toBe(';;')
  expect(findTriggers(';;')).toEqual([])
})

test('a body holding $& or $1 is inserted literally', () => {
  expect(replaceTriggers('go ;;r', new Map([['r', 'cost $& and $1']]))).toBe('go cost $& and $1')
})
