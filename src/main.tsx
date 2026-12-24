import React from 'react';
import ReactDOM from 'react-dom/client';

// Primary UI font (Inter) + Landing Hero Display accents (Playfair Display & Caveat)
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '@fontsource/playfair-display/500.css';
import '@fontsource/playfair-display/600.css';
import '@fontsource/playfair-display/700.css';
import '@fontsource/satisfy/400.css';
import '@fontsource/caveat/600.css';
import '@fontsource/caveat/700.css';

import './styles/tokens.css';
import './styles/app.css';
import App from './App';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Optional in non-HTTPS preview
    });
  });
}
