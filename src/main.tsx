import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { requestPersistence } from './db/db'
import { seedLibraries } from './lib/seed'
import { installRoleGuards, loadRole } from './db/role'
import { installSyncHooks } from './cloud/sync'
import { captureAuthHash } from './cloud/authHash'

captureAuthHash()

void requestPersistence()
installRoleGuards()
installSyncHooks()

void loadRole().finally(() => {
  void seedLibraries().catch((e) => console.error('seed failed', e))
  createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
})
