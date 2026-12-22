declare module 'claude-code' {
  interface PluginState {
    prompts: {
      query: string
      tab: 'prompts' | 'clippings'
      open: { view: 'use' | 'edit' | 'new' | 'clip'; id: string } | null
      saving: string | null
      band: { clips: number; top: { id: string; name: string; takesText: boolean }[] }
    }
  }
}

export type {}
