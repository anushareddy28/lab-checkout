import { createRoot } from 'react-dom/client';
import { App } from './App.jsx';
import * as api from './api.js';
import { createDemoService } from './demo.js';
import './styles.css';

const demo = import.meta.env.MODE === 'demo';
let storage;
if (demo) {
  try { storage = window.localStorage; } catch { /* Private browser mode may disable storage. */ }
}
createRoot(document.getElementById('root')).render(<App service={demo ? createDemoService(storage) : api} demo={demo} />);
