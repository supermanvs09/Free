// Builds the film's characters from unDraw SVGs: drop parts, recolour, crop to what is left.
// node build.cjs <outdir>   (spec below)
const { chromium } = require('playwright'); const fs = require('fs');
const SRC = process.env.UNDRAW || '/tmp/claude-0/-home-user-Free/17719bd1-0499-58c9-802c-024d28e84f53/scratchpad/undraw/x-undraw-svg-2.0.0.tgz/package/svgs/';
const OUT = process.argv[2];
const CISO = { skin: '#c98d6b', shade: '#9a5c45', top: '#2f5bea', hair: '#16141f' };
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const SPEC = {
  // the employees: three colleagues, three different looks
  team: { src: 'people', drop: [0, 14], idx: { 19: '#2e9b6c', 26: '#e2a13b', 28: '#e2a13b', 30: '#e2a13b', 24: '#b07a55', 27: '#b07a55', 29: '#b07a55', 16: '#f3c6a5', 17: '#f3c6a5', 20: '#f3c6a5', 22: '#f3c6a5', 6: '#dbe4ff', 8: '#dbe4ff', 10: '#dbe4ff' }, map: {} },
  // the CISO, always long dark hair and a cobalt jacket
  'ciso-alert': { src: 'warnings', drop: [4, ...range(12, 24)], idx: { 5: '#1c1f26' }, map: { '#e6e6e6': CISO.top, '#ed9da0': CISO.skin, '#090814': CISO.hair } },
  'ciso-press': { src: 'press-play', keep: [10, 11, 12, 24, 25, 26, 27, 29, 30, 31, 32, 33, 34], map: { '#3f3d56': CISO.top, '#ffb8b8': CISO.skin, '#2f2e41': CISO.hair } },
  'ciso-stand': { src: 'online-stats', keep: range(11, 23), idx: { 13: CISO.top, 18: CISO.top, 22: CISO.top }, map: { '#9f616a': CISO.skin, '#090814': CISO.hair } },
  'ciso-close': { src: 'professional-woman-avatar', drop: [10, 11, 12], idx: { 1: '#dbe4ff', 4: CISO.top, 5: CISO.top, 8: CISO.top, 9: CISO.top, 15: CISO.top, 13: '#1c1f26' }, map: { '#ffb6b6': CISO.skin, '#090814': CISO.hair } },
  // the CISO at her desk in her office, the film's first shot
  'ciso-desk': { src: 'workspace', drop: [31], idx: { 2: CISO.top, 3: CISO.top, 11: CISO.top, 12: CISO.top, 28: CISO.top, 26: '#1c1f26', 6: '#c8a97e', 7: '#c8a97e', 8: '#c8a97e', 16: '#b8976a', 25: '#c8a97e', 5: '#555b68', 15: '#555b68', 17: '#555b68', 18: '#555b68', 19: '#555b68', 20: '#555b68', 21: '#555b68', 22: '#555b68', 23: '#555b68', 24: '#555b68', 33: '#1c1f26' }, map: { '#ffb6b6': CISO.skin, '#090814': CISO.hair } },
  // a plant for her office
  plant: { src: 'plants', keep: range(7, 17), idx: { 17: '#c8734f' }, cur: '#2e9b6c', map: { '#d6d6e3': '#3d7a5a' } },
  // the attacker behind the valid login
  attacker: { src: 'hacker-mind', drop: [331], idx: { 0: '#0d1733' }, cur: '#d24b44', map: {} },
};
(async () => {
  const br = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}); const pg = await br.newPage();
  for (const [name, s] of Object.entries(SPEC)) {
    let svg = fs.readFileSync(SRC + s.src + '.svg', 'utf8');
    await pg.setContent(svg);
    const out = await pg.evaluate(({ s }) => {
      const S = document.querySelector('svg'); const els = [...S.querySelectorAll('path,circle,ellipse,rect,polygon,line,polyline')];
      els.forEach((e, i) => {
        if ((s.drop && s.drop.includes(i)) || (s.keep && !s.keep.includes(i))) { e.remove(); return; }
        const f = (e.getAttribute('fill') || '').toLowerCase();
        if (s.idx && s.idx[i]) e.setAttribute('fill', s.idx[i]);
        else if (s.map[f]) e.setAttribute('fill', s.map[f]);
        else if (f === 'currentcolor') e.setAttribute('fill', s.cur || '#1c1f26');
      });
      const b = S.getBBox(), p = 2;
      S.setAttribute('viewBox', `${b.x - p} ${b.y - p} ${b.width + 2 * p} ${b.height + 2 * p}`);
      S.removeAttribute('width'); S.removeAttribute('height'); S.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      return [S.outerHTML, Math.round(b.width + 2 * p), Math.round(b.height + 2 * p)];
    }, { s });
    fs.writeFileSync(`${OUT}/${name}.svg`, out[0]); console.log(name, out[1], out[2]);
  }
  await br.close();
})();

// The team, one person per file, each in the whole group's frame, so the three
// stack back into the group exactly and can each react on their own.
// Element numbers are their order in team.svg (left woman, man, right woman).
const PEOPLE = { 'team-a': [13, 19], 'team-b': [20, 27], 'team-c': [0, 12] };
(async () => {
  await new Promise((r) => setTimeout(r, 4000)); // after the build above has written team.svg
  const br = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}); const pg = await br.newPage();
  const team = fs.readFileSync(`${OUT}/team.svg`, 'utf8');
  for (const [name, [a, b]] of Object.entries(PEOPLE)) {
    await pg.setContent(team);
    const svg = await pg.evaluate(([a, b]) => { [...document.querySelectorAll('path,circle,ellipse,rect,polygon,line,polyline')].forEach((e, i) => { if (i < a || i > b) e.remove(); }); return document.querySelector('svg').outerHTML; }, [a, b]);
    fs.writeFileSync(`${OUT}/${name}.svg`, svg); console.log(name);
  }
  await br.close();
})();
