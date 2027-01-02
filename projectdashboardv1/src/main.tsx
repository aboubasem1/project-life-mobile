import './native-feel.css'
import { Component, StrictMode, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import { preloadViews } from './lib/lazyView'
import './design-system.css'

class AppErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean }> {
  constructor(props: { children: ReactNode }) {
    super(props)
    this.state = { hasError: false }
  }

  static getDerivedStateFromError() {
    return { hasError: true }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24, textAlign: 'center' }}>
          <div style={{ maxWidth: 440 }}>
            <h1 style={{ margin: '0 0 12px' }}>Etwas ist schiefgelaufen</h1>
            <p style={{ margin: 0, color: 'var(--text-soft)' }}>Bitte lade die Seite neu. Deine lokalen Daten bleiben im Browser gespeichert.</p>
          </div>
        </div>
      )
    }

    return this.props.children
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </StrictMode>,
)

// After the start screen is done, so the other areas open without a loading text.
window.addEventListener('load', () => window.setTimeout(() => void preloadViews(), 1_000), { once: true })
