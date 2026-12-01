// Debug overlay: fps, frame time, draw calls, triangles. Toggled by the FPS button or the ` key.
export class DebugOverlay {
  constructor(el, button, renderer) {
    this.el = el;
    this.button = button;
    this.renderer = renderer;
    this.visible = false;
    this.frames = 0;
    this.accum = 0;
    this.fps = 0;
    this.frameMs = 0;
    this.worst = 0;
    this._worstWindow = 0;
    button.addEventListener('pointerup', () => this.toggle());
    window.addEventListener('keydown', e => { if (e.key === '`') this.toggle(); });
  }

  toggle(on = !this.visible) {
    this.visible = on;
    this.el.style.display = on ? 'block' : 'none';
    this.button.classList.toggle('on', on);
    if (on) { this._draw(); this._place(); }
  }

  // Call once per rendered frame, after renderer.render().
  frame(dtSeconds) {
    this.frames++;
    this.accum += dtSeconds;
    this._worstWindow = Math.max(this._worstWindow, dtSeconds);
    if (this.accum >= 0.5) {
      this.fps = this.frames / this.accum;
      this.frameMs = (this.accum / this.frames) * 1000;
      this.worst = this._worstWindow * 1000;
      this.frames = 0; this.accum = 0; this._worstWindow = 0;
      if (this.visible) { this._draw(); this._place(); }
    }
  }

  stats() {
    const r = this.renderer.info;
    return {
      fps: this.fps,
      frameMs: this.frameMs,
      worstMs: this.worst,
      calls: r.render.calls,
      triangles: r.render.triangles,
      geometries: r.memory.geometries,
      textures: r.memory.textures,
      pixelRatio: this.renderer.getPixelRatio(),
    };
  }

  // Just below whatever bars sit at the top of the screen where it is (they differ by page, size and orientation).
  _place() {
    const me = this.el.getBoundingClientRect();
    let top = 6;
    for (const el of document.querySelectorAll('body > *')) {
      if (el === this.el || /^(CANVAS|SCRIPT|STYLE)$/.test(el.tagName) || el.classList.contains('screen') || el.classList.contains('dialog') ||
          ['banner', 'ver', 'loading', 'fatal', 'boxsel', 'hint', 'status', 'buildhint'].includes(el.id)) continue;
      const st = getComputedStyle(el);
      if (st.position !== 'fixed' || st.display === 'none' || st.visibility === 'hidden') continue;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height || r.top > innerHeight * 0.3 || r.height > innerHeight * 0.3 || r.right <= me.left || r.left >= me.right) continue;
      top = Math.max(top, r.bottom + 6);
    }
    this.el.style.top = `${Math.round(top)}px`;
  }

  _draw() {
    const s = this.stats();
    this.el.textContent =
      `fps        ${s.fps.toFixed(0)}\n` +
      `frame ms   ${s.frameMs.toFixed(1)}  (worst ${s.worstMs.toFixed(0)})\n` +
      `draw calls ${s.calls}\n` +
      `triangles  ${s.triangles.toLocaleString()}\n` +
      `geo / tex  ${s.geometries} / ${s.textures}\n` +
      `pixel rat. ${s.pixelRatio}` +
      (this.extra ? '\n' + this.extra() : '');
  }
}
