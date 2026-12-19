import type { Register } from 'claude-code'

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'p',
      description: 'Fill, send or manage saved prompts',
      argumentHint: '[name] [text] | list | save | send | rm | sync | status',
    })
    return next(e)
  })
}
