// Self-hosted fonts (v8): no request to Google, works offline, allowed by the strict CSP.
import '@fontsource/inter/400.css'
import '@fontsource/inter/500.css'
import '@fontsource/inter/600.css'
import '@fontsource/inter/700.css'
import '@fontsource/inter/800.css'
import '@fontsource/space-grotesk/500.css'
import '@fontsource/space-grotesk/600.css'
import '@fontsource/space-grotesk/700.css'
import '@fontsource/noto-kufi-arabic/400.css'
import '@fontsource/noto-kufi-arabic/600.css'
import '@fontsource/noto-kufi-arabic/700.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { AuthProvider } from './lib/auth'
import { PrefsProvider } from './lib/prefs'
import { SiteProvider } from './lib/site'
import { SubjectProvider } from './lib/subjects'
import './styles/global.css'
import './styles/v7.css'
import './styles/profile.css'
import './styles/notifications.css'
import './styles/refresh.css'
import './styles/ilmova.css'
import './styles/v13.css'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <SiteProvider>
      <PrefsProvider>
        <AuthProvider>
          <SubjectProvider>
            <App />
          </SubjectProvider>
        </AuthProvider>
      </PrefsProvider>
    </SiteProvider>
  </StrictMode>,
)
