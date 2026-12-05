import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { requestPersistence } from './db/db'
import { seedLibraries } from './lib/seed'

void requestPersistence()
void seedLibraries().catch((e) => console.error('seed failed', e))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
