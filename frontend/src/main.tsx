/// <reference types='vite/client' />
import { StudioDemo } from './StudioDemo';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {import.meta.env.MODE === 'demo' ? <StudioDemo /> : <App />}
  </StrictMode>,
);

