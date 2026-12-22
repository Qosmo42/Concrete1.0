import { createRoot } from 'react-dom/client';
import { AppProvider } from './store.jsx';
import App from './App.jsx';
import './styles.css';

const root = createRoot(document.getElementById('root'));
const start = () => root.render(<AppProvider><App /></AppProvider>);
// claude.ai artifacts keep state across republishes through window.claude.hot; elsewhere start straight away
if (window.claude && window.claude.hot && window.claude.hot.ready) window.claude.hot.ready(start); else start();
