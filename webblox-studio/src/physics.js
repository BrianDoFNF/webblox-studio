// ============================================================================
// PHYSICS — colisão convexa (SAT) para caixas/cunhas, grade espacial, raycast,
// controlador de personagem (gravidade, pulo, degraus, rampas) e corpos
// dinâmicos simples (translação apenas; sem rotação física, sem dinâmica
// entre corpos dinâmicos). Esfera/cilindro/malhas são aproximados por caixa.
// ============================================================================
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm3 = (a) => { const l = Math.hypot(a[0], a[1], a[2]); return l < 1e-9 ? null : [a[0] / l, a[1] / l, a[2] / l]; };
const FLOOR_NY = 0.6; // normais com y acima disso são "chão"

function makeHull(cf, hx, hy, hz, wedge) {
  const r = cf.r;
  const lv = wedge ? [[-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz], [hx, -hy, -hz], [hx, -hy, hz], [hx, hy, hz]]
    : [[-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, -hz], [-hx, hy, hz], [hx, -hy, -hz], [hx, -hy, hz], [hx, hy, -hz], [hx, hy, hz]];
  const v = []; let mnx = 1e30, mny = 1e30, mnz = 1e30, mxx = -1e30, mxy = -1e30, mxz = -1e30, cx = 0, cy = 0, cz = 0;
  for (const p of lv) {
    const x = r[0] * p[0] + r[1] * p[1] + r[2] * p[2] + cf.x, y = r[3] * p[0] + r[4] * p[1] + r[5] * p[2] + cf.y, z = r[6] * p[0] + r[7] * p[1] + r[8] * p[2] + cf.z;
    v.push([x, y, z]); cx += x; cy += y; cz += z;
    if (x < mnx) mnx = x; if (x > mxx) mxx = x; if (y < mny) mny = y; if (y > mxy) mxy = y; if (z < mnz) mnz = z; if (z > mxz) mxz = z;
  }
  const ex = [r[0], r[3], r[6]], ey = [r[1], r[4], r[7]], ez = [r[2], r[5], r[8]];
  const nrm = [ex, ey, ez], edg = [ex, ey, ez];
  if (wedge) {
    const ns = norm3([r[1] * hz + r[2] * -hy, r[4] * hz + r[5] * -hy, r[7] * hz + r[8] * -hy]), ds = norm3([r[1] * hy + r[2] * hz, r[4] * hy + r[5] * hz, r[7] * hy + r[8] * hz]);
    if (ns) nrm.push(ns); if (ds) edg.push(ds);
  }
  const n = v.length;
  return { v, nrm, edg, aabb: [mnx, mny, mnz, mxx, mxy, mxz], c: [cx / n, cy / n, cz / n] };
}
function projectHull(h, ax) { let mn = 1e30, mx = -1e30; for (const p of h.v) { const d = p[0] * ax[0] + p[1] * ax[1] + p[2] * ax[2]; if (d < mn) mn = d; if (d > mx) mx = d; } return [mn, mx]; }
// retorna null ou {n (aponta de b para a), d}
function satMTV(a, b, wantMTV = true) {
  let bestD = 1e30, bestN = null;
  const test = (ax) => {
    const pa = projectHull(a, ax), pb = projectHull(b, ax);
    const ov = Math.min(pa[1], pb[1]) - Math.max(pa[0], pb[0]); if (ov <= 1e-7) return false;
    if (ov < bestD) { bestD = ov; bestN = ax; } return true;
  };
  for (const n of a.nrm) if (!test(n)) return null;
  for (const n of b.nrm) if (!test(n)) return null;
  for (const e1 of a.edg) for (const e2 of b.edg) { const c = norm3(cross3(e1, e2)); if (c && !test(c)) return null; }
  if (!wantMTV) return { n: [0, 1, 0], d: 0 };
  let n = bestN; const dx = [a.c[0] - b.c[0], a.c[1] - b.c[1], a.c[2] - b.c[2]];
  if (dot3(n, dx) < 0) n = [-n[0], -n[1], -n[2]];
  return { n, d: bestD };
}
function rayPlanes(o, d, planes, maxT) { // planos em espaço local: {n, d} com n·p <= d dentro
  let t0 = 0, t1 = maxT, nIn = null;
  for (const pl of planes) {
    const nd = pl.n[0] * d[0] + pl.n[1] * d[1] + pl.n[2] * d[2], no = pl.n[0] * o[0] + pl.n[1] * o[1] + pl.n[2] * o[2] - pl.d;
    if (Math.abs(nd) < 1e-12) { if (no > 0) return null; continue; }
    const t = -no / nd;
    if (nd < 0) { if (t > t0) { t0 = t; nIn = pl.n; } } else if (t < t1) t1 = t;
    if (t0 > t1) return null;
  }
  return nIn || t0 > 0 ? { t: t0, n: nIn || [0, 1, 0] } : (t0 === 0 && nIn === null ? { t: 0, n: [0, 1, 0] } : null);
}

