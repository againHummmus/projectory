import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { api } from './lib/bridge';
import '@fontsource-variable/archivo/wght.css';
import '@fontsource-variable/inter/wght.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/components.css';
import './styles/screens.css';
import './styles/project.css';

window.addEventListener('error', (e) => void api.reportRendererError(e.message, e.error?.stack ?? ''));
window.addEventListener(
  'unhandledrejection',
  (e) => void api.reportRendererError(String(e.reason?.message ?? e.reason), e.reason?.stack ?? ''),
);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
