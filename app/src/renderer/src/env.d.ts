import type { Api } from '../../shared/types'

declare global {
  /** The app version from package.json, set at build time. */
  const __APP_VERSION__: string
  interface Window {
    api: Api
  }
}

export {}
