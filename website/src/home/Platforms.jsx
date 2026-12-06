import { Link } from 'react-router';
import { Brand } from '../components/Dash.jsx';

/* Our three products as three equal cards on the page's own canvas (Okta's
   product row, mobbin's app cards): a flat, readable product panel on top,
   then the name, one line, what it does and the link. No tilted scene, no
   moving light: the product is the picture. */

/* What each product does the moment something goes wrong: shown when the
   pointer rests on a card (latentelight), so the card shows the product at work. */
const ALERT = {
  adapid: ['Sessions held', 'svc-payments, in 0.4 s. Owner notified.'],
  zenstra: ['Action blocked', 'email.send_bulk is outside the agent\'s task.'],
  icms: ['File masked', 'kyc_export.csv. DPO notified.'],
};

const P = [
  {
    key: 'adapid', name: 'adapID AI', to: '/adapid-ai', cta: 'Explore adapID AI',
    short: 'Secure every human and machine identity.',
    long: 'Continuous risk scoring for people, service accounts and keys across your identity provider, cloud and SaaS, with step-up, hold and revoke in seconds.',
  },
  {
    key: 'zenstra', name: 'Zenstra AI', to: '/agentic-ai/agentic-identity', cta: 'Explore Zenstra AI',
    short: 'Secure the agentic enterprise.',
    long: 'Find every AI agent, give it an owner and a scope, and check every tool call before it runs, from a gateway inside your VPC.',
  },
  {
    key: 'icms', name: 'ICMS', to: '/dpdpa-compliance', cta: 'Explore ICMS',
    short: 'Protect personal data, prove DPDPA.',
    long: 'Find PII wherever it lives, check every access against consent and purpose, and keep audit evidence ready for the 72-hour window.',
  },
];

/* ---------- one flat panel per product ---------- */
function Risk({ v }) {
  const c = v >= 80 ? 'crit' : v >= 50 ? 'high' : 'low';
  return <span className={`pk-risk ${c}`}>{v}</span>;
}

function AdapPanel() {
  return (
    <div className="pk-p paper">
      <div className="pk-ph"><b>svc-payments</b><span className="pk-mut">Service account</span></div>
      <div className="pk-big"><Risk v={91} /><span>Token used from a new country, 4 min after a key change</span></div>
      <div className="pk-row"><span>Hold active sessions</span><i className="pk-tog on" /></div>
      <div className="pk-row"><span>Rotate access key</span><i className="pk-tog on" /></div>
      <div className="pk-row"><span>Notify owner</span><i className="pk-tog hv" /></div>
    </div>
  );
}
function ZenPanel() {
  return (
    <div className="pk-p dark">
      <div className="pk-ph"><b>Agent gateway</b><span className="pk-mut">Inside your VPC</span></div>
      <div className="pk-call"><Brand k="claude" s={16} /><span>crm.read_contacts</span><em className="ok">Allowed</em></div>
      <div className="pk-call bad"><Brand k="microsoft" s={16} /><span>email.send_bulk</span><em className="no">Blocked</em></div>
      <div className="pk-call"><Brand k="n8n" s={16} /><span>sheets.update_row</span><em className="ok">Allowed</em></div>
    </div>
  );
}
function IcmsPanel() {
  return (
    <div className="pk-p paper">
      <div className="pk-ph"><b>Personal data found</b><span className="pk-mut">DPDPA</span></div>
      <div className="pk-pii"><Brand k="postgresql" s={16} /><span>Core banking</span><em>Aadhaar</em></div>
      <div className="pk-pii"><Brand k="snowflake" s={16} /><span>Data lake</span><em>Mobile</em></div>
      <div className="pk-pii warn"><Brand k="googledrive" s={16} /><span>kyc_export.csv</span><em>Aadhaar</em></div>
    </div>
  );
}
export const PANELS = { adapid: AdapPanel, zenstra: ZenPanel, icms: IcmsPanel };

export default function Platforms() {
  return (
    <section className="pk-sec" aria-labelledby="pk-h">
      <div className="dx-wrap">
        <div className="pk-head">
          <h2 id="pk-h">Secure every identity across your business</h2>
          <p>Three products, one platform, built for your people, your machines and your AI agents.</p>
        </div>
        <ul className="pk-grid">
          {P.map((p) => {
            const Panel = PANELS[p.key];
            return (
              <li key={p.key}>
                <Link to={p.to} className="pk-card">
                  <span className="pk-pic" aria-hidden="true"><Panel /><span className="pk-alert"><i /><b>{ALERT[p.key][0]}</b><span>{ALERT[p.key][1]}</span></span></span>
                  <span className="pk-body">
                    <h3><img src={`/brand/products/${p.key}.webp`} alt="" width="24" height="24" />{p.name}</h3>
                    <span className="pk-short">{p.short}</span>
                    <span className="pk-long">{p.long}</span>
                    <span className="pk-go">{p.cta}<span aria-hidden="true">→</span></span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
