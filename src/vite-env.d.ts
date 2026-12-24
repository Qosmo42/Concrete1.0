/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Public https address of the hosted web app, used for share links from the iOS app. */
  readonly VITE_PUBLIC_URL?: string;
}
