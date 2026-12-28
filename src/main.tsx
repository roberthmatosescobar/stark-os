import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/poppins/latin-300.css';
import '@fontsource/poppins/latin-400.css';
import '@fontsource/poppins/latin-500.css';
import '@fontsource/poppins/latin-600.css';
import '@fontsource/poppins/latin-700.css';
import '@fontsource/poppins/latin-800.css';
import '@fontsource-variable/fraunces';
import './theme/tokens.css';
import { App } from './App';
import { Router } from './lib/router';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Router>
      <App />
    </Router>
  </StrictMode>,
);

// Si se publicó una versión nueva mientras la app estaba abierta, una parte que aún no se había cargado puede ya no
// existir en el servidor: se recarga una vez para tomar la versión nueva en vez de mostrar un error.
window.addEventListener('vite:preloadError', (e) => {
  e.preventDefault();
  try {
    if (sessionStorage.getItem('stark-recarga') === '1') return;
    sessionStorage.setItem('stark-recarga', '1');
  } catch {
    /* sin almacenamiento: se recarga igual */
  }
  location.reload();
});
window.addEventListener('load', () => {
  try {
    setTimeout(() => sessionStorage.removeItem('stark-recarga'), 10_000);
  } catch {
    /* nada */
  }
});

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      /* sin service worker la app sigue funcionando en línea */
    });
  });
}
