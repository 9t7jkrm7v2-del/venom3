import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { requestPersistence } from './db/db'
import { seedLibraries } from './lib/seed'
import { installRoleGuards, loadRole } from './db/role'
import { installSyncHooks } from './cloud/sync'
import { isNative } from './native/platform'
import { captureAuthHash } from './cloud/authHash'

captureAuthHash()

void requestPersistence()
installRoleGuards()
installSyncHooks()
if (isNative()) void import('./native/init').then((m) => m.initNative()).catch((e) => console.error('native init', e))

void loadRole().finally(() => {
  void seedLibraries().catch((e) => console.error('seed failed', e))
  createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
})
