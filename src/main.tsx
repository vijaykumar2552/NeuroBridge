import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {applyAppearance} from './utils/appearance';
import {loadSettings} from './utils/storage';

// Before the first render: otherwise text fades from light-theme to dark-theme colours at start.
applyAppearance(loadSettings());

createRoot(document.getElementById('root')!).render(<App />);
