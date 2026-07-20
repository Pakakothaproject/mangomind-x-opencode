import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import './styles.css';

if (typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)) {
  document.documentElement.classList.add('platform-darwin');
}

ReactDOM.createRoot(document.getElementById('root')).render(<App />);
