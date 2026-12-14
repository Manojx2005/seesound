import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import ArView from './ArView.jsx';
import '../styles.css';
import '../visual/light.css';
import '../learn/learn.css';
import './ar.css';

createRoot(document.getElementById('root')).render(<StrictMode><ArView /></StrictMode>);
