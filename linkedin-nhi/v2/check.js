const {chromium}=require('playwright');(async()=>{const b=await chromium.launch();const p=await b.newPage();
await p.setContent('<link href="https://fonts.googleapis.com/css2?family=Instrument+Serif&family=JetBrains+Mono&display=block" rel="stylesheet"><p style="font-family:Instrument Serif">x</p><p style="font-family:JetBrains Mono">x</p>',{waitUntil:'networkidle'});
await p.evaluate(()=>document.fonts.ready);console.log(await p.evaluate(()=>[document.fonts.check('16px "Instrument Serif"'),document.fonts.check('16px "JetBrains Mono"')]));await b.close()})();
