import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { loadListeningSoon } from './harmony/listening.js';
import './styles.css';
import './styles/app.css';
import './styles/pages.css';
import './styles/sheet.css';
import './styles/controls.css';
import './styles/inspector.css';
import './learn/chart.css';
import './learn/learn.css';
import './styles/motion.css';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
loadListeningSoon();
