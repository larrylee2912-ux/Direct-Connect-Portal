/**
 * LEEWAY HEADER — DO NOT REMOVE
 *
 * REGION: LEEWAY.PORTAL.UI
 * TAG: LEEWAY.PORTAL.REACT.BOOTSTRAP
 *
 * 5WH:
 * WHAT = React DOM root mount entry point for LeeWay Portal.
 * WHY = Render the unified App component and attach global Tailwind stylesheet.
 * WHO = Leonard J. Lee / Leeway Innovations — A Leeway Industries Product
 * WHERE = src/main.tsx
 * WHEN = 2026-11-27
 * HOW = Invokes createRoot on #root and mounts App.
 *
 * LICENSE = MIT
 */

import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(<App />);
