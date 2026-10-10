export class Minimap {
  constructor(canvas, world) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.world = world;
    this.ppm = 2;
    const ext = world.half + 14;
    this.ox = -ext; this.oz = -ext;
    const size = Math.ceil(ext * 2 * this.ppm);
    this.img = document.createElement('canvas');
    this.img.width = this.img.height = size;
    this.range = 75;
    this.big = false;
    this.prerender();
    this.resize();
  }
  resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const css = this.big ? Math.min(520, window.innerHeight * 0.7) : 210;
    this.canvas.style.width = this.canvas.style.height = css + 'px';
    this.canvas.width = this.canvas.height = Math.round(css * dpr);
    this.dpr = dpr;
  }
  toggleBig() {
    this.big = !this.big;
    this.range = this.big ? 175 : 75;
    this.canvas.classList.toggle('big', this.big);
    this.resize();
  }
  prerender() {
    const g = this.img.getContext('2d'), W = this.world, ppm = this.ppm;
    const X = (x) => (x - this.ox) * ppm, Z = (z) => (z - this.oz) * ppm;
    g.fillStyle = '#4f6b45'; g.fillRect(0, 0, this.img.width, this.img.height);
    g.fillStyle = '#b9b3a6';
    g.fillRect(X(-W.half - 6), Z(-W.half - 6), (W.size + 12) * ppm, (W.size + 12) * ppm);
    g.fillStyle = '#353b42';
    g.fillRect(X(-W.half), Z(-W.half), W.size * ppm, W.size * ppm);
    const blockCol = { res: '#c4bdb0', com: '#cbbfa8', off: '#b8bec6', depot: '#9fb3c2', recycle: '#b8ae94' };
    for (const b of W.blocks) {
      if (b.type.startsWith('park') || b.type === 'central') {
        g.fillStyle = '#c4bdb0'; g.fillRect(X(b.x0), Z(b.z0), W.B * ppm, W.B * ppm);
        g.fillStyle = '#6fae4a'; g.fillRect(X(b.x0 + W.SW), Z(b.z0 + W.SW), (W.B - 2 * W.SW) * ppm, (W.B - 2 * W.SW) * ppm);
      } else {
        g.fillStyle = blockCol[b.type] || '#c4bdb0';
        g.fillRect(X(b.x0), Z(b.z0), W.B * ppm, W.B * ppm);
      }
    }
    // 中央公园步道
    const cp = W.blocks.find(b => b.type === 'central');
    if (cp) {
      g.fillStyle = '#d8d0c0';
      g.fillRect(X(cp.cx - 1.6), Z(cp.z0 + W.SW), 3.2 * ppm, (W.B - 2 * W.SW) * ppm);
      g.fillRect(X(cp.x0 + W.SW), Z(cp.cz - 1.6), (W.B - 2 * W.SW) * ppm, 3.2 * ppm);
      g.beginPath(); g.arc(X(cp.cx), Z(cp.cz), 7.5 * ppm, 0, 7); g.fill();
      g.fillStyle = '#5aa9cf'; g.beginPath(); g.arc(X(cp.cx), Z(cp.cz), 3.8 * ppm, 0, 7); g.fill();
    }
    g.fillStyle = '#6f7885';
    for (const b of W.boxes) {
      const w = b.maxX - b.minX, d = b.maxZ - b.minZ;
      if (w > 60 || d > 60) continue;
      g.fillRect(X(b.minX), Z(b.minZ), w * ppm, d * ppm);
    }
    g.fillStyle = '#3f7a35';
    for (const fb of W.flowerBeds) { g.beginPath(); g.arc(X(fb.x), Z(fb.z), fb.r * ppm, 0, 7); g.fillStyle = '#e07aa0'; g.fill(); }
    // 车道中线
    g.strokeStyle = 'rgba(240,191,42,0.7)'; g.lineWidth = 1;
    for (let i = 0; i <= W.N; i++) {
      const c = W.rc(i);
      g.beginPath(); g.moveTo(X(-W.half), Z(c)); g.lineTo(X(W.half), Z(c)); g.stroke();
      g.beginPath(); g.moveTo(X(c), Z(-W.half)); g.lineTo(X(c), Z(W.half)); g.stroke();
    }
    g.font = `bold ${10 * ppm}px "Microsoft YaHei",sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const label = (txt, x, z, col) => {
      g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillText(txt, X(x) + 2, Z(z) + 2);
      g.fillStyle = col; g.fillText(txt, X(x), Z(z));
    };
    const dep = W.blocks.find(b => b.type === 'depot'), rec = W.blocks.find(b => b.type === 'recycle');
    if (dep) label('环卫中心', dep.cx, dep.cz, '#ffffff');
    if (rec) label('回收中心', rec.cx, rec.cz, '#ffffff');
  }

  draw(player, camYaw, mission, targets, t) {
    const ctx = this.ctx, w = this.canvas.width, h = this.canvas.height, cx = w / 2, cy = h / 2, dpr = this.dpr;
    const scale = (w / 2) / this.range;
    const fx = Math.sin(camYaw), fz = Math.cos(camYaw);
    const px = player.pos.x, pz = player.pos.z;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, w / 2 - 1, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = '#26303a'; ctx.fillRect(0, 0, w, h);
    const k = scale / this.ppm;
    ctx.setTransform(-fz * k, -fx * k, fx * k, -fz * k,
      scale * (-fz * (this.ox - px) + fx * (this.oz - pz)) + cx,
      scale * (-fx * (this.ox - px) - fz * (this.oz - pz)) + cy);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.img, 0, 0);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const toScreen = (x, z) => ({ x: scale * (-fz * (x - px) + fx * (z - pz)) + cx, y: scale * (-fx * (x - px) - fz * (z - pz)) + cy });
    if (mission) { ctx.save(); ctx.scale(1, 1); mission.drawMinimap(ctx, (x, z) => toScreen(x, z)); ctx.restore(); }
    // 目标
    const R = w / 2 - 10 * dpr;
    for (const tg of targets) {
      const p = toScreen(tg.x, tg.z);
      const dx = p.x - cx, dy = p.y - cy, d = Math.hypot(dx, dy);
      ctx.fillStyle = tg.color;
      ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 1.5 * dpr;
      if (d > R) {
        const ex = cx + dx / d * R, ey = cy + dy / d * R, a = Math.atan2(dy, dx);
        ctx.save(); ctx.translate(ex, ey); ctx.rotate(a);
        ctx.beginPath(); ctx.moveTo(7 * dpr, 0); ctx.lineTo(-5 * dpr, -5 * dpr); ctx.lineTo(-5 * dpr, 5 * dpr); ctx.closePath();
        ctx.fill(); ctx.stroke(); ctx.restore();
      } else {
        const pr = (4.5 + Math.sin(t * 5) * 1.2) * dpr;
        ctx.beginPath(); ctx.arc(p.x, p.y, pr, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
    }
    // 玩家
    const f = toScreen(px + Math.sin(player.heading), pz + Math.cos(player.heading));
    const a = Math.atan2(f.y - cy, f.x - cx);
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(a);
    ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#ff7a12'; ctx.lineWidth = 2 * dpr;
    ctx.beginPath(); ctx.moveTo(9 * dpr, 0); ctx.lineTo(-6 * dpr, -6 * dpr); ctx.lineTo(-3 * dpr, 0); ctx.lineTo(-6 * dpr, 6 * dpr); ctx.closePath();
    ctx.fill(); ctx.stroke(); ctx.restore();
    ctx.restore();
    // 北向标识
    const n = toScreen(px, pz - 1000);
    const na = Math.atan2(n.y - cy, n.x - cx);
    const nx = cx + Math.cos(na) * (w / 2 - 11 * dpr), ny = cy + Math.sin(na) * (w / 2 - 11 * dpr);
    ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.beginPath(); ctx.arc(nx, ny, 8 * dpr, 0, 7); ctx.fill();
    ctx.fillStyle = '#ff6b6b'; ctx.font = `bold ${10 * dpr}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('N', nx, ny + 0.5);
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 2 * dpr;
    ctx.beginPath(); ctx.arc(cx, cy, w / 2 - 1, 0, Math.PI * 2); ctx.stroke();
  }
}
