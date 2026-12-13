import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Seo } from '../lib/head.jsx';
import { Button, Icon } from '../components/ui.jsx';

const POPULAR = [
  ['Zenstra AI', '/agentic-ai/agentic-identity'], ['adapID AI', '/adapid-ai'], ['NHI Security for AWS', '/adapid-ai/nhi-security'],
  ['ICMS Compliance Suite', '/dpdpa-compliance'], ['Blogs', '/blogs'],
];

export default function NotFound() {
  // the request line names the address the visitor typed (known only in the browser)
  const [path, setPath] = useState('');
  useEffect(() => { setPath(location.pathname); }, []);
  return (
    <>
      <Seo title="Page not found" path="/404" noindex description="The page you are looking for does not exist or has moved." />
      <section className="nf" onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); e.currentTarget.style.setProperty('--px', ((e.clientX - r.left) / r.width - .5).toFixed(3)); e.currentTarget.style.setProperty('--py', ((e.clientY - r.top) / r.height - .5).toFixed(3)); }}>
        <div className="wrap nf-in">
          <p className="nf-big" aria-hidden="true"><span>4</span><span className="nf-o"><img src="/brand/products/adapid.webp" alt="" width="200" height="200" /></span><span>4</span></p>
          <p className="nf-tick mono">GET <span className="break-all">{path || '/…'}</span> · risk 3/100 · <b>lost, not malicious ✓</b></p>
          <h1 className="nf-h">This page does not exist.</h1>
          <p className="nf-lead">We checked your identity: you are fine, the page is not. It may have moved when we rebuilt the site.</p>
          <ul className="nf-chips">
            {POPULAR.map(([n, to]) => (
              <li key={to}><Link to={to}>{n}<Icon name="CaretRight" size={12} weight="bold" /></Link></li>
            ))}
          </ul>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Button to="/" size="lg">Back to home</Button>
            <Button variant="ghost" size="lg" type="button" onClick={() => window.dispatchEvent(new CustomEvent('da:command', { detail: 'search' }))}><Icon name="MagnifyingGlass" size={16} />Search the site</Button>
          </div>
        </div>
      </section>
    </>
  );
}
