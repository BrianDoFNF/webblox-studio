// ============================================================================
// GUI OVERLAY — renderiza a árvore PlayerGui como DOM (textContent apenas; sem
// innerHTML). Suporta Frame/TextLabel/TextButton/TextBox/ImageLabel(caixa)/
// ScrollingFrame, UICorner/UIPadding/UIStroke/UIListLayout(flex)/UIScale.
// ============================================================================
class GuiLayer {
  constructor(host) { this.host = host; this.map = new Map(); this.root = null; this.pend = new Set(); this.rebuild = false; }
  setRoot(pg) { this.root = pg; this.rebuild = true; }
  clear() { this.host.textContent = ''; this.map.clear(); this.root = null; }
  dirty(inst, structural) { if (structural) this.rebuild = true; else this.pend.add(inst); }
  absOf(inst) { const el = this.map.get(inst); if (!el) return null; const r = el.getBoundingClientRect(), h = this.host.getBoundingClientRect(); return { x: r.left - h.left, y: r.top - h.top, w: r.width, h: r.height }; }
  absSize(i) { const a = this.absOf(i); return a ? new Vector2(a.w, a.h) : new Vector2(); }
  absPos(i) { const a = this.absOf(i); return a ? new Vector2(a.x, a.y) : new Vector2(); }
  sync() {
    if (this.rebuild) { this.rebuild = false; this.pend.clear(); this.build(); return; }
    if (this.pend.size) { for (const i of this.pend) { const el = this.map.get(i); if (el) this.style(i, el); } this.pend.clear(); }
  }
  build() {
    this.host.textContent = ''; this.map.clear(); if (!this.root) return;
    const sgs = this.root.children.filter(c => c.className === 'ScreenGui').sort((a, b) => a.get('DisplayOrder') - b.get('DisplayOrder'));
    for (const sg of sgs) { const el = document.createElement('div'); el.className = 'sg'; this.map.set(sg, el); this.host.appendChild(el); if (sg.get('Enabled') === false) el.style.display = 'none'; this.kids(sg, el); }
  }
  kids(inst, el) {
    const list = inst.children.filter(c => c.isA('GuiObject') || c.isA('UIComponent'));
    const lay = inst.children.find(c => c.className === 'UIListLayout');
    if (lay && inst.isA('GuiObject')) list.sort((a, b) => (a.isA('GuiObject') ? a.get('LayoutOrder') : 0) - (b.isA('GuiObject') ? b.get('LayoutOrder') : 0));
    for (const c of list) { if (!c.isA('GuiObject')) continue; const e = this.make(c); el.appendChild(e); this.kids(c, e); }
    if (inst.isA('GuiObject')) this.style(inst, el);
  }
  make(i) {
    const cn = i.className; const el = document.createElement(cn === 'TextBox' ? 'textarea' : 'div'); el.className = 'g ' + cn; this.map.set(i, el);
    if (i.isA('GuiButton')) { el.classList.add('btn'); el.addEventListener('click', () => { i.fire('MouseButton1Click'); i.fire('Activated'); }); el.addEventListener('pointerdown', () => i.fire('MouseButton1Down')); el.addEventListener('pointerup', () => i.fire('MouseButton1Up')); }
    el.addEventListener('pointerenter', () => i.fire('MouseEnter')); el.addEventListener('pointerleave', () => i.fire('MouseLeave'));
    if (cn === 'TextBox') { el.rows = 1; el.addEventListener('input', () => { i.props.Text = el.value; }); el.addEventListener('blur', () => i.fire('FocusLost', false)); el.addEventListener('focus', () => i.fire('Focused')); }
    return el;
  }
  style(i, el) {
    if (!i.isA('GuiObject')) return; const g = (n) => i.get(n), s = el.style, P = g('Position'), S = g('Size'), A = g('AnchorPoint');
    const c3 = (c) => 'rgb(' + Math.round(c.r * 255) + ',' + Math.round(c.g * 255) + ',' + Math.round(c.b * 255) + ')';
    const par = i.parent; const inList = par && par.children && par.children.some(c => c.className === 'UIListLayout');
    s.display = g('Visible') ? '' : 'none';
    if (inList) { s.position = 'relative'; s.left = s.top = ''; s.flex = '0 0 auto'; }
    else { s.position = 'absolute'; s.left = 'calc(' + P.xs * 100 + '% + ' + P.xo + 'px)'; s.top = 'calc(' + P.ys * 100 + '% + ' + P.yo + 'px)'; }
    s.width = 'calc(' + S.xs * 100 + '% + ' + S.xo + 'px)'; s.height = 'calc(' + S.ys * 100 + '% + ' + S.yo + 'px)';
    const tr = []; if (!inList && (A.x || A.y)) tr.push('translate(' + -A.x * 100 + '%,' + -A.y * 100 + '%)'); if (g('Rotation')) tr.push('rotate(' + g('Rotation') + 'deg)');
    const sc = i.children.find(c => c.className === 'UIScale'); if (sc) tr.push('scale(' + sc.get('Scale') + ')'); s.transform = tr.join(' ');
    s.zIndex = g('ZIndex'); s.overflow = g('ClipsDescendants') ? 'hidden' : ''; s.background = g('BackgroundTransparency') >= 1 ? 'transparent' : (() => { const c = g('BackgroundColor3'); return 'rgba(' + Math.round(c.r * 255) + ',' + Math.round(c.g * 255) + ',' + Math.round(c.b * 255) + ',' + (1 - g('BackgroundTransparency')) + ')'; })();
    const bs = g('BorderSizePixel'); const st = i.children.find(c => c.className === 'UIStroke');
    s.border = st && st.get('Enabled') ? st.get('Thickness') + 'px solid ' + c3(st.get('Color')) : bs > 0 && g('BackgroundTransparency') < 1 && !i.children.some(c => c.className === 'UIStroke') ? bs + 'px solid ' + c3(g('BorderColor3')) : 'none'; s.boxSizing = 'border-box';
    const cr = i.children.find(c => c.className === 'UICorner'); s.borderRadius = cr ? (cr.get('CornerRadius').scale * 50) + '%' : ''; if (cr && cr.get('CornerRadius').offset) s.borderRadius = cr.get('CornerRadius').offset + 'px';
    const pd = i.children.find(c => c.className === 'UIPadding'); const u = (x) => x ? 'calc(' + x.scale * 100 + '% + ' + x.offset + 'px)' : '0'; s.padding = pd ? [pd.get('PaddingTop'), pd.get('PaddingRight'), pd.get('PaddingBottom'), pd.get('PaddingLeft')].map(u).join(' ') : '';
    const ll = i.children.find(c => c.className === 'UIListLayout');
    if (ll) { s.display = g('Visible') ? 'flex' : 'none'; s.flexDirection = ll.getEnumName('FillDirection') === 'Horizontal' ? 'row' : 'column'; s.gap = ll.get('Padding').offset + 'px'; const ha = ll.getEnumName('HorizontalAlignment'), va = ll.getEnumName('VerticalAlignment'); const m = { Left: 'flex-start', Top: 'flex-start', Center: 'center', Right: 'flex-end', Bottom: 'flex-end' }; if (s.flexDirection === 'column') { s.alignItems = m[ha]; s.justifyContent = m[va]; } else { s.justifyContent = m[ha]; s.alignItems = m[va]; } }
    if (i.className === 'ScrollingFrame') { s.overflow = 'auto'; }
    if (i.className === 'TextBox') { el.placeholder = g('PlaceholderText'); if (document.activeElement !== el) el.value = g('Text'); }
    if (i.props.Text !== undefined || i.isA('TextLabel') || i.isA('TextButton') || i.className === 'TextBox') {
      if (i.className !== 'TextBox') { const t = String(g('Text')); let tn = el.firstChild && el.firstChild.nodeType === 3 ? el.firstChild : null; if (!tn) { tn = document.createTextNode(''); el.insertBefore(tn, el.firstChild); } if (tn.nodeValue !== t) tn.nodeValue = t; }
      const ts = g('TextSize'); s.color = c3(g('TextColor3')); s.opacity = ''; s.fontSize = ts + 'px'; s.whiteSpace = g('TextWrapped') ? 'pre-wrap' : 'pre'; s.textAlign = { Left: 'left', Right: 'right', Center: 'center' }[i.getEnumName('TextXAlignment')] || 'center';
      s.fontFamily = ({ Code: 'monospace', Arcade: 'monospace', Legacy: 'Arial', SourceSans: 'system-ui,sans-serif' })[i.getEnumName('Font') || ''] || 'system-ui,sans-serif'; if ((i.getEnumName('Font') || '').indexOf('Bold') >= 0) s.fontWeight = '700';
      s.display = g('Visible') ? 'flex' : 'none'; const ya = i.getEnumName('TextYAlignment'); s.alignItems = ya === 'Top' ? 'flex-start' : ya === 'Bottom' ? 'flex-end' : 'center'; const xa = i.getEnumName('TextXAlignment'); s.justifyContent = xa === 'Left' ? 'flex-start' : xa === 'Right' ? 'flex-end' : 'center';
      if (g('TextScaled')) s.fontSize = 'min(' + Math.max(8, ts) + 'px, 60%)';
    }
  }
}
