import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Glider } from './Glider.jsx';
import '../../styles.css';
import './glider.css';

createRoot(document.getElementById('root')).render(<StrictMode><Glider homeHref={import.meta.env.BASE_URL} /></StrictMode>);
