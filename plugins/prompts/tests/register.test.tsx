import { expect, test } from 'claude-code/testing'

test('session.start registers p', async ($, on) => {
  const specs: unknown[] = []
  on('command.register', ($, e) => { specs.push(e); return { value: { command: e.name } } })
  on('session.start', () => ({ cwd: '/work' }))
  await $.session.start({ surface: 'terminal', isInteractive: true, cwd: '/work' })
  expect(specs).toContainEqual(expect.objectContaining({ name: 'p', argumentHint: '[name] [text] | list | save | send | rm | sync | status' }))
})
