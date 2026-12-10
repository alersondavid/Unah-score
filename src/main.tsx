import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(<App />);
(window as Window & { __UNAH_APP_MOUNTED?: boolean }).__UNAH_APP_MOUNTED = true;
try {
  sessionStorage.removeItem('unah_sw_boot_recovery_v1');
} catch {
  // ignore sessionStorage restrictions
}
