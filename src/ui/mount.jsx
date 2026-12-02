import { createRoot } from 'react-dom/client'
import { App } from './App.jsx'

export function mountUI() {
  const el = document.getElementById('ui')
  if (el) createRoot(el).render(<App />)
}
