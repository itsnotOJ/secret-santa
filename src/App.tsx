import Organise from './pages/Organise.tsx';
import Reveal from './pages/Reveal.tsx';
import { isRevealPath } from './lib/routes.ts';

/**
 * Two routes only, so no router dependency:
 *   /r (and /r/)  -> participant reveal (ticket lives in the URL hash)
 *   anything else -> organiser
 */
export default function App() {
  return isRevealPath(window.location.pathname) ? <Reveal /> : <Organise />;
}
