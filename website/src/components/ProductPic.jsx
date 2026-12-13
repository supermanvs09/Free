import { PANELS } from '../home/Platforms.jsx';

/* One picture per product, shared by the Products menu and the Solutions
   product tabs: the platform's own flat screen for adapID, Zenstra and ICMS,
   a photograph of the work for each adapID product. */
const PHOTO = { '/adapid-ai': ['hero-person', '62% 22%'], '/adapid-ai/nhi-security': ['p-aws', '50% 50%'], '/adapid-ai/fraud-prevention': ['p-payment', '50% 35%'], '/ad-security': ['p-servers', '50% 50%'] };
const SCREEN = { adapid: 'adapid', '/agentic-ai/agentic-identity': 'zenstra', '/dpdpa-compliance': 'icms' };

export default function ProductPic({ to, className = '' }) {
  const Panel = PANELS[SCREEN[to]];
  if (Panel) return <div className={`pk-pic mn-pic ${className}`} aria-hidden="true"><Panel /></div>;
  const [img, pos] = PHOTO[to] || [];
  return img ? <div className={`mn-pic photo ${className}`} aria-hidden="true"><img src={`/img/photos/${img}.webp`} alt="" style={{ objectPosition: pos }} loading="lazy" decoding="async" /></div> : null;
}
