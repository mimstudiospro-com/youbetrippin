import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import ErrorBoundary from './components/ErrorBoundary.tsx'

const rootEl = document.getElementById('root')
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </StrictMode>,
  )
}

// Offline app shell (production only; the last-viewed trip itself is
// cached separately in localStorage by the trip page).
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  const register = () => {
    void navigator.serviceWorker
      .register(`${import.meta.env.BASE_URL}sw.js`)
      .catch(() => undefined);
  };
  // The module may execute after `load` already fired (cached shell);
  // waiting for an event that already happened would skip the SW.
  if (document.readyState === "complete") register();
  else window.addEventListener("load", register, { once: true });
}
