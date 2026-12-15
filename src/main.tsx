import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/plus-jakarta-sans'
import './index.css'
import './dark-theme.css'
import App from './App.tsx'
import { BrowserRouter } from 'react-router-dom'
import ToastHost, { installToastAlerts } from './components/ToastHost.tsx'

installToastAlerts()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
      <ToastHost />
    </BrowserRouter>
  </StrictMode>,
)
