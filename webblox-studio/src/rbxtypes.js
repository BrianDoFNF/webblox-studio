// ============================================================================
// ROBLOX API — tipos de dados (Vector3, CFrame, Color3, UDim2, Enum, ...)
// ============================================================================
const nstr = (n) => numToStr(n);
function badMember(k, ty) { return new LuaError(VM.current ? VM.current.pos() + String(k) + ' is not a valid member of ' + ty : String(k) + ' is not a valid member of ' + ty); }
function argError(n, fn, msg) { return new LuaError((VM.current ? VM.current.pos() : '') + 'invalid argument #' + n + ' to \'' + fn + '\' (' + msg + ')'); }
const num_ = (v, n, fn) => { if (typeof v !== 'number') throw argError(n, fn, 'number expected, got ' + typeOf(v)); return v; };
function lerp(a, b, t) { return a + (b - a) * t; }
function readOnly(k, ty) { return new LuaError((VM.current ? VM.current.pos() : '') + 'Unable to assign property ' + k + '. Property is read only'); }

// ---------------------------------------------------------------- Vector3
class Vector3 {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  $index(k) {
    switch (k) {
      case 'X': return this.x; case 'Y': return this.y; case 'Z': return this.z;
      case 'Magnitude': return Math.hypot(this.x, this.y, this.z);
      case 'Unit': { const m = Math.hypot(this.x, this.y, this.z); return m === 0 ? new Vector3(0, 0, 0) : new Vector3(this.x / m, this.y / m, this.z / m); }
    }
    const f = V3M[k]; if (f) return f; throw badMember(k, 'Vector3');
  }
  $newindex(k) { throw readOnly(k); }
  $tostring() { return nstr(this.x) + ', ' + nstr(this.y) + ', ' + nstr(this.z); }
  $eq(o) { return o instanceof Vector3 && o.x === this.x && o.y === this.y && o.z === this.z; }
  $arith(op, a, b) {
    const A = a instanceof Vector3, B = b instanceof Vector3;
    if (op === 'unm') return new Vector3(-a.x, -a.y, -a.z);
    if (A && B) switch (op) { case '+': return new Vector3(a.x + b.x, a.y + b.y, a.z + b.z); case '-': return new Vector3(a.x - b.x, a.y - b.y, a.z - b.z); case '*': return new Vector3(a.x * b.x, a.y * b.y, a.z * b.z); case '/': return new Vector3(a.x / b.x, a.y / b.y, a.z / b.z); case '//': return new Vector3(Math.floor(a.x / b.x), Math.floor(a.y / b.y), Math.floor(a.z / b.z)); }
    else if (A && typeof b === 'number') switch (op) { case '*': return new Vector3(a.x * b, a.y * b, a.z * b); case '/': return new Vector3(a.x / b, a.y / b, a.z / b); case '//': return new Vector3(Math.floor(a.x / b), Math.floor(a.y / b), Math.floor(a.z / b)); }
    else if (B && typeof a === 'number') switch (op) { case '*': return new Vector3(a * b.x, a * b.y, a * b.z); case '/': return new Vector3(a / b.x, a / b.y, a / b.z); }
    throw new LuaError((VM.current ? VM.current.pos() : '') + 'attempt to perform arithmetic (' + op + ') on ' + typeofRb(a) + ' and ' + typeofRb(b));
  }
  len() { return Math.hypot(this.x, this.y, this.z); }
}
Vector3.prototype.$type = 'Vector3';
const V3M = {
  Dot: (a, b) => a.x * b.x + a.y * b.y + a.z * b.z,
  Cross: (a, b) => new Vector3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x),
  Lerp: (a, b, t) => new Vector3(lerp(a.x, b.x, t), lerp(a.y, b.y, t), lerp(a.z, b.z, t)),
  Max: (a, ...o) => o.reduce((r, b) => new Vector3(Math.max(r.x, b.x), Math.max(r.y, b.y), Math.max(r.z, b.z)), a),
  Min: (a, ...o) => o.reduce((r, b) => new Vector3(Math.min(r.x, b.x), Math.min(r.y, b.y), Math.min(r.z, b.z)), a),
  Abs: (a) => new Vector3(Math.abs(a.x), Math.abs(a.y), Math.abs(a.z)), Floor: (a) => new Vector3(Math.floor(a.x), Math.floor(a.y), Math.floor(a.z)), Ceil: (a) => new Vector3(Math.ceil(a.x), Math.ceil(a.y), Math.ceil(a.z)),
  Angle: (a, b) => { const d = (a.x * b.x + a.y * b.y + a.z * b.z) / (a.len() * b.len()); return Math.acos(Math.max(-1, Math.min(1, d))); },
  FuzzyEq: (a, b, e = 1e-5) => Math.abs(a.x - b.x) <= e && Math.abs(a.y - b.y) <= e && Math.abs(a.z - b.z) <= e,
};

