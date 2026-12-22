import * as THREE from 'three';
import { makeRng } from './utils.js';

export function canvasTexture(w, h, draw, { srgb = true, aniso = 8, wrap = true } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  return t;
}

function speckle(g, w, h, rng, count, colors, smin, smax, alpha) {
  for (let i = 0; i < count; i++) {
    g.globalAlpha = alpha * (0.35 + rng() * 0.65);
    g.fillStyle = colors[(rng() * colors.length) | 0];
    const s = smin + rng() * (smax - smin);
    g.fillRect(rng() * w, rng() * h, s, s);
  }
  g.globalAlpha = 1;
}

function blotches(g, w, h, rng, count, color, rmin, rmax, alpha) {
  for (let i = 0; i < count; i++) {
    const x = rng() * w, y = rng() * h, r = rmin + rng() * (rmax - rmin);
    for (const [ox, oy] of [[0, 0], [w, 0], [-w, 0], [0, h], [0, -h]]) {
      const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
      gr.addColorStop(0, color.replace('A', alpha));
      gr.addColorStop(1, color.replace('A', 0));
      g.fillStyle = gr;
      g.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
    }
  }
}

export const Tex = {};
const signCache = new Map();

export function signTexture(text, bg = '#1f7a3e', fg = '#ffffff', w = 512, h = 128, font = 'bold 72px') {
  const key = text + bg + fg + w + h + font;
  if (signCache.has(key)) return signCache.get(key);
  const t = canvasTexture(w, h, (g) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    if (!bg.startsWith('rgba(0,0,0,0')) { g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 6; g.strokeRect(6, 6, w - 12, h - 12); }
    g.fillStyle = fg;
    g.font = `${font} "Microsoft YaHei","PingFang SC",sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2 + 4);
  }, { wrap: false });
  signCache.set(key, t);
  return t;
}

export function buildTextures() {
  const rng = makeRng(1337);

  Tex.asphalt = canvasTexture(512, 512, (g, w, h) => {
    g.fillStyle = '#4a4d51'; g.fillRect(0, 0, w, h);
    blotches(g, w, h, rng, 14, 'rgba(30,32,35,A)', 30, 110, 0.25);
    blotches(g, w, h, rng, 8, 'rgba(110,112,115,A)', 30, 90, 0.12);
    speckle(g, w, h, rng, 14000, ['#3b3d41', '#56595e', '#2f3134', '#62656a', '#6d6f72'], 1, 2.5, 0.7);
    g.strokeStyle = 'rgba(22,22,24,0.55)'; g.lineWidth = 1.2;
    for (let i = 0; i < 5; i++) {
      let x = rng() * w, y = rng() * h;
      g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 14; k++) { x += (rng() - 0.5) * 22; y += (rng() - 0.3) * 16; g.lineTo(x, y); }
      g.stroke();
    }
  });

  Tex.pavers = canvasTexture(512, 512, (g, w, h) => {
    g.fillStyle = '#8f8a82'; g.fillRect(0, 0, w, h);
    const pw = 64, ph = 32;
    const cols = ['#bdb8ae', '#c6c1b7', '#b1aca2', '#c9c3b8', '#aea89e'];
    for (let r = 0; r < h / ph; r++) {
      const off = (r % 2) * pw / 2;
      for (let c = -1; c < w / pw + 1; c++) {
        let col = cols[(rng() * cols.length) | 0];
        if (rng() < 0.05) col = '#b39d8e';
        g.fillStyle = col;
        g.fillRect(c * pw + off + 2, r * ph + 2, pw - 4, ph - 4);
      }
    }
    speckle(g, w, h, rng, 7000, ['#9a958c', '#d3cec4', '#8a857d'], 1, 2, 0.45);
    blotches(g, w, h, rng, 6, 'rgba(80,75,70,A)', 30, 70, 0.12);
  });

  Tex.grass = canvasTexture(512, 512, (g, w, h) => {
    g.fillStyle = '#4f8a35'; g.fillRect(0, 0, w, h);
    blotches(g, w, h, rng, 18, 'rgba(110,160,60,A)', 40, 120, 0.25);
    blotches(g, w, h, rng, 14, 'rgba(40,80,25,A)', 40, 120, 0.25);
    const cols = ['#5d9c3c', '#447a2c', '#6aa845', '#3d6e28', '#77b552', '#558f36'];
    for (let i = 0; i < 16000; i++) {
      g.strokeStyle = cols[(rng() * cols.length) | 0];
      g.globalAlpha = 0.5 + rng() * 0.5;
      g.lineWidth = 1 + rng();
      const x = rng() * w, y = rng() * h, a = -Math.PI / 2 + (rng() - 0.5) * 1.2, l = 3 + rng() * 6;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
    }
    g.globalAlpha = 1;
  });

  Tex.concrete = canvasTexture(512, 512, (g, w, h) => {
    g.fillStyle = '#a7a6a1'; g.fillRect(0, 0, w, h);
    blotches(g, w, h, rng, 12, 'rgba(120,118,112,A)', 40, 120, 0.25);
    blotches(g, w, h, rng, 8, 'rgba(200,200,195,A)', 40, 120, 0.2);
    speckle(g, w, h, rng, 9000, ['#9a9994', '#b6b5b0', '#8c8b86'], 1, 2, 0.5);
    g.fillStyle = 'rgba(70,70,68,0.6)';
    g.fillRect(0, 0, w, 3); g.fillRect(0, 0, 3, h); g.fillRect(0, h / 2, w, 2); g.fillRect(w / 2, 0, 2, h);
  });

  Tex.roof = canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#6f6e70'; g.fillRect(0, 0, w, h);
    speckle(g, w, h, rng, 8000, ['#5c5b5d', '#848386', '#4e4d50', '#929194'], 1, 2.5, 0.8);
  });

  Tex.dirt = canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#6b5440'; g.fillRect(0, 0, w, h);
    speckle(g, w, h, rng, 5000, ['#5a4533', '#7d6550', '#4a3829', '#8a7058'], 1, 3, 0.8);
  });

  Tex.corrugated = canvasTexture(128, 128, (g, w, h) => {
    for (let y = 0; y < h; y += 8) {
      const gr = g.createLinearGradient(0, y, 0, y + 8);
      gr.addColorStop(0, '#c9ccd0'); gr.addColorStop(0.5, '#eef0f2'); gr.addColorStop(1, '#9ea2a7');
      g.fillStyle = gr; g.fillRect(0, y, w, 8);
    }
  });

  Tex.diamondPlate = canvasTexture(128, 128, (g, w, h) => {
    g.fillStyle = '#a9adb2'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#d7dade';
    for (let y = 0; y < h; y += 16) for (let x = 0; x < w; x += 16) {
      g.save(); g.translate(x + ((y / 16) % 2) * 8 + 4, y + 4); g.rotate((y / 16) % 2 ? 0.8 : -0.8);
      g.fillRect(-5, -1.2, 10, 2.4); g.restore();
    }
  });

  // 立面贴图：4 开间 × 4 层（16m × 14m）
  const facade = (style, seed) => canvasTexture(512, 448, (g, w, h) => {
    const r = makeRng(seed);
    g.fillStyle = style.wall; g.fillRect(0, 0, w, h);
    if (style.brick) {
      for (let y = 0; y < h; y += 8) {
        const off = ((y / 8) % 2) * 9;
        for (let x = -18; x < w; x += 18) {
          const v = 0.85 + r() * 0.3;
          g.fillStyle = `rgb(${165 * v | 0},${82 * v | 0},${58 * v | 0})`;
          g.fillRect(x + off + 1, y + 1, 16, 6);
        }
      }
    } else {
      speckle(g, w, h, r, 4000, ['rgba(0,0,0,0.25)', 'rgba(255,255,255,0.35)'], 1, 2, 0.35);
    }
    const bayW = 128, floorH = 112;
    if (style.type === 'office') {
      const gr = g.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, style.glassTop); gr.addColorStop(1, style.glassBot);
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x += 32) {
        for (let y = 0; y < h; y += floorH) {
          g.fillStyle = `rgba(255,255,255,${r() * 0.12})`; g.fillRect(x, y, 32, floorH);
          if (r() < 0.12) { g.fillStyle = 'rgba(255,240,200,0.18)'; g.fillRect(x + 2, y + 20, 28, floorH - 26); }
        }
      }
      g.fillStyle = style.spandrel;
      for (let y = 0; y < h; y += floorH) g.fillRect(0, y, w, 18);
      g.fillStyle = style.mullion;
      for (let x = 0; x < w; x += 32) g.fillRect(x, 0, 3, h);
      for (let y = 0; y < h; y += floorH) { g.fillRect(0, y + 17, w, 3); g.fillRect(0, y, w, 2); }
      g.fillStyle = 'rgba(255,255,255,0.08)';
      g.beginPath(); g.moveTo(40, 0); g.lineTo(200, 0); g.lineTo(60, h); g.lineTo(-100, h); g.fill();
      return;
    }
    for (let f = 0; f < 4; f++) for (let b = 0; b < 4; b++) {
      const x0 = b * bayW, y0 = f * floorH;
      const ww = style.winW * bayW, wh = style.winH * floorH;
      const wx = x0 + (bayW - ww) / 2, wy = y0 + floorH * 0.2;
      g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(wx - 7, wy - 7, ww + 14, wh + 16);
      g.fillStyle = style.frame; g.fillRect(wx - 5, wy - 5, ww + 10, wh + 10);
      const gr = g.createLinearGradient(0, wy, 0, wy + wh);
      gr.addColorStop(0, '#a9cbe0'); gr.addColorStop(0.55, '#55768f'); gr.addColorStop(1, '#2e4457');
      g.fillStyle = gr; g.fillRect(wx, wy, ww, wh);
      const k = r();
      if (k < 0.28) {
        const cc = ['#d9a066', '#b8574a', '#e6d3a3', '#7a9a6a', '#c9c2b8'][(r() * 5) | 0];
        g.fillStyle = cc; g.globalAlpha = 0.85;
        g.fillRect(wx, wy, ww * 0.28, wh); g.fillRect(wx + ww * 0.72, wy, ww * 0.28, wh);
        g.globalAlpha = 1;
      } else if (k < 0.45) {
        g.fillStyle = 'rgba(235,232,225,0.85)';
        const bh = wh * (0.3 + r() * 0.6);
        for (let y = wy; y < wy + bh; y += 5) g.fillRect(wx, y, ww, 3);
      } else if (k < 0.55) {
        g.fillStyle = 'rgba(255,222,160,0.45)'; g.fillRect(wx, wy, ww, wh);
      }
      g.fillStyle = 'rgba(255,255,255,0.16)';
      g.beginPath(); g.moveTo(wx, wy + wh * 0.6); g.lineTo(wx + ww * 0.5, wy); g.lineTo(wx + ww * 0.7, wy); g.lineTo(wx, wy + wh); g.fill();
      g.fillStyle = style.frame;
      g.fillRect(wx + ww / 2 - 2, wy, 4, wh);
      g.fillRect(wx, wy + wh * 0.3, ww, 3);
      g.fillStyle = style.sill; g.fillRect(wx - 9, wy + wh + 4, ww + 18, 7);
      if (style.ac && r() < 0.3) {
        const ax = wx + ww + 10 > x0 + bayW - 4 ? wx - 30 : wx + ww + 8;
        g.fillStyle = '#e9e9e6'; g.fillRect(ax, wy + wh - 26, 24, 22);
        g.strokeStyle = '#999'; g.lineWidth = 1;
        g.beginPath(); g.arc(ax + 12, wy + wh - 15, 7, 0, Math.PI * 2); g.stroke();
      }
    }
    if (style.band) {
      g.fillStyle = style.band;
      for (let f = 0; f < 4; f++) g.fillRect(0, f * floorH + floorH - 7, w, 7);
    }
  });

  Tex.facades = [
    { tex: facade({ wall: '#e6d6bb', frame: '#f4f1ea', sill: '#cfc4b0', winW: 0.55, winH: 0.55, ac: true, band: '#d3c2a5' }, 11), kind: 'res' },
    { tex: facade({ wall: '#c7d1da', frame: '#ffffff', sill: '#aab4be', winW: 0.6, winH: 0.58, ac: true }, 12), kind: 'res' },
    { tex: facade({ wall: '#a5553a', brick: true, frame: '#efe9e0', sill: '#d9d0c4', winW: 0.5, winH: 0.55, ac: true }, 13), kind: 'res' },
    { tex: facade({ wall: '#f0e9dc', frame: '#5b6470', sill: '#c9c0b0', winW: 0.7, winH: 0.6, band: '#d8cdb8' }, 14), kind: 'com' },
    { tex: facade({ wall: '#e9b98f', frame: '#fffaf2', sill: '#d79f72', winW: 0.6, winH: 0.55, ac: true }, 15), kind: 'res' },
    { tex: facade({ type: 'office', glassTop: '#8fb6d4', glassBot: '#2f5873', spandrel: '#3b4652', mullion: '#c9d2da' }, 16), kind: 'off' },
    { tex: facade({ type: 'office', glassTop: '#9fb9b5', glassBot: '#29474a', spandrel: '#2d3436', mullion: '#9aa5a8' }, 17), kind: 'off' },
    { tex: facade({ type: 'office', glassTop: '#b4c3d6', glassBot: '#3a4d6b', spandrel: '#e6e6e6', mullion: '#f0f0f0' }, 18), kind: 'off' },
  ];

  // 商铺门面 8m × 4.2m
  Tex.shops = [0, 1, 2, 3].map(i => canvasTexture(512, 268, (g, w, h) => {
    const r = makeRng(100 + i);
    const frame = ['#2f3338', '#5a3d2b', '#e8e4dc', '#1d4e5f'][i];
    g.fillStyle = frame; g.fillRect(0, 0, w, h);
    const gr = g.createLinearGradient(0, 40, 0, h);
    gr.addColorStop(0, '#c4dbe8'); gr.addColorStop(1, '#4b6578');
    for (let k = 0; k < 2; k++) {
      const x0 = 14 + k * 250, ww = 228;
      g.fillStyle = gr; g.fillRect(x0, 50, ww, h - 62);
      if (k === 1) {
        g.fillStyle = '#20262c'; g.fillRect(x0 + 140, 50, 80, h - 62);
        g.fillStyle = 'rgba(200,230,255,0.35)'; g.fillRect(x0 + 146, 58, 32, h - 76); g.fillRect(x0 + 182, 58, 32, h - 76);
        g.fillStyle = '#bbb'; g.fillRect(x0 + 176, 140, 3, 30); g.fillRect(x0 + 182, 140, 3, 30);
      }
      for (let s = 0; s < 3; s++) {
        const sy = 110 + s * 45;
        g.fillStyle = 'rgba(60,50,40,0.5)'; g.fillRect(x0 + 8, sy, k === 1 ? 120 : ww - 16, 4);
        for (let p = 0; p < 12; p++) {
          if (k === 1 && p > 5) break;
          g.fillStyle = `hsl(${r() * 360},55%,${45 + r() * 25}%)`;
          g.fillRect(x0 + 12 + p * 18, sy - 14 - r() * 10, 12, 14 + r() * 8);
        }
      }
      g.fillStyle = 'rgba(255,255,255,0.18)';
      g.beginPath(); g.moveTo(x0, 160); g.lineTo(x0 + 120, 50); g.lineTo(x0 + 160, 50); g.lineTo(x0, 220); g.fill();
    }
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(0, h - 12, w, 12);
  }));

  Tex.awnings = ['#c0392b', '#1e7d4f', '#2463a6', '#d68910', '#7d3c98'].map(col => canvasTexture(256, 128, (g, w, h) => {
    for (let x = 0; x < w; x += 32) {
      g.fillStyle = (x / 32) % 2 ? '#f4f1ea' : col; g.fillRect(x, 0, 32, h);
    }
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, 'rgba(255,255,255,0.15)'); gr.addColorStop(1, 'rgba(0,0,0,0.25)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  }));

  Tex.manhole = canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#3e4246'; g.fillRect(0, 0, w, h);
    g.save(); g.translate(128, 128);
    g.strokeStyle = '#26292c'; g.lineWidth = 6;
    for (const r of [120, 100, 60]) { g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.stroke(); }
    g.lineWidth = 4;
    for (let a = 0; a < 16; a++) {
      g.save(); g.rotate(a / 16 * Math.PI * 2);
      g.beginPath(); g.moveTo(62, 0); g.lineTo(98, 0); g.stroke(); g.restore();
    }
    g.fillStyle = '#55595e';
    for (let x = -50; x <= 50; x += 14) for (let y = -50; y <= 50; y += 14) if (x * x + y * y < 52 * 52) g.fillRect(x - 4, y - 4, 8, 8);
    g.fillStyle = '#6a6e73'; g.font = 'bold 26px "Microsoft YaHei",sans-serif'; g.textAlign = 'center';
    g.fillText('污 水', 0, 86);
    g.restore();
    speckle(g, w, h, rng, 2000, ['#2a2d30', '#5a5e63', '#6b4b33'], 1, 3, 0.5);
  });

  Tex.dust = canvasTexture(128, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    for (let i = 0; i < 40; i++) {
      const x = 20 + rng() * 88, y = 20 + rng() * 88, r = 14 + rng() * 30;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, 'rgba(182,164,136,0.42)'); gr.addColorStop(1, 'rgba(182,164,136,0)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
    }
    speckle(g, w, h, rng, 900, ['rgba(120,95,65,1)', 'rgba(200,175,135,1)'], 1, 2, 0.5);
  }, { wrap: false });

  Tex.stain = canvasTexture(128, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    for (let i = 0; i < 18; i++) {
      const x = 34 + rng() * 60, y = 34 + rng() * 60, r = 10 + rng() * 26;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, 'rgba(30,24,18,0.55)'); gr.addColorStop(1, 'rgba(30,24,18,0)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
    }
  }, { wrap: false });

  // 水面法线贴图
  Tex.waterNormal = (() => {
    const S = 256, hgt = new Float32Array(S * S);
    for (let o = 0; o < 4; o++) {
      const n = 4 << o, amp = 1 / (o + 1);
      const grid = []; for (let i = 0; i < n * n; i++) grid.push(rng());
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const fx = x / S * n, fy = y / S * n, ix = Math.floor(fx), iy = Math.floor(fy);
        const tx = fx - ix, ty = fy - iy;
        const a = grid[(iy % n) * n + ix % n], b = grid[(iy % n) * n + (ix + 1) % n];
        const c = grid[((iy + 1) % n) * n + ix % n], d = grid[((iy + 1) % n) * n + (ix + 1) % n];
        const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
        hgt[y * S + x] += amp * ((a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy);
      }
    }
    return canvasTexture(S, S, (g) => {
      const img = g.createImageData(S, S);
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const l = hgt[y * S + (x - 1 + S) % S], r = hgt[y * S + (x + 1) % S];
        const u = hgt[((y - 1 + S) % S) * S + x], d = hgt[((y + 1) % S) * S + x];
        let nx = (l - r) * 6, ny = (u - d) * 6, nz = 1;
        const len = Math.hypot(nx, ny, nz); nx /= len; ny /= len; nz /= len;
        const i = (y * S + x) * 4;
        img.data[i] = (nx * 0.5 + 0.5) * 255; img.data[i + 1] = (ny * 0.5 + 0.5) * 255;
        img.data[i + 2] = (nz * 0.5 + 0.5) * 255; img.data[i + 3] = 255;
      }
      g.putImageData(img, 0, 0);
    }, { srgb: false });
  })();

  Tex.beam = canvasTexture(64, 256, (g, w, h) => {
    const gr = g.createLinearGradient(0, h, 0, 0);
    gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.35)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  }, { srgb: false });

  Tex.hatch = canvasTexture(128, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,205,40,0.9)';
    for (let i = -h; i < w; i += 32) {
      g.beginPath(); g.moveTo(i, h); g.lineTo(i + 16, h); g.lineTo(i + 16 + h, 0); g.lineTo(i + h, 0); g.fill();
    }
  }, { srgb: true });

  Tex.logo = canvasTexture(512, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.scale(2, 2);
    g.fillStyle = '#1f8a4c';
    g.beginPath(); g.ellipse(52, 64, 30, 44, -0.6, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#fff'; g.lineWidth = 4; g.beginPath(); g.moveTo(32, 92); g.lineTo(70, 38); g.stroke();
    g.fillStyle = '#1f8a4c'; g.font = 'bold 40px "Microsoft YaHei",sans-serif';
    g.textBaseline = 'middle'; g.fillText('城市环卫', 92, 52);
    g.font = 'bold 18px Arial'; g.fillStyle = '#e67e22'; g.fillText('CITY CLEAN', 96, 92);
  }, { wrap: false });

  Tex.plate = canvasTexture(256, 84, (g, w, h) => {
    g.fillStyle = '#1554b8'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#fff'; g.lineWidth = 4; g.strokeRect(5, 5, w - 10, h - 10);
    g.fillStyle = '#fff'; g.font = 'bold 46px "Microsoft YaHei",sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('环A·08866', w / 2, h / 2 + 2);
  }, { wrap: false });

  Tex.binGeneral = canvasTexture(128, 160, (g, w, h) => {
    g.fillStyle = '#2e7d32'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#fff'; g.font = 'bold 26px "Microsoft YaHei",sans-serif'; g.textAlign = 'center';
    g.fillText('其他垃圾', w / 2, 130);
    g.strokeStyle = '#fff'; g.lineWidth = 5;
    g.strokeRect(44, 34, 40, 52); g.beginPath(); g.moveTo(36, 34); g.lineTo(92, 34); g.stroke();
    g.beginPath(); g.moveTo(56, 26); g.lineTo(72, 26); g.stroke();
  }, { wrap: false });
  Tex.binRecycle = canvasTexture(128, 160, (g, w, h) => {
    g.fillStyle = '#1c5fa8'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#fff'; g.font = 'bold 26px "Microsoft YaHei",sans-serif'; g.textAlign = 'center';
    g.fillText('可回收物', w / 2, 130);
    g.strokeStyle = '#fff'; g.lineWidth = 6;
    for (let k = 0; k < 3; k++) {
      g.save(); g.translate(64, 62); g.rotate(k * Math.PI * 2 / 3);
      g.beginPath(); g.moveTo(-14, -26); g.lineTo(14, -26); g.lineTo(6, -34); g.stroke(); g.restore();
    }
  }, { wrap: false });

  Tex.cloud = canvasTexture(256, 128, (g, w, h) => {
    for (let i = 0; i < 22; i++) {
      const x = 50 + rng() * 156, y = 50 + rng() * 40, r = 20 + rng() * 34;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
    }
  }, { wrap: false });

  const gauge = (max, step, unit, red) => canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#0c0e10'; g.fillRect(0, 0, w, h); g.translate(128, 128); g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let i = 0; i <= max / step * 2; i++) { const v = i * step / 2, a = (225 - v / max * 270) * Math.PI / 180, big = i % 2 === 0, r0 = big ? 92 : 102; g.strokeStyle = v >= red ? '#ff4b3a' : '#e8edf0'; g.lineWidth = big ? 5 : 2.5; g.beginPath(); g.moveTo(Math.cos(a) * r0, -Math.sin(a) * r0); g.lineTo(Math.cos(a) * 114, -Math.sin(a) * 114); g.stroke(); if (big) { g.fillStyle = g.strokeStyle; g.font = 'bold 21px Arial'; g.fillText(String(v), Math.cos(a) * 72, -Math.sin(a) * 72); } }
    g.fillStyle = '#8fd0ee'; g.font = '18px Arial'; g.fillText(unit, 0, 52);
  }, { wrap: false });
  Tex.gaugeV = gauge(60, 10, 'km/h', 50); Tex.gaugeR = gauge(30, 5, '×100 rpm', 25);
  Tex.navi = canvasTexture(320, 180, (g, w, h) => {
    g.fillStyle = '#16232c'; g.fillRect(0, 0, w, h); g.fillStyle = '#22384a'; for (let x = 0; x < 5; x++) for (let y = 0; y < 3; y++) g.fillRect(8 + x * 64, 34 + y * 50, 48, 36); g.fillStyle = '#2f6b45'; g.fillRect(136, 84, 48, 36);
    g.strokeStyle = '#ffb02e'; g.lineWidth = 6; g.lineJoin = 'round'; g.beginPath(); g.moveTo(64, 180); g.lineTo(64, 77); g.lineTo(192, 77); g.lineTo(192, 30); g.stroke(); g.fillStyle = '#4fd1ff'; g.beginPath(); g.moveTo(64, 118); g.lineTo(54, 140); g.lineTo(64, 134); g.lineTo(74, 140); g.fill();
    g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(0, 0, w, 26); g.fillStyle = '#fff'; g.font = 'bold 16px "Microsoft YaHei"'; g.textBaseline = 'middle'; g.fillText('城市环卫作业终端', 10, 14); g.fillStyle = '#6ee7a0'; g.fillText('● 在线', 252, 14);
  }, { wrap: false });
  Tex.chevron = canvasTexture(256, 64, (g, w, h) => {
    g.fillStyle = '#f4f2ee'; g.fillRect(0, 0, w, h); g.fillStyle = '#d3241c';
    for (let x = -h; x < w + h; x += 64) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + 32, h); g.lineTo(x + 32 + h, 0); g.lineTo(x + h, 0); g.fill(); }
  });
  return Tex;
}
