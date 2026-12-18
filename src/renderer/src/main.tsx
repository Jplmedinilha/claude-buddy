import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { FlyingBuddy } from './components/FlyingBuddy'
import { SettingsApp } from './settings/SettingsApp'
import './styles.css'
import './settings/settings.css'

// A mesma página serve o widget, a tela de configurações (`#settings`) e a janelinha do boneco jogado (`#flight`): um build
// só, com o mesmo preload e a mesma CSP.
const PAGES = { '#settings': ['settings', SettingsApp], '#flight': ['flight', FlyingBuddy] } as const
const [page, Page] = PAGES[location.hash as keyof typeof PAGES] ?? (['widget', App] as const)
document.documentElement.dataset.page = page

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Page />
  </StrictMode>
)
