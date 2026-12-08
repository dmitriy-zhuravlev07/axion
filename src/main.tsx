import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import gsap from 'gsap'
import '@fontsource-variable/geist'
import '@fontsource-variable/geist-mono'
import './styles/tokens.css'
import './styles/global.css'
import App from './App'
import { REDUCED_MOTION } from './lib/media'

// phones scroll as a page: a reload starts at the globe, not halfway down the panels
history.scrollRestoration = 'manual'

// "Reduce motion" in the system settings: interface animations (entrances, screen changes,
// camera flights) finish at once instead of travelling. The simulation itself keeps moving.
const motion = matchMedia(REDUCED_MOTION)
const applyMotion = () => gsap.globalTimeline.timeScale(motion.matches ? 1000 : 1)
applyMotion()
motion.addEventListener('change', applyMotion)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
