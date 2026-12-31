import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { loadListeningSoon } from './harmony/listening.js';
import { loadPartsSoon, loadTab } from './ui/parts.js';
// The styles of the late parts come with the page: after the others they would win over them, and a style file that failed is never fetched again.
import './colourGame/colourGame.css';
import './score/score.css';
import './score/write/write.css';
import './styles.css';
import './styles/app.css';
import './styles/pages.css';
import './styles/sheet.css';
import './styles/controls.css';
import './styles/inspector.css';
import './learn/chart.css';
import './learn/learn.css';
import './styles/motion.css';

loadTab(location.hash.slice(1)); // a link to another page than the first
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
loadListeningSoon();
loadPartsSoon();
