import React from 'react'
import ReactDOM from 'react-dom/client'
import { SetupApp } from './features/welcome/SetupApp'
import { checkEnv } from './lib/env-check'
import './index.css'

const root = ReactDOM.createRoot(document.getElementById('root') as HTMLElement)
const config = checkEnv(import.meta.env)

if (!config.ok) {
  // No (or unsafe) backend settings: show the welcome/setup screen and the docs. The
  // Supabase client is never loaded in this mode, so nothing tries to connect anywhere.
  root.render(
    <React.StrictMode>
      <SetupApp problem={config} />
    </React.StrictMode>,
  )
} else {
  import('./Root').then(({ Root }) => {
    root.render(
      <React.StrictMode>
        <Root />
      </React.StrictMode>,
    )
  })
}
