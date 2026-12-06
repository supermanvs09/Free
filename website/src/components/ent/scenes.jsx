import { FallLine } from '../FallLine.jsx';
import { Brand, Fit } from '../Dash.jsx';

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
      <div className="e-chip at-ml fl-chip"><FallLine label="Unchecked agent actions" from="Every call" to="Each one checked" /></div>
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

/* ── Agent stories: the four questions about AI agents, each shown as the
   moment it happens. A person and an agent talk; Zenstra's check appears as a
   dark card in the middle; the outcome and the apps it touches sit below.
   Drawn at 640 x 560 and scaled to fit. Sample data. ── */
const Tok = ({ c = 'k', children }) => <span className={`ags-${c}`}>{children}</span>;
function AgentStory({ label, bubbles, card, status, apps }) {
  return (
    <Fit w={640} h={560} m={360}>
      <div className="ags" role="img" aria-label={label}>
        <div className="ags-chat">
          {bubbles.map(([who, text], i) => (
            <p key={i} className={`ags-b ${who}`}>{who === 'agent' && <span className="ags-av"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><rect x="5" y="8" width="14" height="11" rx="3" /><path d="M12 4.5V8M9.5 13h.01M14.5 13h.01" /></svg></span>}{text}</p>
          ))}
        </div>
        <div className="ags-card">
          <p className="ags-h"><img src="/brand/products/zenstra.webp" alt="" width="18" height="18" />{card.title}</p>
          <div className="ags-code">{card.lines.map((l, i) => <div key={i}>{l}</div>)}</div>
        </div>
        <div className="ags-foot">
          <div className="ags-apps">{apps.map((k) => <span key={k}><Brand k={k} s={22} /></span>)}</div>
          <i className="ags-wire" />
          <span className={`ags-pill ${status[1]}`}>{status[0]}</span>
        </div>
      </div>
    </Fit>
  );
}
export const AgFind = () => <AgentStory label="Sample Zenstra discovery: 38 AI agents found across platforms, 9 without an owner"
  bubbles={[['agent', 'Scanning Copilot Studio, n8n, Claude and 4 more…']]}
  card={{ title: 'Discovery', lines: [<><Tok>found</Tok>: <Tok c="n">38</Tok> agents</>, <><Tok>claims-copilot</Tok>  owner <Tok c="s">Claims ops</Tok></>, <><Tok>support-triage</Tok>  owner <Tok c="s">CX team</Tok></>, <><Tok>invoice-agent</Tok>   owner <Tok c="r">none</Tok></>, <><Tok>shadow</Tok>: <Tok c="n">9</Tok> agents nobody registered</>] }}
  status={['9 to assign', 'warn']} apps={['microsoft', 'n8n', 'claude', 'langchain', 'cursor']} />;
export const AgGovern = () => <AgentStory label="Sample Zenstra grant: a support agent asks to refund a customer and gets a scoped, expiring token"
  bubbles={[['user', 'Can you refund ₹12,400 on order 88213?'], ['agent', 'On it. Asking for access to refunds…']]}
  card={{ title: 'Token request', lines: [<><Tok c="f">zenstra</Tok>.<Tok c="f">grant</Tok>({'{'}</>, <>  agent: <Tok c="s">'support-agent'</Tok>,</>, <>  scope: <Tok c="s">'refunds ≤ ₹25,000'</Tok>,</>, <>  owner: <Tok c="s">'S. Gupta'</Tok>, expires: <Tok c="s">'10 min'</Tok></>, <>{'});'}</>] }}
  status={['Granted, scoped', 'ok']} apps={['razorpay', 'jira', 'googledrive', 'snowflake']} />;
export const AgRun = () => <AgentStory label="Sample Zenstra runtime check: an invoice agent tries to export every customer record and is blocked"
  bubbles={[['agent', 'Exporting all customer records to a shared drive…']]}
  card={{ title: 'Action check', lines: [<><Tok>agent</Tok>  <Tok c="s">invoice-agent</Tok></>, <><Tok>task</Tok>   <Tok c="s">reconcile invoices</Tok></>, <><Tok>call</Tok>   <Tok c="f">crm.export_customers</Tok>()</>, <><Tok>check</Tok>  <Tok c="r">outside its task</Tok></>, <><Tok>record</Tok> <Tok c="n">#4821</Tok> saved for the auditor</>] }}
  status={['Blocked before it ran', 'crit']} apps={['googlecloud', 'googledrive', 'microsoft', 'snowflake']} />;
export const AgStop = () => <AgentStory label="Sample Zenstra response: a SOC analyst stops a rogue agent and its access is revoked everywhere in 1.2 seconds"
  bubbles={[['user', 'Stop invoice-agent everywhere.'], ['agent', 'Done in 1.2 s. Every grant revoked.']]}
  card={{ title: 'Revocation', lines: [<><Tok c="ok">✓</Tok> Okta token revoked</>, <><Tok c="ok">✓</Tok> GitHub key disabled</>, <><Tok c="ok">✓</Tok> AWS role detached</>, <><Tok c="ok">✓</Tok> Slack app removed</>, <><Tok>case</Tok> <Tok c="n">#4822</Tok> opened with the timeline</>] }}
  status={['Revoked, recorded', 'ok']} apps={['okta', 'github', 'aws', 'microsoft']} />;
