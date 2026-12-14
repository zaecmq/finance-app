import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './shared/i18n'
import { App } from './app/App'
import { db } from './shared/db/db'
import { initInstallPrompt } from './shared/pwa/install'
import { requestPersistentStorage } from './shared/pwa/storage'

initInstallPrompt()
void db.open()
void requestPersistentStorage()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
