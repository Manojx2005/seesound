import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import SoundLab from './SoundLab.jsx';
import '../styles.css';
import './lab.css';

createRoot(document.getElementById('root')).render(<StrictMode><SoundLab /></StrictMode>);
