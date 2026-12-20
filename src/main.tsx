import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './index.css';
import { BASE_PATH, IS_LOCAL_NATIVE_BUNDLE } from './lib/config';
import { isNativeApp } from './lib/native';

if (
  'serviceWorker' in navigator &&
  import.meta.env.PROD &&
  !isNativeApp() &&
  !IS_LOCAL_NATIVE_BUNDLE
) {
  window.addEventListener('load', () => {
    const scope = `${BASE_PATH}/`;
    navigator.serviceWorker.register(`${BASE_PATH}/sw.js`, { scope }).catch(() => {});
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
