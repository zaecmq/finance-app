import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import i18n from './shared/i18n'
import { ensureSeed } from './shared/db/seed'
import { App } from './app/App'
import { db } from './shared/db/db'
import { initDebug } from './shared/debug'
import { initErrorReporting } from './shared/diagnostics'
import { initInstallPrompt } from './shared/pwa/install'
import { requestPersistentStorage } from './shared/pwa/storage'

initErrorReporting()
initDebug(db)
initInstallPrompt()
void db.open().then(() => ensureSeed(db, (k) => i18n.t(`categories.${k}` as 'categories.other')))
void requestPersistentStorage()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
