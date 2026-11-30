// Open Peeps (CC0) via react-peeps (MIT) -> tight standalone SVGs for the explainer.
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const Peep = require('react-peeps').default;
const fs = require('fs');
const { chromium } = require('playwright');
const big = { x: -1200, y: -400, width: 4000, height: 4400 };
const render = (props) => renderToStaticMarkup(React.createElement(Peep, { style: { width: 800, height: 880 }, viewBox: big, strokeColor: '#1c1f26', backgroundColor: '#ffffff', ...props }));
(async () => {
  const shots = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  const br = await chromium.launch(); const pg = await br.newPage();
  fs.mkdirSync('fig', { recursive: true });
  for (const [name, props] of shots) {
    const svg = render(props);
    await pg.setContent(`<body style="margin:0">${svg}</body>`);
    const b = await pg.evaluate(() => { const g = document.querySelector('svg > g'); const r = g.getBBox(); return [r.x, r.y, r.width, r.height]; });
    const pad = 12; const vb = `${(b[0] - pad).toFixed(0)} ${(b[1] - pad).toFixed(0)} ${(b[2] + 2 * pad).toFixed(0)} ${(b[3] + 2 * pad).toFixed(0)}`;
    const tight = svg.replace(/<svg style="[^"]*" viewBox="[^"]*"/, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}"`);
    fs.writeFileSync(`fig/${name}.svg`, tight); console.log(name, vb);
  }
  await br.close();
})();
