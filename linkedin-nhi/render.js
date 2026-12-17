const {chromium}=require('playwright');const fs=require('fs');
(async()=>{const t=fs.readFileSync('template.html','utf8').replace('{{TICKS}}',fs.readFileSync('ticks.html','utf8')).replace('{{LOG}}',fs.readFileSync('log.html','utf8'));
const b=await chromium.launch();
for(const [name,brand] of [['nhi-linkedin.png','<div class="brand mono">zenstra.ai</div>'],['nhi-linkedin-nobrand.png','']]){
 const p=await b.newPage({viewport:{width:1080,height:1350},deviceScaleFactor:2});
 await p.setContent(t.replace('{{BRAND}}',brand),{waitUntil:'networkidle'});await p.evaluate(()=>document.fonts.ready);
 const ov=await p.evaluate(()=>document.querySelector('.wrap').scrollHeight);console.log(name,ov,await p.evaluate(()=>{const f=document.querySelector('.foot').getBoundingClientRect();const pl=document.querySelector('.pillars').getBoundingClientRect();return [pl.bottom,f.top,f.bottom]}));
 await p.screenshot({path:name});}
await b.close();})();
