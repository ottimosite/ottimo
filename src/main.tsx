import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import { AppErrorBoundary } from '@ottimo/components'

import '@ottimo/components/tokens'
import '@ottimo/components/base'
import './styles/shell.css'
import '@ottimo/components/shared'
import './styles/public-site.css'
import '@ottimo/components/components'
import './styles/recommendations.css'
import './styles/dashboard.css'
import './styles/platform-pages.css'
import './styles/lead-home.css'
import './styles/public-refresh.css'
import './styles/public-services.css'
import './styles/audit.css'
import './styles/standards.css'
import './styles/performance-metrics.css'
import './styles/onboarding.css'
import '@ottimo/components/site'
import './styles/quality.css'
import '@ottimo/components/forms'
import '@ottimo/components/feedback'
import '@ottimo/components/navigation'
import '@ottimo/components/data'

// The static shell ships its own skip link for no-JS/prerender; once
// React mounts, the layout provides one — remove the shell copy so
// keyboard users get exactly one skip stop (Bundle A).
document.getElementById('shell-skip-link')?.remove()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </AppErrorBoundary>
  </StrictMode>,
)