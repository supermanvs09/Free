import { EMAIL_RE } from '../components/Form.jsx';

/* The demo request: what each product's session covers, and the checks the
   form runs. Shared by the Demo page and the in-place form in the call to action. */
// Values match what the lead endpoint already receives.
export const OPTIONS = [
  ['all', 'All products', ['Which identities carry the most risk for you', 'How the products fit your environment', 'A plan for a first deployment']],
  ['zenstra', 'Zenstra AI (AI agent security)', ['Discovering the agents and MCP servers you run', 'A live allow, hold or block on a real tool call', 'The decision record your auditors would see']],
  ['adapid', 'adapID AI (identity risk and fraud)', ['A risk score rising, with its reasons', 'Step-up, hold and block by policy', 'Fraud decisions at the payee, in milliseconds']],
  ['nhi', 'NHI Security for AWS', ['Connecting a sandbox account with one read-only role', 'Granted versus used permissions', 'Behavioural baselines and leaked secrets']],
  ['dpdpa', 'ICMS Compliance Suite (DPDPA)', ['Personal data found across your stores', 'Access checked against purpose and consent', 'An audit package generated in minutes']],
];

export const MARK = { zenstra: 'zenstra', adapid: 'adapid', nhi: 'adapid', dpdpa: 'icms' };

export const validate = (v) => {
  const e = {};
  if (!v.name.trim()) e.name = 'Please enter your name.';
  if (!v.company.trim()) e.company = 'Please enter your company name.';
  if (!v.product) e.product = 'Please choose a product.';
  if (!EMAIL_RE.test(v.email.trim())) e.email = 'Please enter a valid work email.';
  if (v.mobile.replace(/\D/g, '').length < 8) e.mobile = 'Please enter a valid phone number.';
  return e;
};
export const toPayload = (v) => ({ name: v.name.trim(), request_type: 'demo', company_name: v.company.trim(), email_id: v.email.trim(), mobile_number: v.mobile.trim(), products: v.product });

