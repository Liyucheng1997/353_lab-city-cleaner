export class Input {
  constructor(dom) {
    this.down = new Set();
    this.pressedSet = new Set();
    this.dragX = 0; this.dragY = 0; this.wheel = 0;
    this.dragging = false; this.lastDragTime = 0;
    const block = ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
    window.addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      if (!this.down.has(e.code)) this.pressedSet.add(e.code);
      this.down.add(e.code);
      if (block.includes(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.down.delete(e.code));
    window.addEventListener('blur', () => this.down.clear());
    dom.addEventListener('mousedown', (e) => {
      if (e.button !== 0 && e.button !== 2) return;
      this.dragging = true; this.lx = e.clientX; this.ly = e.clientY;
    });
    dom.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('mouseup', () => { this.dragging = false; });
    window.addEventListener('mousemove', (e) => {
      if (!this.dragging) return;
      this.dragX += e.clientX - this.lx; this.dragY += e.clientY - this.ly;
      this.lx = e.clientX; this.ly = e.clientY;
      this.lastDragTime = performance.now();
    });
    dom.addEventListener('wheel', (e) => { this.wheel += Math.sign(e.deltaY); }, { passive: true });
  }
  isDown(...codes) { for (const c of codes) if (this.down.has(c)) return true; return false; }
  pressed(...codes) { for (const c of codes) if (this.pressedSet.has(c)) return true; return false; }
  consume(code) { this.pressedSet.delete(code); }
  endFrame() { this.pressedSet.clear(); this.dragX = 0; this.dragY = 0; this.wheel = 0; }
}
