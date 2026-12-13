// ============================================================================
// INPUT — teclado/mouse (teclas configuráveis), controles touch automáticos
// (joystick, pulo, câmera por arrasto, botão de interação), UserInputService.
// ============================================================================
const KEYNAMES = { Space: 'Space', Tab: 'Tab', Escape: 'Escape', Backspace: 'Backspace', Enter: 'Return', ShiftLeft: 'LeftShift', ShiftRight: 'RightShift', ControlLeft: 'LeftControl', ControlRight: 'RightControl', AltLeft: 'LeftAlt', AltRight: 'RightAlt', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', Delete: 'Delete' };
const DIGITS = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
function codeToKeyName(code) { let m; if ((m = /^Key([A-Z])$/.exec(code))) return m[1]; if ((m = /^Digit(\d)$/.exec(code))) return DIGITS[+m[1]]; if (/^F\d+$/.test(code)) return code; return KEYNAMES[code]; }
const DEFAULT_BINDS = { forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', jump: 'Space' };
const ALT_BINDS = { forward: 'ArrowUp', back: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' };

class InputSystem {
  constructor(canvas, container) {
    this.canvas = canvas; this.container = container; this.keys = new Set(); this.mouse = { x: 0, y: 0, buttons: new Set(), dx: 0, dy: 0 };
    this.lookDx = 0; this.lookDy = 0; this.zoomD = 0; this.moveX = 0; this.moveY = 0; this.jumpHeld = false; this.enabled = false; this.game = null; this.actions = [];
    this.binds = Object.assign({}, DEFAULT_BINDS); this.cfg = { joy: 1, btn: 1, opacity: 0.75, leftHanded: false, sens: 1, invertY: false, forceTouch: 'auto' };
    this.isTouch = false; this.touches = new Map(); this.joy = null; this.mouseObj = null; this.interactTarget = null; this.cbs = [];
    try { const s = JSON.parse(localStorage.getItem('wbx.input') || 'null'); if (s) { Object.assign(this.binds, s.binds || {}); Object.assign(this.cfg, s.cfg || {}); } } catch (e) {}
    this.detectTouch(); this.buildTouchUI(); this.attach();
  }
  save() { try { localStorage.setItem('wbx.input', JSON.stringify({ binds: this.binds, cfg: this.cfg })); } catch (e) {} }
  detectTouch() { const f = this.cfg.forceTouch; this.isTouch = f === 'on' ? true : f === 'off' ? false : (window.matchMedia && matchMedia('(pointer: coarse)').matches) || ('ontouchstart' in window && navigator.maxTouchPoints > 0); }
  setTouchMode(m) { this.cfg.forceTouch = m; this.detectTouch(); this.applyTouchCfg(); this.save(); }
  isKeyDown(kc) { const n = kc && kc.name; if (!n) return false; for (const c of this.keys) if (codeToKeyName(c) === n) return true; return false; }
  pressedKeyItems() { const o = []; for (const c of this.keys) { const n = codeToKeyName(c); if (n) o.push(enumItem('KeyCode', ENUMS.KeyCode.byName.get(n).value)); } return o; }
  isMouseDown(b) { return this.mouse.buttons.has(b && b.value !== undefined ? b.value : 0); }
  mousePos() { return new Vector2(this.mouse.x, this.mouse.y); }
  consumeDelta() { const d = new Vector2(this.mouse.dx, this.mouse.dy); this.mouse.dx = this.mouse.dy = 0; return d; }
  bindAction(name, fn, vm, keys, touch) { this.unbindAction(name); this.actions.push({ name, fn, vm, keys: keys.filter(k => k instanceof EnumItem), touch }); }
  unbindAction(name) { this.actions = this.actions.filter(a => a.name !== name); }
  // ---- eventos
  fireUIS(name, kc, type, state, pos, delta, processed = false) {
    const uis = this.game && this.game.uis; if (!uis) return;
    const obj = new InputObject(kc || enumItem('KeyCode', 0), enumItem('UserInputType', type), enumItem('UserInputState', state), pos, delta);
    uis.fire(name, obj, processed);
    if (kc && kc.value) for (const a of this.actions) if (a.keys.includes(kc)) a.vm.spawn(a.fn, [a.name, enumItem('UserInputState', state), obj]);
    return obj;
  }
  keyEvent(e, down) {
    if (!this.enabled) return; const tag = (e.target && e.target.tagName) || ''; if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    const name = codeToKeyName(e.code); if (down === this.keys.has(e.code)) { if (down) e.preventDefault(); return; }
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
    if (down) this.keys.add(e.code); else this.keys.delete(e.code);
    if (name) { const kc = enumItem('KeyCode', ENUMS.KeyCode.byName.get(name).value); this.fireUIS(down ? 'InputBegan' : 'InputEnded', kc, 8, down ? 0 : 2); if (down && e.code === this.binds.jump) this.game && this.game.uis && this.game.uis.fire('JumpRequest'); }
    this.updateMove();
  }
  updateMove() {
    if (this.touches.size && this.joy) return;
    const k = this.keys, b = this.binds, a = ALT_BINDS;
    const f = (k.has(b.forward) || k.has(a.forward) ? 1 : 0) - (k.has(b.back) || k.has(a.back) ? 1 : 0), r = (k.has(b.right) || k.has(a.right) ? 1 : 0) - (k.has(b.left) || k.has(a.left) ? 1 : 0);
    this.moveX = r; this.moveY = f; this.jumpHeld = k.has(b.jump);
  }
  attach() {
    const c = this.canvas; let rmb = false;
    addEventListener('keydown', e => this.keyEvent(e, true)); addEventListener('keyup', e => this.keyEvent(e, false));
    addEventListener('blur', () => { this.keys.clear(); this.updateMove(); });
    c.addEventListener('contextmenu', e => e.preventDefault());
    c.addEventListener('pointerdown', e => {
      if (e.pointerType === 'touch') return; this.mouse.buttons.add(e.button); this.mouse.x = e.offsetX; this.mouse.y = e.offsetY; if (e.button === 2) { rmb = true; try { c.setPointerCapture(e.pointerId); } catch (_) {} }
      const type = [0, 2, 1][e.button] !== undefined ? [0, 2, 1][e.button] : 0; if (this.enabled) { this.fireUIS('InputBegan', null, e.button === 0 ? 0 : e.button === 2 ? 1 : 2, 0, new Vector3(e.offsetX, e.offsetY, 0)); if (e.button === 0) this.cbs.forEach(f => f('click', e.offsetX, e.offsetY)); }
    });
    c.addEventListener('pointerup', e => { if (e.pointerType === 'touch') return; this.mouse.buttons.delete(e.button); if (e.button === 2) rmb = false; if (this.enabled) this.fireUIS('InputEnded', null, e.button === 0 ? 0 : e.button === 2 ? 1 : 2, 2, new Vector3(e.offsetX, e.offsetY, 0)); });
    c.addEventListener('pointermove', e => {
      if (e.pointerType === 'touch') return; const dx = e.movementX || 0, dy = e.movementY || 0; this.mouse.x = e.offsetX; this.mouse.y = e.offsetY; this.mouse.dx += dx; this.mouse.dy += dy;
      if (this.enabled) this.fireUIS('InputChanged', null, 4, 1, new Vector3(e.offsetX, e.offsetY, 0), new Vector3(dx, dy, 0));
      if (rmb || document.pointerLockElement === c) { this.lookDx += dx; this.lookDy += dy; }
    });
    c.addEventListener('wheel', e => { e.preventDefault(); this.zoomD += e.deltaY; if (this.enabled) this.fireUIS('InputChanged', null, 3, 1, new Vector3(0, 0, 0), new Vector3(0, -Math.sign(e.deltaY), 0)); }, { passive: false });
    // touch
    const R = () => this.container.getBoundingClientRect();
    c.addEventListener('touchstart', e => { if (!this.enabled) return; e.preventDefault(); for (const t of e.changedTouches) this.touchStart(t, R()); }, { passive: false });
    c.addEventListener('touchmove', e => { if (!this.enabled) return; e.preventDefault(); for (const t of e.changedTouches) this.touchMove(t, R()); }, { passive: false });
    const end = e => { for (const t of e.changedTouches) this.touchEnd(t, R()); };
    c.addEventListener('touchend', end); c.addEventListener('touchcancel', end);
  }
  // ---- UI touch
  buildTouchUI() {
    const root = this.ui = document.createElement('div'); root.className = 'touch-ui'; root.innerHTML = '<div class="joy-base"><div class="joy-knob"></div></div><button class="tbtn jump" aria-label="Pular">⤒</button><button class="tbtn act" aria-label="Interagir" hidden>✋</button>';
    this.container.appendChild(root); this.joyBase = root.querySelector('.joy-base'); this.joyKnob = root.querySelector('.joy-knob'); this.jumpBtn = root.querySelector('.jump'); this.actBtn = root.querySelector('.act');
    const press = (b, down) => { this.touchJump = down; this.jumpHeld = down || this.keys.has(this.binds.jump); if (down && this.game && this.game.uis) this.game.uis.fire('JumpRequest'); };
    this.jumpBtn.addEventListener('touchstart', e => { e.preventDefault(); e.stopPropagation(); press(this.jumpBtn, true); this.jumpBtn.classList.add('on'); }, { passive: false });
    const up = e => { e.preventDefault(); press(this.jumpBtn, false); this.jumpBtn.classList.remove('on'); };
    this.jumpBtn.addEventListener('touchend', up); this.jumpBtn.addEventListener('touchcancel', up);
    this.actBtn.addEventListener('touchstart', e => { e.preventDefault(); e.stopPropagation(); this.cbs.forEach(f => f('interact')); }, { passive: false });
    this.actBtn.addEventListener('click', () => this.cbs.forEach(f => f('interact')));
    this.applyTouchCfg();
  }
  applyTouchCfg() {
    const r = this.ui; r.style.display = this.isTouch && this.enabled ? 'block' : 'none'; r.style.setProperty('--joy', 130 * this.cfg.joy + 'px'); r.style.setProperty('--btn', 78 * this.cfg.btn + 'px'); r.style.opacity = this.cfg.opacity; r.classList.toggle('lefty', this.cfg.leftHanded);
  }
  setInteract(visible, label) { this.actBtn.hidden = !visible || !this.isTouch; if (label) this.actBtn.title = label; }
  setEnabled(on) { this.enabled = on; this.keys.clear(); this.touches.clear(); this.joy = null; this.moveX = this.moveY = 0; this.applyTouchCfg(); }
  inJoyZone(x, y, rect) { const left = this.cfg.leftHanded ? x > rect.width * 0.5 : x < rect.width * 0.5; return left && y > rect.height * 0.35; }
  touchStart(t, rect) {
    const x = t.clientX - rect.left, y = t.clientY - rect.top;
    if (!this.joy && this.inJoyZone(x, y, rect)) { this.joy = { id: t.identifier, ox: x, oy: y }; this.touches.set(t.identifier, 'joy'); this.joyBase.style.left = x + 'px'; this.joyBase.style.top = y + 'px'; this.joyBase.classList.add('show'); this.joyKnob.style.transform = 'translate(0,0)'; }
    else { this.touches.set(t.identifier, { kind: 'look', lx: x, ly: y, sx: x, sy: y, t0: performance.now(), moved: 0 }); }
    this.fireUIS('InputBegan', null, 7, 0, new Vector3(x, y, 0)); if (this.game && this.game.uis) this.game.uis.fire('TouchStarted', new InputObject(enumItem('KeyCode', 0), enumItem('UserInputType', 7), enumItem('UserInputState', 0), new Vector3(x, y, 0)), false);
  }
  touchMove(t, rect) {
    const x = t.clientX - rect.left, y = t.clientY - rect.top; const st = this.touches.get(t.identifier);
    if (st === 'joy' && this.joy && this.joy.id === t.identifier) {
      const max = 55 * this.cfg.joy; let dx = x - this.joy.ox, dy = y - this.joy.oy; const l = Math.hypot(dx, dy); if (l > max) { dx = dx / l * max; dy = dy / l * max; }
      this.joyKnob.style.transform = `translate(${dx}px,${dy}px)`; const dz = 0.12; let nx = dx / max, ny = -dy / max; const m = Math.hypot(nx, ny); if (m < dz) { nx = 0; ny = 0; } this.moveX = nx; this.moveY = ny;
    } else if (st && st.kind === 'look') {
      const dx = x - st.lx, dy = y - st.ly; st.lx = x; st.ly = y; st.moved += Math.abs(dx) + Math.abs(dy); this.lookDx += dx * 1.4; this.lookDy += dy * 1.4;
      const looks = [...this.touches.values()].filter(v => v && v.kind === 'look'); if (looks.length === 2) { const [a, b] = looks; const d = Math.hypot(a.lx - b.lx, a.ly - b.ly); if (this.pinch) this.zoomD += (this.pinch - d) * 3; this.pinch = d; }
      this.fireUIS('InputChanged', null, 7, 1, new Vector3(x, y, 0), new Vector3(dx, dy, 0));
    }
  }
  touchEnd(t, rect) {
    const st = this.touches.get(t.identifier); this.touches.delete(t.identifier); this.pinch = 0;
    if (st === 'joy') { this.joy = null; this.moveX = this.moveY = 0; this.joyBase.classList.remove('show'); }
    else if (st && st.kind === 'look' && st.moved < 12 && performance.now() - st.t0 < 350) { this.cbs.forEach(f => f('click', st.sx, st.sy)); }
    const x = t.clientX - rect.left, y = t.clientY - rect.top; this.fireUIS('InputEnded', null, 7, 2, new Vector3(x, y, 0));
  }
  consumeLook() { const r = [this.lookDx * this.cfg.sens, this.lookDy * this.cfg.sens * (this.cfg.invertY ? -1 : 1)]; this.lookDx = this.lookDy = 0; return r; }
  consumeZoom() { const z = this.zoomD; this.zoomD = 0; return z; }
  jump() { return this.jumpHeld || !!this.touchJump; }
}
