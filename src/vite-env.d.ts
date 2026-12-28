/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** The new address, only in the moved page's build (vite.moved.config.ts). */
  readonly VITE_MOVED_TO: string
}
