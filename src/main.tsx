import { createRoot } from 'react-dom/client';
import { App } from './App';
import { HostConnection, createHostApi } from './host';
import './styles.css';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root');

// `npm run dev` opens the page at top level: play the host around the view, in an iframe.
// The condition is a constant in the production build, so src/dev is never part of it.
if (import.meta.env.DEV && window.parent === window) {
  const { mountMockHost } = await import('./dev/mockHost');
  mountMockHost(root);
} else {
  const host = createHostApi(new HostConnection(), { name: 'jobfinder-ui', version: '0.0.0' });
  createRoot(root).render(<App host={host} />);
}