class Vector2 {
  constructor(x = 0, y = 0) { this.x = x; this.y = y; }
  $index(k) { switch (k) { case 'X': return this.x; case 'Y': return this.y; case 'Magnitude': return Math.hypot(this.x, this.y); case 'Unit': { const m = Math.hypot(this.x, this.y) || 1; return new Vector2(this.x / m, this.y / m); } } const f = V2M[k]; if (f) return f; throw badMember(k, 'Vector2'); }
  $newindex(k) { throw readOnly(k); }
  $tostring() { return nstr(this.x) + ', ' + nstr(this.y); }
  $eq(o) { return o instanceof Vector2 && o.x === this.x && o.y === this.y; }
  $arith(op, a, b) {
    if (op === 'unm') return new Vector2(-a.x, -a.y);
    const A = a instanceof Vector2, B = b instanceof Vector2;
    const f = { '+': (x, y) => x + y, '-': (x, y) => x - y, '*': (x, y) => x * y, '/': (x, y) => x / y }[op];
    if (f) { if (A && B) return new Vector2(f(a.x, b.x), f(a.y, b.y)); if (A && typeof b === 'number') return new Vector2(f(a.x, b), f(a.y, b)); if (B && typeof a === 'number') return new Vector2(f(a, b.x), f(a, b.y)); }
    throw new LuaError('attempt to perform arithmetic on Vector2');
  }
}
Vector2.prototype.$type = 'Vector2';
const V2M = { Dot: (a, b) => a.x * b.x + a.y * b.y, Lerp: (a, b, t) => new Vector2(lerp(a.x, b.x, t), lerp(a.y, b.y, t)) };

