import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { takeHandover } from './store'
import { takeAuthHash } from './useAccount'

// Before the first render, once: the stars handed over from the old address, and the sign-in's way back.
const moved = takeHandover()
const back = takeAuthHash()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App moved={moved} back={back} />
  </StrictMode>,
)
