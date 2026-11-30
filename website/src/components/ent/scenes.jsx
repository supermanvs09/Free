import { Brand } from '../Dash.jsx';

/* Hero product scenes: one product window, tilted in 3D, with small cards
   lifted off it, each saying one thing the product knows. Sample data. */

const Dot = ({ t }) => <i className={`e-dot ${t}`} aria-hidden="true" />;
const Warn = () => <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 4 2.8 19.5h18.4z" /><path d="M12 10v4M12 17h.01" /></svg>;
const Lock = () => <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2" /><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" /></svg>;

function Scene({ label, children }) {
  return (
    <div className="e-scene" role="img" aria-label={label}>
      <div className="e-scene-in">{children}</div>
    </div>
  );
}

function Win({ title, count, cols, rows }) {
  return (
    <div className="e-win">
      <div className="e-win-h"><b>{title}</b>{count && <span>{count}</span>}</div>
      <div className="e-win-t" style={{ '--cols': cols.map((c) => c[1]).join(' ') }}>
        <div className="e-win-th">{cols.map(([c]) => <span key={c}>{c}</span>)}</div>
        {rows.map((r, j) => <div key={j} className="e-win-tr">{r.map((c, i) => <span key={i}>{c}</span>)}</div>)}
      </div>
    </div>
  );
}

const Status = ({ t, children }) => <span className={`e-st ${t}`}>{children}</span>;
const Name = ({ n, sub }) => <span className="e-nm"><b>{n}</b>{sub && <small>{sub}</small>}</span>;

/* Zenstra: the agents in one company, each with an owner, and what one may do. */
export function ZenScene() {
  return (
    <Scene label="Sample Zenstra screen: four AI agents with owners and status, one agent's allowed scopes, two calls held, and the tools they reach">
      <Win
        title="AI agents" count="38 found"
        cols={[['Agent', '1.5fr'], ['Status', '.9fr'], ['Owner', '1fr']]}
        rows={[
          [<Name n="claims-copilot" sub="Claude · MCP" />, <Status t="ok">Active</Status>, <span className="e-own"><Dot t="b" />Claims ops</span>],
          [<Name n="payments-agent" sub="n8n workflow" />, <Status t="warn">Held</Status>, <span className="e-own"><Dot t="b" />Treasury</span>],
          [<Name n="support-triage" sub="Copilot Studio" />, <Status t="ok">Active</Status>, <span className="e-own"><Dot t="b" />CX team</span>],
          [<Name n="invoice-agent" sub="LangChain" />, <Status t="crit">Blocked</Status>, <span className="e-own"><Dot t="b" />Finance</span>],
        ]}
      />
      <div className="e-chip code at-tr">
        <p className="e-chip-k">claims-copilot may only</p>
        <div className="e-tags"><code>jira:read</code><code>jira:comment</code><code>drive:read:claims/*</code></div>
        <p className="e-chip-s">Expires when the task closes</p>
      </div>
      <div className="e-chip alert at-ml"><span className="e-chip-ic warn"><Warn /></span>2 calls held for review</div>
      <div className="e-chip solid at-bl"><Lock />Owner on every agent</div>
      <div className="e-chip logos at-br">
        <p className="e-chip-k">Tools it reaches</p>
        <div className="e-chip-logos">{['jira', 'googledrive', 'github', 'snowflake'].map((k) => <span key={k}><Brand k={k} s={18} /></span>)}</div>
      </div>
    </Scene>
  );
}

/* NHI: machine identities in one AWS account, how each signs in, what each uses. */
export function NhiScene() {
  return (
    <Scene label="Sample NHI screen: machine identities in one AWS account with how each signs in and how much of its access it uses, a key found in a public repo, and a fix ready">
      <Win
        title="Machine identities · prod-payments" count="1,284"
        cols={[['Identity', '1.45fr'], ['Signs in with', '.9fr'], ['Access used', '.85fr']]}
        rows={[
          [<Name n="role/ci-deploy-prod" sub="IAM role" />, <span className="e-how">Role</span>, <span className="e-use"><i style={{ '--u': '4%' }} />9 / 214</span>],
          [<Name n="AKIA…7Q2F" sub="412 days old" />, <span className="e-how k">Access key</span>, <span className="e-use"><i style={{ '--u': '0%' }} />unused</span>],
          [<Name n="svc-reporting" sub="Service account" />, <span className="e-how t">Token</span>, <span className="e-use"><i style={{ '--u': '35%' }} />31 / 88</span>],
          [<Name n="lambda-kyc-sync" sub="Workload" />, <span className="e-how">Role</span>, <span className="e-use ok"><i style={{ '--u': '92%' }} />12 / 13</span>],
        ]}
      />
      <div className="e-chip code at-tr">
        <p className="e-chip-k">ci-deploy-prod needs only</p>
        <div className="e-tags"><code>ecr:PushImage</code><code>ecs:UpdateService</code><code>+7</code></div>
        <p className="e-chip-s">205 unused permissions can go</p>
      </div>
      <div className="e-chip alert at-ml"><span className="e-chip-ic crit"><Warn /></span>Key found in a public repo</div>
      <div className="e-chip solid at-bl">Fix ready</div>
      <div className="e-chip logos at-br">
        <p className="e-chip-k">Connected</p>
        <div className="e-chip-logos">{['aws', 'github', 'terraform', 'kubernetes'].map((k) => <span key={k}><Brand k={k} s={18} /></span>)}</div>
      </div>
    </Scene>
  );
}