// ---------------------------------------------------------------- CFrame (rotação 3x3 linha-major + posição)
class CFrame {
  constructor(x = 0, y = 0, z = 0, r = null) { this.x = x; this.y = y; this.z = z; this.r = r || [1, 0, 0, 0, 1, 0, 0, 0, 1]; }
  static fromMatrix(p, r) { return new CFrame(p[0], p[1], p[2], r); }
  get look() { return new Vector3(-this.r[2], -this.r[5], -this.r[8]); }
  get right() { return new Vector3(this.r[0], this.r[3], this.r[6]); }
  get up() { return new Vector3(this.r[1], this.r[4], this.r[7]); }
  mul(o) {
    const a = this.r, b = o.r, r = new Array(9);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j];
    return new CFrame(a[0] * o.x + a[1] * o.y + a[2] * o.z + this.x, a[3] * o.x + a[4] * o.y + a[5] * o.z + this.y, a[6] * o.x + a[7] * o.y + a[8] * o.z + this.z, r);
  }
  pt(v) { const a = this.r; return new Vector3(a[0] * v.x + a[1] * v.y + a[2] * v.z + this.x, a[3] * v.x + a[4] * v.y + a[5] * v.z + this.y, a[6] * v.x + a[7] * v.y + a[8] * v.z + this.z); }
  vec(v) { const a = this.r; return new Vector3(a[0] * v.x + a[1] * v.y + a[2] * v.z, a[3] * v.x + a[4] * v.y + a[5] * v.z, a[6] * v.x + a[7] * v.y + a[8] * v.z); }
  inverse() {
    const a = this.r; const t = [a[0], a[3], a[6], a[1], a[4], a[7], a[2], a[5], a[8]];
    return new CFrame(-(t[0] * this.x + t[1] * this.y + t[2] * this.z), -(t[3] * this.x + t[4] * this.y + t[5] * this.z), -(t[6] * this.x + t[7] * this.y + t[8] * this.z), t);
  }
  toQuat() {
    const m = this.r, tr = m[0] + m[4] + m[8]; let x, y, z, w;
    if (tr > 0) { const s = Math.sqrt(tr + 1) * 2; w = s / 4; x = (m[7] - m[5]) / s; y = (m[2] - m[6]) / s; z = (m[3] - m[1]) / s; }
    else if (m[0] > m[4] && m[0] > m[8]) { const s = Math.sqrt(1 + m[0] - m[4] - m[8]) * 2; w = (m[7] - m[5]) / s; x = s / 4; y = (m[1] + m[3]) / s; z = (m[2] + m[6]) / s; }
    else if (m[4] > m[8]) { const s = Math.sqrt(1 + m[4] - m[0] - m[8]) * 2; w = (m[2] - m[6]) / s; x = (m[1] + m[3]) / s; y = s / 4; z = (m[5] + m[7]) / s; }
    else { const s = Math.sqrt(1 + m[8] - m[0] - m[4]) * 2; w = (m[3] - m[1]) / s; x = (m[2] + m[6]) / s; y = (m[5] + m[7]) / s; z = s / 4; }
    return [x, y, z, w];
  }
  static fromQuat(px, py, pz, x, y, z, w) {
    const n = Math.hypot(x, y, z, w) || 1; x /= n; y /= n; z /= n; w /= n;
    return new CFrame(px, py, pz, [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]);
  }
  lerp(o, t) {
    let q1 = this.toQuat(), q2 = o.toQuat(); let d = q1[0] * q2[0] + q1[1] * q2[1] + q1[2] * q2[2] + q1[3] * q2[3];
    if (d < 0) { q2 = q2.map(v => -v); d = -d; }
    let a, b; if (d > 0.9995) { a = 1 - t; b = t; } else { const th = Math.acos(d), s = Math.sin(th); a = Math.sin((1 - t) * th) / s; b = Math.sin(t * th) / s; }
    return CFrame.fromQuat(lerp(this.x, o.x, t), lerp(this.y, o.y, t), lerp(this.z, o.z, t), a * q1[0] + b * q2[0], a * q1[1] + b * q2[1], a * q1[2] + b * q2[2], a * q1[3] + b * q2[3]);
  }
  $index(k) {
    switch (k) {
      case 'Position': return new Vector3(this.x, this.y, this.z); case 'X': return this.x; case 'Y': return this.y; case 'Z': return this.z;
      case 'LookVector': return this.look; case 'RightVector': case 'XVector': return this.right; case 'UpVector': case 'YVector': return this.up;
      case 'ZVector': return new Vector3(this.r[2], this.r[5], this.r[8]);
      case 'Rotation': return new CFrame(0, 0, 0, this.r);
    }
    const f = CFM[k]; if (f) return f; throw badMember(k, 'CFrame');
  }
  $newindex(k) { throw readOnly(k); }
  $tostring() { return [this.x, this.y, this.z, ...this.r].map(nstr).join(', '); }
  $eq(o) { return o instanceof CFrame && o.x === this.x && o.y === this.y && o.z === this.z && o.r.every((v, i) => v === this.r[i]); }
  $arith(op, a, b) {
    if (op === '*') { if (a instanceof CFrame && b instanceof CFrame) return a.mul(b); if (a instanceof CFrame && b instanceof Vector3) return a.pt(b); }
    if (op === '+' && a instanceof CFrame && b instanceof Vector3) return new CFrame(a.x + b.x, a.y + b.y, a.z + b.z, a.r);
    if (op === '-' && a instanceof CFrame && b instanceof Vector3) return new CFrame(a.x - b.x, a.y - b.y, a.z - b.z, a.r);
    throw new LuaError((VM.current ? VM.current.pos() : '') + 'attempt to perform arithmetic (' + op + ') on ' + typeofRb(a) + ' and ' + typeofRb(b));
  }
}
CFrame.prototype.$type = 'CFrame';
const rotX = (a) => { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, c, -s, 0, s, c]; };
const rotY = (a) => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, s, 0, 1, 0, -s, 0, c]; };
const rotZ = (a) => { const c = Math.cos(a), s = Math.sin(a); return [c, -s, 0, s, c, 0, 0, 0, 1]; };
const mm = (a, b) => new CFrame(0, 0, 0, a).mul(new CFrame(0, 0, 0, b)).r;
function cfLookAt(eye, at, up) {
  let zx = eye.x - at.x, zy = eye.y - at.y, zz = eye.z - at.z; let zl = Math.hypot(zx, zy, zz);
  if (zl < 1e-9) return new CFrame(eye.x, eye.y, eye.z); zx /= zl; zy /= zl; zz /= zl;
  let ux = up.x, uy = up.y, uz = up.z;
  let xx = uy * zz - uz * zy, xy = uz * zx - ux * zz, xz = ux * zy - uy * zx; let xl = Math.hypot(xx, xy, xz);
  if (xl < 1e-6) { ux = 0; uy = 0; uz = 1; xx = uy * zz - uz * zy; xy = uz * zx - ux * zz; xz = ux * zy - uy * zx; xl = Math.hypot(xx, xy, xz) || 1; }
  xx /= xl; xy /= xl; xz /= xl;
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
  return new CFrame(eye.x, eye.y, eye.z, [xx, yx, zx, xy, yy, zy, xz, yz, zz]);
}
const CFM = {
  Inverse: (c) => c.inverse(), ToWorldSpace: (c, o) => c.mul(o), ToObjectSpace: (c, o) => c.inverse().mul(o),
  PointToWorldSpace: (c, v) => c.pt(v), PointToObjectSpace: (c, v) => c.inverse().pt(v),
  VectorToWorldSpace: (c, v) => c.vec(v), VectorToObjectSpace: (c, v) => c.inverse().vec(v),
  Lerp: (c, o, t) => c.lerp(o, t), Orthonormalize: (c) => c, FuzzyEq: (a, b, e = 1e-5) => a.r.every((v, i) => Math.abs(v - b.r[i]) <= e) && Math.abs(a.x - b.x) <= e && Math.abs(a.y - b.y) <= e && Math.abs(a.z - b.z) <= e,
  GetComponents: (c) => [c.x, c.y, c.z, ...c.r], components: (c) => [c.x, c.y, c.z, ...c.r],
  ToEulerAnglesXYZ: (c) => { const r = c.r; return [Math.atan2(-r[5], r[8]), Math.asin(Math.max(-1, Math.min(1, r[2]))), Math.atan2(-r[1], r[0])]; },
  ToOrientation: (c) => { const r = c.r; return [Math.asin(Math.max(-1, Math.min(1, -r[5]))), Math.atan2(r[2], r[8]), Math.atan2(r[3], r[4])]; },
  ToEulerAnglesYXZ: (c) => CFM.ToOrientation(c),
  ToAxisAngle: (c) => { const q = c.toQuat(); const w = Math.max(-1, Math.min(1, q[3])); const ang = 2 * Math.acos(w); const s = Math.sqrt(1 - w * w); return s < 1e-6 ? [new Vector3(1, 0, 0), 0] : [new Vector3(q[0] / s, q[1] / s, q[2] / s), ang]; },
};
function cfNew(...a) {
  if (a.length === 0) return new CFrame();
  if (a.length === 1 && a[0] instanceof Vector3) return new CFrame(a[0].x, a[0].y, a[0].z);
  if (a.length === 2 && a[0] instanceof Vector3 && a[1] instanceof Vector3) return cfLookAt(a[0], a[1], new Vector3(0, 1, 0));
  if (a.length === 3) return new CFrame(a[0], a[1], a[2]);
  if (a.length === 7) return CFrame.fromQuat(...a);
  if (a.length === 12) return new CFrame(a[0], a[1], a[2], a.slice(3));
  throw new LuaError('CFrame.new: argumentos inválidos');
}
const eulerXYZ = (x, y, z) => new CFrame(0, 0, 0, mm(mm(rotX(x), rotY(y)), rotZ(z)));
const eulerYXZ = (x, y, z) => new CFrame(0, 0, 0, mm(mm(rotY(y), rotX(x)), rotZ(z)));

