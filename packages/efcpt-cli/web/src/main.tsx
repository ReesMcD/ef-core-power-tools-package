import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { startHeartbeat } from './api';
import { App } from './App';
import { Toaster } from '@/components/ui/toast';
import './styles.css';

// Follow the system's light or dark setting
const dark = window.matchMedia('(prefers-color-scheme: dark)');
const applyTheme = () => document.documentElement.classList.toggle('dark', dark.matches);
applyTheme();
dark.addEventListener('change', applyTheme);

startHeartbeat();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Toaster>
      <App />
    </Toaster>
  </StrictMode>,
);
