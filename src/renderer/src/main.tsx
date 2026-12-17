import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { SettingsApp } from './settings/SettingsApp'
import './styles.css'
import './settings/settings.css'

// A mesma página serve o widget e a tela de configurações (`#settings`): um build só, com o mesmo preload e a mesma CSP.
const settings = location.hash === '#settings'
document.documentElement.dataset.page = settings ? 'settings' : 'widget'

createRoot(document.getElementById('root')!).render(<StrictMode>{settings ? <SettingsApp /> : <App />}</StrictMode>)