// ---------------------------------------------------------------- Color3
class Color3 {
  constructor(r = 0, g = 0, b = 0) { this.r = r; this.g = g; this.b = b; }
  $index(k) { switch (k) { case 'R': return this.r; case 'G': return this.g; case 'B': return this.b; } const f = C3M[k]; if (f) return f; throw badMember(k, 'Color3'); }
  $newindex(k) { throw readOnly(k); }
  $tostring() { return nstr(this.r) + ', ' + nstr(this.g) + ', ' + nstr(this.b); }
  $eq(o) { return o instanceof Color3 && o.r === this.r && o.g === this.g && o.b === this.b; }
}
Color3.prototype.$type = 'Color3';
function hsv2rgb(h, s, v) { const i = Math.floor(h * 6) % 6, f = h * 6 - Math.floor(h * 6), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s); return [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i < 0 ? 0 : i]; }
const C3M = {
  Lerp: (a, b, t) => new Color3(lerp(a.r, b.r, t), lerp(a.g, b.g, t), lerp(a.b, b.b, t)),
  ToHSV: (c) => { const mx = Math.max(c.r, c.g, c.b), mn = Math.min(c.r, c.g, c.b), d = mx - mn; let h = 0; if (d) { if (mx === c.r) h = ((c.g - c.b) / d + 6) % 6; else if (mx === c.g) h = (c.b - c.r) / d + 2; else h = (c.r - c.g) / d + 4; h /= 6; } return [h, mx ? d / mx : 0, mx]; },
  ToHex: (c) => [c.r, c.g, c.b].map(v => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join(''),
};

// ---------------------------------------------------------------- UDim / UDim2
class UDim {
  constructor(s = 0, o = 0) { this.s = s; this.o = o; }
  $index(k) { switch (k) { case 'Scale': return this.s; case 'Offset': return this.o; } throw badMember(k, 'UDim'); }
  $newindex(k) { throw readOnly(k); }
  $tostring() { return '{' + nstr(this.s) + ', ' + nstr(this.o) + '}'; }
  $eq(o) { return o instanceof UDim && o.s === this.s && o.o === this.o; }
  $arith(op, a, b) { if (op === '+') return new UDim(a.s + b.s, a.o + b.o); if (op === '-') return new UDim(a.s - b.s, a.o - b.o); throw new LuaError('attempt to perform arithmetic on UDim'); }
}
UDim.prototype.$type = 'UDim';
class UDim2 {
  constructor(xs = 0, xo = 0, ys = 0, yo = 0) { this.xs = xs; this.xo = xo; this.ys = ys; this.yo = yo; }
  $index(k) {
    switch (k) { case 'X': return new UDim(this.xs, this.xo); case 'Y': return new UDim(this.ys, this.yo); case 'Width': return new UDim(this.xs, this.xo); case 'Height': return new UDim(this.ys, this.yo); }
    const f = U2M[k]; if (f) return f; throw badMember(k, 'UDim2');
  }
  $newindex(k) { throw readOnly(k); }
  $tostring() { return '{' + nstr(this.xs) + ', ' + nstr(this.xo) + '}, {' + nstr(this.ys) + ', ' + nstr(this.yo) + '}'; }
  $eq(o) { return o instanceof UDim2 && o.xs === this.xs && o.xo === this.xo && o.ys === this.ys && o.yo === this.yo; }
  $arith(op, a, b) {
    if (op === '+') return new UDim2(a.xs + b.xs, a.xo + b.xo, a.ys + b.ys, a.yo + b.yo);
    if (op === '-') return new UDim2(a.xs - b.xs, a.xo - b.xo, a.ys - b.ys, a.yo - b.yo);
    throw new LuaError('attempt to perform arithmetic on UDim2');
  }
}
UDim2.prototype.$type = 'UDim2';
const U2M = { Lerp: (a, b, t) => new UDim2(lerp(a.xs, b.xs, t), lerp(a.xo, b.xo, t), lerp(a.ys, b.ys, t), lerp(a.yo, b.yo, t)) };

// ---------------------------------------------------------------- Enums
class EnumItem {
  constructor(type, name, value) { this.type = type; this.name = name; this.value = value; }
  $index(k) { switch (k) { case 'Name': return this.name; case 'Value': return this.value; case 'EnumType': return this.type; } throw badMember(k, 'EnumItem'); }
  $newindex(k) { throw readOnly(k); }
  $tostring() { return 'Enum.' + this.type.name + '.' + this.name; }
}
EnumItem.prototype.$type = 'EnumItem';
class EnumType {
  constructor(name, items) { this.name = name; this.byName = new Map(); this.byValue = new Map(); for (const [n, v] of Object.entries(items)) { const it = new EnumItem(this, n, v); this.byName.set(n, it); if (!this.byValue.has(v)) this.byValue.set(v, it); } }
  $index(k) { const it = this.byName.get(k); if (it) return it; if (k === 'GetEnumItems') return (self) => Array.from(self.byName.values()); throw new LuaError((VM.current ? VM.current.pos() : '') + k + ' is not a valid EnumItem of Enum.' + this.name); }
  $tostring() { return 'Enum.' + this.name; }
}
EnumType.prototype.$type = 'Enum';
const ENUM_DEFS = {
  Material: { Plastic: 256, SmoothPlastic: 272, Neon: 288, Wood: 512, WoodPlanks: 528, Marble: 784, Basalt: 788, Slate: 800, CrackedLava: 804, Concrete: 816, Limestone: 820, Granite: 832, Pavement: 836, Brick: 848, Pebble: 864, Cobblestone: 880, Rock: 896, Sandstone: 912, CorrodedMetal: 1040, DiamondPlate: 1056, Foil: 1072, Metal: 1088, Grass: 1280, LeafyGrass: 1284, Sand: 1296, Fabric: 1312, Snow: 1328, Mud: 1344, Ground: 1360, Asphalt: 1376, Salt: 1392, Ice: 1536, Glacier: 1552, Glass: 1568, ForceField: 1584, Air: 1792, Water: 2048 },
  PartType: { Ball: 0, Block: 1, Cylinder: 2, Wedge: 3, CornerWedge: 4 },
  SurfaceType: { Smooth: 0, Glue: 1, Weld: 2, Studs: 3, Inlet: 4, Universal: 5, Hinge: 6, Motor: 7, SteppingMotor: 8, SmoothNoOutlines: 10 },
  NormalId: { Right: 0, Top: 1, Back: 2, Left: 3, Bottom: 4, Front: 5 },
  EasingStyle: { Linear: 0, Sine: 1, Back: 2, Quad: 3, Quart: 4, Quint: 5, Bounce: 6, Elastic: 7, Exponential: 8, Circular: 9, Cubic: 10 },
  EasingDirection: { In: 0, Out: 1, InOut: 2 },
  PlaybackState: { Begin: 0, Delayed: 1, Playing: 2, Paused: 3, Completed: 4, Cancelled: 5 },
  CameraType: { Fixed: 0, Watch: 2, Track: 3, Follow: 4, Custom: 5, Scriptable: 6, Orbital: 7 },
  RaycastFilterType: { Exclude: 0, Include: 1, Blacklist: 0, Whitelist: 1 },
  HumanoidStateType: { FallingDown: 0, Ragdoll: 1, GettingUp: 2, Jumping: 3, Swimming: 4, Freefall: 5, Flying: 6, Landed: 7, Running: 8, RunningNoPhysics: 10, StrafingNoPhysics: 11, Climbing: 12, Seated: 13, PlatformStanding: 14, Dead: 15, Physics: 16, None: 18 },
  HumanoidRigType: { R6: 0, R15: 1 },
  UserInputType: { MouseButton1: 0, MouseButton2: 1, MouseButton3: 2, MouseWheel: 3, MouseMovement: 4, Touch: 7, Keyboard: 8, Focus: 9, Gamepad1: 14, TextInput: 11, None: 12 },
  UserInputState: { Begin: 0, Change: 1, End: 2, Cancel: 3, None: 4 },
  KeyCode: (() => { const o = { Unknown: 0, Backspace: 8, Tab: 9, Return: 13, Escape: 27, Space: 32, Delete: 127, Up: 273, Down: 274, Right: 275, Left: 276, LeftShift: 304, RightShift: 303, LeftControl: 306, RightControl: 305, LeftAlt: 308, RightAlt: 307 }; for (let i = 0; i < 26; i++) o[String.fromCharCode(65 + i)] = 97 + i; const nm = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine']; nm.forEach((n, i) => { o[n] = 48 + i; }); for (let i = 1; i <= 12; i++) o['F' + i] = 281 + i - 1; return o; })(),
  TextXAlignment: { Left: 0, Right: 1, Center: 2 }, TextYAlignment: { Top: 0, Center: 1, Bottom: 2 },
  Font: { Legacy: 0, Arial: 1, ArialBold: 2, SourceSans: 3, SourceSansBold: 4, SourceSansLight: 5, SourceSansItalic: 6, Gotham: 8, GothamBold: 10, GothamMedium: 9, GothamBlack: 11, Code: 13, Fantasy: 16, Cartoon: 15 },
  SortOrder: { Name: 0, Custom: 1, LayoutOrder: 2 }, FillDirection: { Horizontal: 0, Vertical: 1 },
  HorizontalAlignment: { Center: 0, Left: 1, Right: 2 }, VerticalAlignment: { Center: 0, Top: 1, Bottom: 2 },
  ScaleType: { Stretch: 0, Slice: 1, Tile: 2, Fit: 3, Crop: 4 }, SizeConstraint: { RelativeXY: 0, RelativeXX: 1, RelativeYY: 2 },
  AutomaticSize: { None: 0, X: 1, Y: 2, XY: 3 }, BorderMode: { Outline: 0, Middle: 1, Inset: 2 },
  RunContext: { Legacy: 0, Server: 1, Client: 2, Plugin: 3 },
  MouseBehavior: { Default: 0, LockCenter: 1, LockCurrentPosition: 2 },
  RollOffMode: { Inverse: 0, Linear: 1, LinearSquare: 2, InverseTapered: 3 },
  ContextActionResult: { Pass: 1, Sink: 0 }, ContextActionPriority: { Low: 1000, Medium: 2000, Default: 2000, High: 3000 },
  DevComputerMovementMode: { UserChoice: 0, KeyboardMouse: 1, ClickToMove: 2, Scriptable: 3 },
  Technology: { Legacy: 0, Voxel: 1, Compatibility: 2, ShadowMap: 3, Future: 4 },
  ModelLevelOfDetail: { Automatic: 0, StreamingMesh: 1, Disabled: 2 },
  StreamingIntegrity: { Disabled: 0, MinimumRadiusPause: 1, PauseOutsideLoadedArea: 2 },
};
const ENUMS = {}; for (const [n, items] of Object.entries(ENUM_DEFS)) ENUMS[n] = new EnumType(n, items);
const EnumRoot = { $type: 'Enums', $index(k) { const e = ENUMS[k]; if (e) return e; throw new LuaError((VM.current ? VM.current.pos() : '') + k + ' is not a valid Enum (não implementado no WebBlox)'); }, $tostring() { return 'Enum'; } };
function enumVal(typeName, v) { // EnumItem | número | nome → número
  const t = ENUMS[typeName]; if (!t) return typeof v === 'number' ? v : 0;
  if (v instanceof EnumItem) return v.type === t ? v.value : undefined;
  if (typeof v === 'number') return v; if (typeof v === 'string' && t.byName.has(v)) return t.byName.get(v).value; return undefined;
}
function enumItem(typeName, value) { const t = ENUMS[typeName]; return t ? (t.byValue.get(value) || t.byName.values().next().value) : value; }
function enumName(typeName, value) { const it = ENUMS[typeName] && ENUMS[typeName].byValue.get(value); return it ? it.name : undefined; }

// ---------------------------------------------------------------- TweenInfo, Ray, Random, BrickColor, NumberRange
class TweenInfo {
  constructor(time = 1, style = ENUMS.EasingStyle.byName.get('Quad'), dir = ENUMS.EasingDirection.byName.get('Out'), rep = 0, rev = false, delay = 0) { this.time = time; this.style = style; this.dir = dir; this.rep = rep; this.rev = rev; this.delay = delay; }
  $index(k) { switch (k) { case 'Time': return this.time; case 'EasingStyle': return this.style; case 'EasingDirection': return this.dir; case 'RepeatCount': return this.rep; case 'Reverses': return this.rev; case 'DelayTime': return this.delay; } throw badMember(k, 'TweenInfo'); }
}
TweenInfo.prototype.$type = 'TweenInfo';
class Ray {
  constructor(o, d) { this.o = o; this.d = d; }
  $index(k) { switch (k) { case 'Origin': return this.o; case 'Direction': return this.d; case 'Unit': return new Ray(this.o, this.d.$index('Unit')); } throw badMember(k, 'Ray'); }
}
Ray.prototype.$type = 'Ray';
class RandomObj {
  constructor(seed) { this.f = makeRng(seed === undefined ? (Date.now() & 0xffffffff) : Math.floor(seed)); }
  $index(k) {
    switch (k) {
      case 'NextNumber': return (self, a, b) => a === undefined ? self.f() : a + self.f() * (b - a);
      case 'NextInteger': return (self, a, b) => Math.floor(self.f() * (b - a + 1)) + a;
      case 'NextUnitVector': return (self) => { const z = self.f() * 2 - 1, t = self.f() * Math.PI * 2, r = Math.sqrt(1 - z * z); return new Vector3(r * Math.cos(t), z, r * Math.sin(t)); };
      case 'Clone': return (self) => new RandomObj(self.f() * 1e9);
    }
    throw badMember(k, 'Random');
  }
}
RandomObj.prototype.$type = 'Random';
class NumberRange { constructor(a, b) { this.min = a; this.max = b === undefined ? a : b; } $index(k) { if (k === 'Min') return this.min; if (k === 'Max') return this.max; throw badMember(k, 'NumberRange'); } $tostring() { return nstr(this.min) + ' ' + nstr(this.max); } }
NumberRange.prototype.$type = 'NumberRange';
const BRICK = [[1, 'White', 242, 243, 243], [5, 'Brick yellow', 215, 197, 154], [9, 'Light reddish violet', 232, 186, 200], [18, 'Nougat', 204, 142, 105], [21, 'Bright red', 196, 40, 28], [23, 'Bright blue', 13, 105, 172], [24, 'Bright yellow', 245, 205, 48], [26, 'Black', 27, 42, 53], [28, 'Dark green', 40, 127, 71], [37, 'Bright green', 75, 151, 75], [38, 'Dark orange', 160, 95, 53], [102, 'Medium blue', 110, 153, 202], [104, 'Bright violet', 107, 50, 124], [106, 'Bright orange', 218, 133, 65], [119, 'Br. yellowish green', 164, 189, 71], [125, 'Light orange', 234, 184, 146], [192, 'Reddish brown', 105, 64, 40], [194, 'Medium stone grey', 163, 162, 165], [199, 'Dark stone grey', 99, 95, 98], [208, 'Light stone grey', 229, 228, 223], [217, 'Brown', 124, 92, 70], [226, 'Cool yellow', 253, 234, 141], [1001, 'Institutional white', 248, 248, 248], [1002, 'Mid gray', 205, 205, 205], [1003, 'Really black', 17, 17, 17], [1004, 'Really red', 255, 0, 0], [1005, 'Deep orange', 255, 175, 0], [1009, 'New Yeller', 255, 255, 0], [1010, 'Really blue', 0, 0, 255], [1011, 'Navy blue', 0, 32, 96], [1013, 'Cyan', 4, 175, 236], [1015, 'Magenta', 170, 0, 170], [1016, 'Pink', 255, 102, 204], [1018, 'Teal', 18, 238, 212], [1019, 'Toothpaste', 0, 255, 255], [1020, 'Lime green', 0, 255, 0], [1021, 'Camo', 58, 125, 21], [1023, 'Lavender', 140, 91, 159], [1032, 'Hot pink', 255, 0, 191]];
const BRICK_BYNUM = new Map(BRICK.map(b => [b[0], b])), BRICK_BYNAME = new Map(BRICK.map(b => [b[1].toLowerCase(), b]));
class BrickColor {
  constructor(row) { this.n = row[0]; this.name = row[1]; this.color = new Color3(row[2] / 255, row[3] / 255, row[4] / 255); }
  $index(k) { switch (k) { case 'Name': return this.name; case 'Number': return this.n; case 'Color': return this.color; case 'r': return this.color.r; case 'g': return this.color.g; case 'b': return this.color.b; } throw badMember(k, 'BrickColor'); }
  $tostring() { return this.name; }
  $eq(o) { return o instanceof BrickColor && o.n === this.n; }
}
BrickColor.prototype.$type = 'BrickColor';
function brickFromNumber(n) { const r = BRICK_BYNUM.get(n); return r ? new BrickColor(r) : new BrickColor(BRICK_BYNUM.get(194)); }
function brickFromColor(c) { let best = BRICK[0], bd = 1e9; for (const b of BRICK) { const d = (b[2] / 255 - c.r) ** 2 + (b[3] / 255 - c.g) ** 2 + (b[4] / 255 - c.b) ** 2; if (d < bd) { bd = d; best = b; } } return new BrickColor(best); }

// ---------------------------------------------------------------- Signals / Connections
class Conn {
  constructor(sig, fn, vm, once) { this.sig = sig; this.fn = fn; this.vm = vm; this.once = once; this.connected = true; this.th = null; }
  $index(k) { if (k === 'Connected') return this.connected; if (k === 'Disconnect' || k === 'disconnect') return (self) => { self.disconnect(); }; throw badMember(k, 'RBXScriptConnection'); }
  disconnect() { this.connected = false; const i = this.sig.conns.indexOf(this); if (i >= 0) this.sig.conns.splice(i, 1); }
}
Conn.prototype.$type = 'RBXScriptConnection';
class LuaSignal {
  constructor(name) { this.name = name || 'signal'; this.conns = []; }
  get hasListeners() { return this.conns.length > 0; }
  connectJS(fn) { const c = new Conn(this, fn, null, false); this.conns.push(c); return c; }
  fire(...args) {
    if (!this.conns.length) return;
    for (const c of this.conns.slice()) {
      if (!c.connected) continue;
      if (c.once) c.disconnect();
      if (c.th) { c.disconnect(); c.vm.wakeThread(c.th, args); }
      else if (c.vm) c.vm.spawn(c.fn, args);
      else { try { c.fn(...args); } catch (e) { if (typeof console !== 'undefined') console.error('[signal js]', e); } }
    }
  }
  $index(k) {
    switch (k) {
      case 'Connect': case 'ConnectParallel': return (self, fn) => { if (typeof fn !== 'function' && !(fn instanceof LuaFunction)) throw argError(1, 'Connect', 'function expected'); const c = new Conn(self, fn, VM.current, false); self.conns.push(c); return c; };
      case 'Once': return (self, fn) => { const c = new Conn(self, fn, VM.current, true); self.conns.push(c); return c; };
      case 'Wait': return function* (self) { const vm = VM.current; return yield { block: (th) => { const c = new Conn(self, null, vm, true); c.th = th; self.conns.push(c); } }; };
    }
    throw badMember(k, 'RBXScriptSignal');
  }
  $tostring() { return 'Signal ' + this.name; }
}
LuaSignal.prototype.$type = 'RBXScriptSignal';

// ---------------------------------------------------------------- construtores expostos ao Lua
function installTypes(vm) {
  const G = vm.globals; const T = () => vm.newTable();
  const lib = (name, fns) => { const t = T(); for (const [k, v] of Object.entries(fns)) t.set(k, v); G.set(name, t); return t; };
  lib('Vector3', {
    new: (x = 0, y = 0, z = 0) => new Vector3(num_(x, 1, 'Vector3.new'), num_(y, 2, 'Vector3.new'), num_(z, 3, 'Vector3.new')),
    zero: new Vector3(0, 0, 0), one: new Vector3(1, 1, 1), xAxis: new Vector3(1, 0, 0), yAxis: new Vector3(0, 1, 0), zAxis: new Vector3(0, 0, 1),
    FromNormalId: (n) => [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1), new Vector3(-1, 0, 0), new Vector3(0, -1, 0), new Vector3(0, 0, -1)][n.value || 0],
  });
  lib('Vector2', { new: (x = 0, y = 0) => new Vector2(x, y), zero: new Vector2(0, 0), one: new Vector2(1, 1) });
  lib('CFrame', {
    new: cfNew, identity: new CFrame(), lookAt: (a, b, up) => cfLookAt(a, b, up || new Vector3(0, 1, 0)),
    Angles: eulerXYZ, fromEulerAnglesXYZ: eulerXYZ, fromEulerAnglesYXZ: eulerYXZ, fromOrientation: eulerYXZ,
    fromAxisAngle: (ax, ang) => { const l = ax.len() || 1, s = Math.sin(ang / 2); return CFrame.fromQuat(0, 0, 0, ax.x / l * s, ax.y / l * s, ax.z / l * s, Math.cos(ang / 2)); },
    fromMatrix: (p, rx, ry, rz) => new CFrame(p.x, p.y, p.z, [rx.x, ry.x, rz ? rz.x : (rx.y * ry.z - rx.z * ry.y), rx.y, ry.y, rz ? rz.y : (rx.z * ry.x - rx.x * ry.z), rx.z, ry.z, rz ? rz.z : (rx.x * ry.y - rx.y * ry.x)]),
  });
  lib('Color3', {
    new: (r = 0, g = 0, b = 0) => new Color3(r, g, b), fromRGB: (r = 0, g = 0, b = 0) => new Color3(r / 255, g / 255, b / 255),
    fromHSV: (h, s, v) => new Color3(...hsv2rgb(h, s, v)),
    fromHex: (h) => { h = String(h).replace('#', ''); if (h.length === 3) h = h.replace(/./g, '$&$&'); const n = parseInt(h, 16); return new Color3(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255); },
  });
  lib('UDim', { new: (s = 0, o = 0) => new UDim(s, o) });
  lib('UDim2', {
    new: (a = 0, b = 0, c = 0, d = 0) => a instanceof UDim ? new UDim2(a.s, a.o, b.s, b.o) : new UDim2(a, b, c, d),
    fromScale: (x = 0, y = 0) => new UDim2(x, 0, y, 0), fromOffset: (x = 0, y = 0) => new UDim2(0, x, 0, y),
  });
  G.set('Enum', EnumRoot);
  lib('TweenInfo', { new: (...a) => new TweenInfo(...a) });
  lib('Ray', { new: (o, d) => new Ray(o, d) });
  lib('Random', { new: (s) => new RandomObj(s) });
  lib('NumberRange', { new: (a, b) => new NumberRange(a, b) });
  const bc = lib('BrickColor', {
    new: (a, g, b) => typeof a === 'number' && g === undefined ? brickFromNumber(a) : typeof a === 'string' ? (BRICK_BYNAME.has(a.toLowerCase()) ? new BrickColor(BRICK_BYNAME.get(a.toLowerCase())) : new BrickColor(BRICK_BYNUM.get(194))) : a instanceof Color3 ? brickFromColor(a) : brickFromColor(new Color3(a, g, b)),
    Random: () => new BrickColor(BRICK[Math.floor(Math.random() * BRICK.length)]),
    palette: (i) => new BrickColor(BRICK[i % BRICK.length]),
  });
  for (const nm of ['White', 'Black', 'Red', 'Blue', 'Green', 'Yellow', 'Gray']) { const m = { White: 1, Black: 26, Red: 21, Blue: 23, Green: 37, Yellow: 24, Gray: 194 }[nm]; bc.set(nm, () => brickFromNumber(m)); }
}
