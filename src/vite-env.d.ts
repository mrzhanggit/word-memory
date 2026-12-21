/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE?: string
  readonly VITE_SCENE_BASE?: string
  readonly VITE_AUDIO_BASE?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
