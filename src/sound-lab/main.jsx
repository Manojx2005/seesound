import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import SoundLab from './SoundLab.jsx';
import '../styles.css';
import '../styles/app.css';
import '../styles/controls.css';
import '../styles/inspector.css';
import './lab.css';
import '../styles/motion.css';

createRoot(document.getElementById('root')).render(<StrictMode><SoundLab /></StrictMode>);
