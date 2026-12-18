import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import './style.css'

const root = createRoot(document.getElementById('root')!)
if (import.meta.env.MODE === 'spike') {
  void import('./Spike').then(({ Spike }) => root.render(<Spike />))
} else {
  void import('./App').then(({ App }) => root.render(<App />))
}

if (import.meta.env.MODE === 'development') void import('./performance')
