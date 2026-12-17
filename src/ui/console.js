// The command console (v80, Testing Area only for now): one long military-metal panel along the bottom of the screen,
// like a classic RTS. From the left: the minimap (with Pause, Ranges, Nav and FPS on tabs above it), a 3 x 4 grid of
// command buttons (whichever the selection can use: Move, Defend, Deploy, ...) and a big context area (empty for now).
// It moves the existing HUD elements into place, so all their handlers keep working. Styles: #console in index.html.

const TABS = ['btnPause', 'btnRanges', 'btnNav', 'btnDebug', 'btnRetreat'];        // (Retreat: campaign battles only, v129)
// The command grid, in reading order. Hidden buttons (not for this selection) take no cell, so the rest pack up.
const COMMANDS = ['btnKind', 'btnStop', 'btnAll', 'btnDefend', 'btnHoldFire', 'btnTarget',
  'btnBoard', 'btnDeploy', 'btnSmoke', 'btnJump', 'btnTransfer', 'btnBridge', 'btnAmbush', 'btnResupply', 'btnUp', 'btnDown'];
export const CONSOLE_CELLS = 12;          // 3 columns x 4 rows (the sketch); 9 would be grid-template-rows: repeat(3, ...)

// A tileable worn-metal picture drawn on a canvas: olive gunmetal, brushed grain, mottling, scratches and grime.
// base / light: the plate's colour and its light blotches (olive for the console, grey for the build items).
function metalTexture(size = 256, base = '#464a3d', light = '120,124,100') {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d');
  let s = 80;                                                    // (seeded: the same plate every time)
  const rnd = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  g.fillStyle = base; g.fillRect(0, 0, size, size);
  const wrap = (f) => { for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size]) f(dx, dy); };
  for (let i = 0; i < 70; i++) {                                 // mottling: soft light and dark blotches
    const x = rnd() * size, y = rnd() * size, r = 12 + rnd() * 40, dark = rnd() < 0.55;
    wrap((dx, dy) => {
      const gr = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
      gr.addColorStop(0, dark ? 'rgba(20,22,16,0.16)' : `rgba(${light},0.10)`); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
    });
  }
  for (let i = 0; i < 900; i++) {                                // brushed grain: faint horizontal streaks
    const y = rnd() * size, x = rnd() * size, w = 10 + rnd() * 70;
    g.fillStyle = rnd() < 0.5 ? `rgba(255,255,235,${0.015 + rnd() * 0.03})` : `rgba(0,0,0,${0.02 + rnd() * 0.04})`;
    g.fillRect(x, y, w, 1); g.fillRect(x - size, y, w, 1);
  }
  g.lineCap = 'round';
  for (let i = 0; i < 40; i++) {                                 // scratches: bright metal showing through
    const x = rnd() * size, y = rnd() * size, a = rnd() * Math.PI, l = 4 + rnd() * 22;
    g.strokeStyle = `rgba(200,200,180,${0.10 + rnd() * 0.18})`; g.lineWidth = 0.6 + rnd() * 0.6;
    wrap((dx, dy) => { g.beginPath(); g.moveTo(x + dx, y + dy); g.lineTo(x + dx + Math.cos(a) * l, y + dy + Math.sin(a) * l); g.stroke(); });
  }
  const img = g.getImageData(0, 0, size, size), d = img.data;    // fine speckle
  for (let i = 0; i < d.length; i += 4) { const n = (rnd() - 0.5) * 14; d[i] += n; d[i + 1] += n; d[i + 2] += n * 0.8; }
  g.putImageData(img, 0, 0);
  return c.toDataURL('image/png');
}

export function buildConsole() {
  document.documentElement.style.setProperty('--metal', `url(${metalTexture()})`);
  document.documentElement.style.setProperty('--metalGrey', `url(${metalTexture(256, '#56595b', '128,130,132')})`);   // (build items, v84)
  const con = document.createElement('div');
  con.id = 'console';
  con.innerHTML = `
    <div id="conTabs" class="plate"></div>
    <div class="plate"><div class="bay" id="conMap"></div></div>
    <div class="plate"><div class="bay" id="conCmds"><div class="slots">${'<i></i>'.repeat(CONSOLE_CELLS)}</div><div class="grid" id="cmdGrid"></div></div></div>
    <div class="plate ctxplate"><div class="bay" id="ctxArea"></div></div>`;
  document.body.appendChild(con);
  const $ = id => document.getElementById(id);
  for (const id of TABS) $('conTabs').appendChild($(id));
  $('btnPause').textContent = 'Pause';                          // (one line on a tab)
  $('conMap').appendChild($('minimap'));
  for (const id of COMMANDS) $('cmdGrid').appendChild($(id));
  // Everything else on the HUD keeps clear of the console (--conH: its height).
  const setH = () => {
    document.body.style.setProperty('--conH', `${Math.ceil(con.getBoundingClientRect().height)}px`);
    document.body.style.setProperty('--tabsR', `${Math.ceil(document.getElementById('conTabs').getBoundingClientRect().right)}px`);   // (Dev sits beside the tabs)
  };
  setH();
  // (next frame: setting it inside the observer's callback would resize what other observers watch, a loop warning)
  if (window.ResizeObserver) new ResizeObserver(() => requestAnimationFrame(setH)).observe(con); else addEventListener('resize', setH);
  return con;
}
