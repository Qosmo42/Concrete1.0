import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './estilos.css';
import { Alta } from './alta';

const raiz = document.getElementById('raiz');
if (!raiz) throw new Error('Falta #raiz');
createRoot(raiz).render(
  <StrictMode>
    <Alta />
  </StrictMode>,
);
