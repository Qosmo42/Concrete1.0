import React from 'react'
import ReactDOM from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import { Capacitor } from '@capacitor/core'
import { registerSW } from 'virtual:pwa-register'
import { Providers } from './lib/i18n'
import App from './App'
import './index.css'

// the Android app already ships all files locally; a service worker there only wastes time and storage
if (!Capacitor.isNativePlatform()) registerSW({ immediate: true })
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Providers><HashRouter><App /></HashRouter></Providers>
  </React.StrictMode>,
)
