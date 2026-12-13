import { chromium } from 'playwright';
const O = process.argv[2], DPR = +(process.argv[3]||1);
const b = await chromium.launch({executablePath:'/opt/pw-browsers/chromium'});
const p = await b.newPage({ viewport:{width:1920,height:1080}, deviceScaleFactor:DPR });
const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.goto('http://127.0.0.1:4180/tools/brand-versions/index.html'); await p.evaluate(()=>document.fonts.ready); await p.waitForTimeout(500);
for (const id of ['v1','v2','v3']) await p.locator('#'+id).screenshot({path:`${O}/${id}.jpg`, quality:88});
console.log('errors', errs);
await b.close();
