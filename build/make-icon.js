// Renders the app's SVG logo to build/icon.ico (16–256 px PNG frames).
// Run with:  npm run icon
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const SVG = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'><rect x='2' y='2' width='60' height='60' rx='14' fill='#0b2e59'/><path d='M15 45 V31 L29 21 L43 31 V45 Z' fill='none' stroke='#fff' stroke-width='3.2' stroke-linejoin='round'/><path d='M8 25 C 16 19, 22 15, 33 13' fill='none' stroke='#5eead4' stroke-width='3' stroke-linecap='round'/><path d='M47 18 h10 M49 23 h7 M51 28 h4' stroke='#f59e0b' stroke-width='2.6' stroke-linecap='round'/></svg>`;
const SIZES = [16, 24, 32, 48, 64, 128, 256];

app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false, webPreferences: { offscreen: true } });
  await w.loadURL('data:text/html,<body style="margin:0"></body>');
  const svgUrl = 'data:image/svg+xml;base64,' + Buffer.from(SVG).toString('base64');
  const pngs = [];
  for (const s of SIZES) {
    const b64 = await w.webContents.executeJavaScript(`new Promise(r => { const i = new Image(); i.onload = () => {
      const c = document.createElement('canvas'); c.width = c.height = ${s};
      const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(i, 0, 0, ${s}, ${s});
      r(c.toDataURL('image/png').split(',')[1]); }; i.src = ${JSON.stringify(svgUrl)}; })`);
    pngs.push(Buffer.from(b64, 'base64'));
  }
  // ICO container: header + directory + PNG payloads
  const head = Buffer.alloc(6); head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(pngs.length, 4);
  let off = 6 + 16 * pngs.length; const dir = [];
  pngs.forEach((p, i) => {
    const e = Buffer.alloc(16), s = SIZES[i];
    e.writeUInt8(s >= 256 ? 0 : s, 0); e.writeUInt8(s >= 256 ? 0 : s, 1);
    e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6); e.writeUInt32LE(p.length, 8); e.writeUInt32LE(off, 12);
    off += p.length; dir.push(e);
  });
  fs.writeFileSync(path.join(__dirname, 'icon.ico'), Buffer.concat([head, ...dir, ...pngs]));
  fs.writeFileSync(path.join(__dirname, 'icon.png'), pngs[pngs.length - 1]);
  console.log('Wrote build/icon.ico and build/icon.png');
  app.quit();
});
