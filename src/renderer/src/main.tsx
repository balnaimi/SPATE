import React from 'react'
import ReactDOM from 'react-dom/client'
import '@fontsource-variable/inter'
import '@fontsource-variable/noto-sans-arabic'
import '@fontsource-variable/sora'
import './i18n'
import { applyThemeClass, readStoredTheme, resolveDark, systemPrefersDark } from './theme'
import './styles/global.css'
import App from './App'

// Resolve the saved theme before the first paint so the window never flashes
// the opposite colour scheme.
applyThemeClass(resolveDark(readStoredTheme(), systemPrefersDark()))
document.title = 'SPATE'

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)
