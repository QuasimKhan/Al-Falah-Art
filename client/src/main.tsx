import { StrictMode } from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import './index.css'
import { RouteErrorBoundary } from './components/layout/RouteErrorBoundary'
import App from './App.tsx'

const root = document.getElementById('root')!;
const app = <StrictMode><RouteErrorBoundary><App /></RouteErrorBoundary></StrictMode>;
if (root.hasChildNodes()) hydrateRoot(root, app);
else createRoot(root).render(app);