class Collider {
  constructor(inst) { this.inst = inst; this.hull = null; this.cells = []; this.big = false; this.dynamic = false; this.stamp = 0; this.touching = new Set(); this.sleep = false; }
}

class Physics {
  constructor() {
    this.cell = 16; this.grid = new Map(); this.bigList = new Set(); this.all = new Set(); this.stamp = 0; this.dynamics = new Set(); this.touchers = new Set();
    this.gravity = 196.2; this.chars = []; this.followers = []; this.fallenY = -500; this.stats = { colliders: 0, dynamic: 0 };
  }
  // ---- registro
  shapeOf(inst) {
    const cn = inst.className;
    if (cn === 'WedgePart') return 'wedge';
    return 'box';
  }
  add(inst) {
    if (inst.phys) return; const c = new Collider(inst); inst.phys = c; this.all.add(c);
    c.dynamic = !inst.get('Anchored') && !inst.isCharPart; if (c.dynamic) this.dynamics.add(c);
    this.refresh(inst); this.stats.colliders = this.all.size; this.stats.dynamic = this.dynamics.size;
  }
  remove(inst) { const c = inst.phys; if (!c) return; this.unindex(c); this.all.delete(c); this.dynamics.delete(c); this.touchers.delete(c); inst.phys = null; this.stats.colliders = this.all.size; this.stats.dynamic = this.dynamics.size; }
  refresh(inst) {
    const c = inst.phys; if (!c) return; const cf = inst.get('CFrame'), s = inst.get('Size');
    c.hull = makeHull(cf, s.x / 2, s.y / 2, s.z / 2, this.shapeOf(inst) === 'wedge');
    c.canCollide = !!inst.get('CanCollide') && !inst.isCharPart; c.canTouch = !!inst.get('CanTouch'); c.canQuery = !!inst.get('CanQuery');
    const was = c.dynamic; c.dynamic = !inst.get('Anchored') && !inst.isCharPart;
    if (c.dynamic && !was) this.dynamics.add(c); else if (!c.dynamic && was) this.dynamics.delete(c);
    this.reindex(c); this.stats.dynamic = this.dynamics.size;
  }
  reindex(c) {
    this.unindex(c); const a = c.hull.aabb, cs = this.cell;
    if (a[3] - a[0] > 128 || a[4] - a[1] > 128 || a[5] - a[2] > 128) { c.big = true; this.bigList.add(c); return; }
    c.big = false;
    for (let x = Math.floor(a[0] / cs); x <= Math.floor(a[3] / cs); x++) for (let y = Math.floor(a[1] / cs); y <= Math.floor(a[4] / cs); y++) for (let z = Math.floor(a[2] / cs); z <= Math.floor(a[5] / cs); z++) {
      const k = x + ',' + y + ',' + z; let l = this.grid.get(k); if (!l) { l = []; this.grid.set(k, l); } l.push(c); c.cells.push(k);
    }
  }
  unindex(c) {
    if (c.big) { this.bigList.delete(c); c.big = false; }
    for (const k of c.cells) { const l = this.grid.get(k); if (l) { const i = l.indexOf(c); if (i >= 0) l.splice(i, 1); if (!l.length) this.grid.delete(k); } }
    c.cells.length = 0;
  }
  query(a0, a1, a2, a3, a4, a5, out = []) {
    const cs = this.cell, st = ++this.stamp;
    for (let x = Math.floor(a0 / cs); x <= Math.floor(a3 / cs); x++) for (let y = Math.floor(a1 / cs); y <= Math.floor(a4 / cs); y++) for (let z = Math.floor(a2 / cs); z <= Math.floor(a5 / cs); z++) {
      const l = this.grid.get(x + ',' + y + ',' + z); if (!l) continue;
      for (const c of l) if (c.stamp !== st) { c.stamp = st; const h = c.hull.aabb; if (h[0] <= a3 && h[3] >= a0 && h[1] <= a4 && h[4] >= a1 && h[2] <= a5 && h[5] >= a2) out.push(c); }
    }
    for (const c of this.bigList) { const h = c.hull.aabb; if (h[0] <= a3 && h[3] >= a0 && h[1] <= a4 && h[4] >= a1 && h[2] <= a5 && h[5] >= a2) out.push(c); }
    return out;
  }
  // ---- personagem
  addCharacter(ctrl) { this.chars.push(ctrl); }
  removeCharacter(ctrl) { const i = this.chars.indexOf(ctrl); if (i >= 0) this.chars.splice(i, 1); }
  charHull(ct, x, y, z) { return makeHull(new CFrame(x, y, z), ct.hw, ct.hh, ct.hw, false); }
  resolveChar(ct, allowStep) {
    // retorna true se houve contato de parede (usado p/ degrau)
    let wall = false;
    for (let it = 0; it < 5; it++) {
      const hull = this.charHull(ct, ct.x, ct.y, ct.z), a = hull.aabb;
      const cands = this.query(a[0], a[1], a[2], a[3], a[4], a[5]); let best = null, bestD = 0, bestC = null;
      for (const c of cands) { if (!c.canCollide) continue; const m = satMTV(hull, c.hull); if (m && m.d > bestD) { best = m; bestD = m.d; bestC = c; } }
      if (!best) break;
      const n = best.n, d = best.d + 1e-4;
      if (n[1] > FLOOR_NY) { ct.x += n[0] * d * 0.2; ct.y += n[1] * d; ct.z += n[2] * d * 0.2; if (n[1] > 0.99) { ct.x -= n[0] * d * 0.2; ct.z -= n[2] * d * 0.2; } ct.grounded = true; ct.floor = bestC.inst; if (ct.vy < 0) ct.vy = 0; }
      else if (n[1] < -FLOOR_NY) { ct.y += n[1] * d; if (ct.vy > 0) ct.vy = 0; }
      else { ct.x += n[0] * d; ct.z += n[2] * d; ct.y += n[1] * d; wall = true; const vn = ct.vx * n[0] + ct.vz * n[2]; if (vn < 0) { ct.vx -= vn * n[0]; ct.vz -= vn * n[2]; } }
    }
    return wall;
  }
  overlapsAny(ct, x, y, z) {
    const hull = this.charHull(ct, x, y, z), a = hull.aabb;
    for (const c of this.query(a[0], a[1], a[2], a[3], a[4], a[5])) if (c.canCollide && satMTV(hull, c.hull, false)) return true; return false;
  }
  stepCharacter(ct, dt) {
    ct.grounded = false; ct.floor = null;
    ct.vy -= this.gravity * dt; if (ct.vy < -300) ct.vy = -300;
    // horizontal
    const px = ct.x, pz = ct.z;
    ct.x += ct.vx * dt; ct.z += ct.vz * dt;
    const preY = ct.y;
    let wall = this.resolveChar(ct, true);
    if (wall && ct.wasGrounded && (ct.vx !== 0 || ct.vz !== 0)) { // degrau
      const tx = ct.x, tz = ct.z; const sx = px + ct.vx * dt, sz = pz + ct.vz * dt;
      for (const h of [0.6, 1.2, ct.stepH]) {
        if (!this.overlapsAny(ct, sx, preY + h, sz)) { ct.x = sx; ct.z = sz; ct.y = preY + h; ct.vy = Math.min(ct.vy, 0); break; }
      }
    }
    // vertical
    ct.y += ct.vy * dt; this.resolveChar(ct, false);
    // snap ao chão ao descer rampas/degraus
    if (!ct.grounded && ct.wasGrounded && ct.vy <= 0 && !ct.jumped) {
      const sy = ct.y; ct.y -= 0.5; const g0 = ct.grounded; this.resolveChar(ct, false);
      if (!ct.grounded) ct.y = sy; else ct.vy = 0;
    }
    ct.wasGrounded = ct.grounded; ct.jumped = false;
  }
  // ---- corpos dinâmicos
  stepDynamics(dt) {
    for (const c of this.dynamics) {
      const inst = c.inst; if (!inst.parent) continue;
      let v = inst.vel; if (c.sleep && !inst.wake) continue; inst.wake = false; c.sleep = false;
      let vx = v ? v.x : 0, vy = v ? v.y : 0, vz = v ? v.z : 0;
      vy -= this.gravity * dt; const cf = inst.get('CFrame'); let x = cf.x + vx * dt, y = cf.y + vy * dt, z = cf.z + vz * dt; let grounded = false;
      const s = inst.get('Size'); const wedge = this.shapeOf(inst) === 'wedge';
      for (let it = 0; it < 3; it++) {
        const hull = makeHull(new CFrame(x, y, z, cf.r), s.x / 2, s.y / 2, s.z / 2, wedge), a = hull.aabb; let best = null, bestD = 0;
        for (const o of this.query(a[0], a[1], a[2], a[3], a[4], a[5])) { if (o === c || !o.canCollide || o.dynamic) continue; const m = satMTV(hull, o.hull); if (m && m.d > bestD) { best = m; bestD = m.d; } }
        if (!best) break; const n = best.n, d = best.d + 1e-4; x += n[0] * d; y += n[1] * d; z += n[2] * d;
        const vn = vx * n[0] + vy * n[1] + vz * n[2]; if (vn < 0) { vx -= vn * n[0]; vy -= vn * n[1]; vz -= vn * n[2]; }
        if (n[1] > FLOOR_NY) grounded = true;
      }
      if (grounded) { vx *= 0.9; vz *= 0.9; }
      if (grounded && Math.abs(vx) + Math.abs(vy) + Math.abs(vz) < 0.3) { vx = vy = vz = 0; c.sleep = true; }
      inst.vel = new Vector3(vx, vy, vz); inst.grounded = grounded;
      inst.props.CFrame = new CFrame(x, y, z, cf.r); this.refresh(inst); WORLD.onProp && WORLD.onProp(inst, 'CFrame', true);
      if (y < this.fallenY) inst.destroy();
    }
  }
  // ---- consultas
  rayHit(c, o, d, maxT) {
    const inst = c.inst; const cf = inst.get('CFrame'), s = inst.get('Size'); const r = cf.r;
    const rel = [o[0] - cf.x, o[1] - cf.y, o[2] - cf.z];
    const lo = [r[0] * rel[0] + r[3] * rel[1] + r[6] * rel[2], r[1] * rel[0] + r[4] * rel[1] + r[7] * rel[2], r[2] * rel[0] + r[5] * rel[1] + r[8] * rel[2]];
    const ld = [r[0] * d[0] + r[3] * d[1] + r[6] * d[2], r[1] * d[0] + r[4] * d[1] + r[7] * d[2], r[2] * d[0] + r[5] * d[1] + r[8] * d[2]];
    const hx = s.x / 2, hy = s.y / 2, hz = s.z / 2;
    const planes = [{ n: [1, 0, 0], d: hx }, { n: [-1, 0, 0], d: hx }, { n: [0, 1, 0], d: hy }, { n: [0, -1, 0], d: hy }, { n: [0, 0, 1], d: hz }, { n: [0, 0, -1], d: hz }];
    if (inst.className === 'WedgePart') { planes.splice(2, 1); const ns = norm3([0, hz, -hy]); planes.push({ n: ns, d: 0 }); }
    const h = rayPlanes(lo, ld, planes, maxT); if (!h) return null;
    const n = h.n; return { t: h.t, n: [r[0] * n[0] + r[1] * n[1] + r[2] * n[2], r[3] * n[0] + r[4] * n[1] + r[5] * n[2], r[6] * n[0] + r[7] * n[1] + r[8] * n[2]] };
  }
  filterPass(inst, params) {
    if (!params) return true; const list = params.list; if (!list.length) return params.include ? false : true;
    let inList = false; for (const f of list) if (inst === f || inst.isDescendantOf(f)) { inList = true; break; }
    return params.include ? inList : !inList;
  }
  raycast(o, d, params, opts = {}) {
    const len = Math.hypot(d[0], d[1], d[2]); if (len < 1e-9) return null; const dn = [d[0] / len, d[1] / len, d[2] / len];
    const e = [o[0] + d[0], o[1] + d[1], o[2] + d[2]];
    const cands = this.query(Math.min(o[0], e[0]), Math.min(o[1], e[1]), Math.min(o[2], e[2]), Math.max(o[0], e[0]), Math.max(o[1], e[1]), Math.max(o[2], e[2]));
    let best = null;
    for (const c of cands) {
      const inst = c.inst; if (!c.canQuery && !opts.ignoreCanQuery) continue; if (opts.skip && opts.skip(inst)) continue; if (!this.filterPass(inst, params)) continue;
      const h = this.rayHit(c, o, dn, len); if (h && (!best || h.t < best.t)) best = { inst, t: h.t, n: h.n, mat: inst.get('Material') };
    }
    if (!best) return null; best.pos = [o[0] + dn[0] * best.t, o[1] + dn[1] * best.t, o[2] + dn[2] * best.t]; return best;
  }
  overlapHull(hull, params, out = []) {
    const a = hull.aabb; for (const c of this.query(a[0], a[1], a[2], a[3], a[4], a[5])) { if (!c.canQuery) continue; if (!this.filterPass(c.inst, params)) continue; if (satMTV(hull, c.hull, false)) out.push(c.inst); } return out;
  }
  touchingOf(inst) { const c = inst.phys; if (!c) return []; const out = []; const a = c.hull.aabb; for (const o of this.query(a[0] - 0.05, a[1] - 0.05, a[2] - 0.05, a[3] + 0.05, a[4] + 0.05, a[5] + 0.05)) if (o !== c && o.canTouch && satMTV(c.hull, o.hull, false)) out.push(o.inst); return out; }
  // ---- eventos Touched/TouchEnded (apenas para peças com listeners)
  updateTouches(ctrls) {
    for (const c of this.all) {
      const inst = c.inst; const hasT = inst.listens('Touched'), hasE = inst.listens('TouchEnded');
      if (!hasT && !hasE && !c.touching.size) continue; if (!c.canTouch) continue;
      const now = new Set(); const a = c.hull.aabb;
      for (const o of this.query(a[0] - 0.02, a[1] - 0.02, a[2] - 0.02, a[3] + 0.02, a[4] + 0.02, a[5] + 0.02)) { if (o === c || !o.canTouch) continue; if (satMTV(c.hull, o.hull, false)) now.add(o.inst); }
      for (const ct of ctrls) { if (!ct.parts || !ct.model || !ct.model.parent) continue; const ch = this.charHull(ct, ct.x, ct.y, ct.z); const hh = ch.aabb; if (hh[0] > a[3] + 0.1 || hh[3] < a[0] - 0.1 || hh[1] > a[4] + 0.1 || hh[4] < a[1] - 0.1 || hh[2] > a[5] + 0.1 || hh[5] < a[2] - 0.1) continue; const ex = this.charHull({ hw: ct.hw + 0.05, hh: ct.hh + 0.05 }, ct.x, ct.y, ct.z); if (satMTV(ex, c.hull, false)) now.add(ct.parts.root); }
      for (const o of now) if (!c.touching.has(o)) { c.touching.add(o); if (hasT) inst.fire('Touched', o); }
      for (const o of [...c.touching]) if (!now.has(o)) { c.touching.delete(o); if (hasE) inst.fire('TouchEnded', o); }
    }
  }
}
