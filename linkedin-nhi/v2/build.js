const {chromium}=require('playwright');
const ticks=(c)=>Array.from({length:183},(_,i)=>`<i style="left:${(i*28.5/5220*100).toFixed(3)}%;background:${c}"></i>`).join('');
const head=`<link href="https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=JetBrains+Mono:wght@400;500&display=block" rel="stylesheet">
<style>*{margin:0;padding:0;box-sizing:border-box}html,body{width:1080px;height:1350px;overflow:hidden}
body{font-family:Inter,sans-serif;-webkit-font-smoothing:antialiased;position:relative}
.m{font-family:"JetBrains Mono",monospace}.s{font-family:"Instrument Serif",serif;font-weight:400}
.strip{position:relative;height:56px}.strip i{position:absolute;bottom:0;width:2px;height:100%}
</style>`;
const A=`${head}<body style="background:#0B0B0D;color:#EDEDED">
<div style="position:absolute;left:88px;top:96px" class="m"><span style="font-size:20px;letter-spacing:.08em;color:#8A8A90">183 TRANSFERS · 87 MINUTES</span></div>
<div style="position:absolute;left:80px;top:250px">
 <div style="font-family:'Inter Display';font-weight:700;font-size:440px;line-height:.85;letter-spacing:-.06em;color:#FF4D5E">28</div>
 <div style="font-family:'Inter Display';font-weight:600;font-size:96px;letter-spacing:-.03em;margin-top:12px">seconds.</div>
 <p style="margin-top:44px;font-size:36px;line-height:1.35;color:#A6A6AD;max-width:820px">That's how often an autonomous program moved money out of an NBFC.<br><span style="color:#EDEDED">183 times in a row.</span></p>
</div>
<div style="position:absolute;left:88px;right:88px;bottom:110px"><div class="strip">${ticks('#FF4D5E')}</div>
<div class="m" style="display:flex;justify-content:space-between;margin-top:14px;font-size:17px;color:#6E6E75"><span>00:00</span><span>87:00</span></div></div>
</body>`;
const B=`${head}<body style="background:#F3F0E8;color:#141414">
<div class="m" style="position:absolute;left:96px;right:96px;top:110px;font-size:21px;color:#6B675E;display:flex;justify-content:space-between;border-bottom:1.5px solid #141414;padding-bottom:22px">
<span>01:26:27&nbsp;&nbsp;svc-agent-07&nbsp;&nbsp;transfer.execute</span><span style="color:#D42A3A;font-weight:500">EXECUTED</span></div>
<div class="s" style="position:absolute;left:90px;top:300px;font-size:178px;line-height:.95;letter-spacing:-.02em">Who approved<br>transfer <i>#183?</i></div>
<div style="position:absolute;left:96px;right:96px;bottom:120px;font-size:32px;line-height:1.4;color:#3A3833;max-width:820px">
183 fraudulent transfers. 87 minutes.<br>One autonomous program — and a lot of permissions nobody was watching.</div>
</body>`;
const C=`${head}<body style="background:radial-gradient(1100px 800px at 70% 20%,#12233F 0%,#070B14 65%);color:#F2F4F8">
<div class="s" style="position:absolute;left:84px;top:170px;font-size:210px;line-height:.92;letter-spacing:-.02em">Who's<br>watching<br><i style="color:#7DD3FC">the AI?</i></div>
<div style="position:absolute;left:90px;right:90px;bottom:120px">
<p style="font-size:34px;line-height:1.35;color:#AEB6C6;margin-bottom:46px">183 transfers. 87 minutes.<br><span style="color:#F2F4F8">One every 28 seconds.</span></p>
<div class="strip" style="height:44px">${ticks('#7DD3FC')}</div></div>
</body>`;
(async()=>{const b=await chromium.launch();
for(const [n,h] of [['A-28-seconds.png',A],['B-who-approved.png',B],['C-whos-watching.png',C]]){
const p=await b.newPage({viewport:{width:1080,height:1350},deviceScaleFactor:2});
await p.setContent('<!DOCTYPE html><html><head><meta charset="utf-8">'+h+'</html>',{waitUntil:'networkidle'});await p.evaluate(()=>document.fonts.ready);
await p.screenshot({path:n});}
await b.close();})();
