import { createRoot } from 'react-dom/client';
import { BrowserRouter, useSearchParams } from 'react-router-dom';
import DigitalTwin from '../../src/components/digital-twin/DigitalTwin.jsx';

export function Fixture() {
  const [params] = useSearchParams();
  return params.get('mount') === '1' ? <DigitalTwin /> : <main data-fixture-idle>Lifecycle fixture idle</main>;
}

createRoot(document.getElementById('root')).render(<BrowserRouter><Fixture /></BrowserRouter>);
