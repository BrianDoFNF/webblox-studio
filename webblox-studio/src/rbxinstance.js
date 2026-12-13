// ============================================================================
// ROBLOX API — registro de classes + RInstance (hierarquia, propriedades,
// eventos, métodos). Classes com status:  full | partial | stored
//   full    = comportamento implementado (ou é só contêiner)
//   partial = parte do comportamento implementada (ver notas)
//   stored  = propriedades e hierarquia preservadas; sem efeito simulado
// ============================================================================
const CLASSES = new Map();
const WORLD = { onProp: null, onParent: null, onDestroy: null, game: null, warnOnce: new Set(), log: null };
function defClass(name, parent, status, def = {}) {
  const c = {
    name, parent: parent ? CLASSES.get(parent) : null, status, props: def.props || {}, methods: def.methods || {}, getters: def.get || {}, setters: def.set || {},
    events: new Set(def.events || []), loose: !!def.loose || status === 'stored', noCreate: !!def.noCreate, valueBase: !!def.valueBase, note: def.note || '', cache: new Map(),
  };
  if (parent && !c.parent) throw new Error('defClass: pai ausente ' + parent);
  CLASSES.set(name, c); return c;
}
function resolveMember(cls, k) {
  let m = cls.cache.get(k); if (m !== undefined) return m;
  m = null;
  for (let c = cls; c && !m; c = c.parent) {
    if (c.getters[k] || c.setters[k]) m = { kind: 'get', get: c.getters[k], set: c.setters[k] };
    else if (c.props[k]) m = { kind: 'prop', def: c.props[k], cls: c };
    else if (c.methods[k]) m = { kind: 'method', fn: c.methods[k] };
    else if (c.events.has(k)) m = { kind: 'event' };
  }
  cls.cache.set(k, m); return m;
}
function classIsA(cls, name) { for (let c = cls; c; c = c.parent) if (c.name === name) return true; return false; }
function inheritsLoose(cls) { for (let c = cls; c; c = c.parent) if (c.loose) return true; return false; }

let NEXT_ID = 1;
function fullNameOf(inst) { const p = []; for (let a = inst; a && a.className !== 'DataModel'; a = a.parent) p.push(a.props.Name !== undefined ? a.props.Name : a.className); return p.reverse().join('.'); }

function coerceProp(type, v, k) {
  const bad = (exp) => new LuaError((VM.current ? VM.current.pos() : '') + 'Unable to assign property ' + k + '. ' + exp + ' expected, got ' + typeofRb(v));
  switch (type) {
    case 'any': return v;
    case 'string': case 'Content': if (typeof v === 'string') return v; throw bad('string');
    case 'number': if (typeof v === 'number') return v; throw bad('number');
    case 'bool': if (typeof v === 'boolean') return v; throw bad('bool');
    case 'Vector3': if (v instanceof Vector3) return v; throw bad('Vector3');
    case 'Vector2': if (v instanceof Vector2) return v; throw bad('Vector2');
    case 'CFrame': if (v instanceof CFrame) return v; throw bad('CFrame');
    case 'Color3': if (v instanceof Color3) return v; throw bad('Color3');
    case 'UDim2': if (v instanceof UDim2) return v; throw bad('UDim2');
    case 'UDim': if (v instanceof UDim) return v; throw bad('UDim');
    case 'Ref': if (v === undefined || v === null || v instanceof RInstance) return v === null ? undefined : v; throw bad('Instance');
    case 'BrickColor': if (v instanceof BrickColor) return v; throw bad('BrickColor');
  }
  if (type.startsWith('enum:')) { const n = enumVal(type.slice(5), v); if (n !== undefined) return n; throw bad('Enum.' + type.slice(5)); }
  return v;
}
function defaultOf(def) { const d = def[1]; return typeof d === 'function' ? d() : d; }

class RInstance {
  constructor(className) {
    this.className = className; this.cls = CLASSES.get(className) || null; this.id = NEXT_ID++;
    this.props = Object.create(null); this.children = []; this.parent = null; this.sigs = null; this.attrs = null; this.tags = null;
    this.destroyed = false; this.rawExtra = null; this.data = null;
    this.props.Name = className;
  }
  get $type() { return 'Instance'; }
  $tostring() { return this.props.Name; }
  // ---- sinais
  signal(name) { if (!this.sigs) this.sigs = new Map(); let s = this.sigs.get(name); if (!s) { s = new LuaSignal(this.props.Name + '.' + name); this.sigs.set(name, s); } return s; }
  fire(name, ...a) { if (this.sigs) { const s = this.sigs.get(name); if (s && s.conns.length) s.fire(...a); } }
  listens(name) { if (!this.sigs) return false; const s = this.sigs.get(name); return !!(s && s.conns.length); }
  // ---- propriedades
  isA(n) { return this.cls ? classIsA(this.cls, n) : n === 'Instance' || n === this.className; }
  get(k) { const v = this.props[k]; if (v !== undefined) return v; if (!this.cls) return undefined; const m = resolveMember(this.cls, k); return m && m.kind === 'prop' ? defaultOf(m.def) : undefined; }
  getEnumName(k) { const m = this.cls && resolveMember(this.cls, k); const v = this.get(k); return m && m.kind === 'prop' && m.def[0].startsWith('enum:') ? enumName(m.def[0].slice(5), v) : undefined; }
  setRaw(k, v) { this.props[k] = v; WORLD.onProp && WORLD.onProp(this, k); }
  changed(k) {
    WORLD.onProp && WORLD.onProp(this, k);
    if (this.sigs) { if (this.cls && this.cls.valueBase && k === 'Value') this.fire('Changed', this.get('Value')); else this.fire('Changed', k); this.fire('prop:' + k); }
  }
  $index(k) {
    const cls = this.cls;
    if (cls) {
      const m = resolveMember(cls, k);
      if (m) switch (m.kind) {
        case 'prop': { const v = this.props[k]; const val = v !== undefined ? v : defaultOf(m.def); return m.def[0].startsWith('enum:') ? enumItem(m.def[0].slice(5), val) : val; }
        case 'get': if (m.get) return m.get(this); throw badMember(k, this.className);
        case 'method': return m.fn;
        case 'event': return this.signal(k);
      }
      if (inheritsLoose(cls) && this.props[k] !== undefined) return this.props[k];
    } else if (this.props[k] !== undefined && k !== 'Name') return this.props[k];
    if (k === 'Name') return this.props.Name;
    const ch = this.findChild(k); if (ch) return ch;
    throw new LuaError((VM.current ? VM.current.pos() : '') + k + ' is not a valid member of ' + this.className + ' "' + fullNameOf(this) + '"');
  }
  $newindex(k, v) {
    const cls = this.cls;
    if (cls) {
      const m = resolveMember(cls, k);
      if (m) {
        if (m.kind === 'prop') {
          if (this.destroyed && k === 'Parent') throw new LuaError('The Parent property of ' + this.props.Name + ' is locked');
          const val = coerceProp(m.def[0], v, k); if (this.props[k] === val) return; this.props[k] = val; this.changed(k); return;
        }
        if (m.kind === 'get') { if (!m.set) throw readOnly(k); m.set(this, v); return; }
        throw new LuaError((VM.current ? VM.current.pos() : '') + 'Unable to assign property ' + k + '. Property is read only');
      }
      if (inheritsLoose(cls)) { this.props[k] = v; this.changed(k); return; }
    } else { WORLD.log && this.warnUnknown(); this.props[k] = v; this.changed(k); return; }
    throw new LuaError((VM.current ? VM.current.pos() : '') + k + ' is not a valid member of ' + this.className + ' "' + fullNameOf(this) + '"');
  }
  warnUnknown() { if (!WORLD.warnOnce.has(this.className)) { WORLD.warnOnce.add(this.className); WORLD.log('warn', 'Classe "' + this.className + '" não implementada no WebBlox — comportamento ignorado.'); } }
  // ---- hierarquia
  findChild(name, recursive) {
    for (const c of this.children) if (c.props.Name === name) return c;
    if (recursive) for (const c of this.children) { const r = c.findChild(name, true); if (r) return r; }
    return undefined;
  }
  descendants(out = []) { for (const c of this.children) { out.push(c); c.descendants(out); } return out; }
  isDescendantOf(a) { for (let p = this.parent; p; p = p.parent) if (p === a) return true; return false; }
  setParent(p) {
    if (p === this.parent) return;
    if (this.destroyed) throw new LuaError('The Parent property of ' + this.props.Name + ' is locked because the object has been Destroyed');
    if (p) { if (!(p instanceof RInstance)) throw new LuaError('Parent must be an Instance'); for (let a = p; a; a = a.parent) if (a === this) throw new LuaError('Attempt to set ' + fullNameOf(this) + ' as its own descendant (circular reference)'); }
    const old = this.parent;
    if (old) { for (let a = old; a; a = a.parent) a.fire('DescendantRemoving', this); const i = old.children.indexOf(this); if (i >= 0) old.children.splice(i, 1); old.fire('ChildRemoved', this); }
    this.parent = p || null;
    if (p) { p.children.push(this); p.fire('ChildAdded', this); for (let a = p; a; a = a.parent) a.fire('DescendantAdded', this); }
    this.fire('AncestryChanged', this, p);
    if (this.sigs && this.sigs.has('Changed')) this.fire('Changed', 'Parent');
    WORLD.onParent && WORLD.onParent(this, old, p || null);
  }
  destroy() {
    if (this.destroyed) return; this.destroyed = true; this.fire('Destroying');
    for (const c of this.children.slice()) c.destroy();
    this.destroyedFlagOnly = true; const was = this.parent; this.destroyed = false; this.setParent(null); this.destroyed = true;
    WORLD.onDestroy && WORLD.onDestroy(this);
    if (this.sigs) for (const s of this.sigs.values()) for (const c of s.conns.slice()) c.disconnect();
  }
  clone(map = new Map()) {
    const c = new RInstance(this.className); map.set(this, c);
    for (const k in this.props) c.props[k] = this.props[k];
    if (this.attrs) c.attrs = new Map(this.attrs); if (this.tags) { c.tags = new Set(this.tags); for (const t of c.tags) WORLD.tagAdded && WORLD.tagAdded(c, t, true); }
    if (this.data && this.data.src !== undefined) c.data = { src: this.data.src };
    for (const ch of this.children) { const cc = ch.clone(map); cc.parent = c; c.children.push(cc); }
    if (map.size && !arguments[0]) { // raiz: remapeia refs internas
      for (const [o, n] of map) for (const k in n.props) { const v = n.props[k]; if (v instanceof RInstance && map.has(v)) n.props[k] = map.get(v); }
    }
    return c;
  }
}

// helpers ---------------------------------------------------------------------------------
const P = { str: (d = '') => ['string', d], num: (d = 0) => ['number', d], bool: (d = false) => ['bool', d], v3: (x, y, z) => ['Vector3', () => new Vector3(x, y, z)], c3: (r, g, b) => ['Color3', new Color3(r, g, b)], ref: () => ['Ref', undefined], en: (e, d) => ['enum:' + e, ENUMS[e] ? ENUMS[e].byName.get(d).value : 0], u2: (a, b, c, d) => ['UDim2', new UDim2(a, b, c, d)], cf: () => ['CFrame', () => new CFrame()], any: () => ['any', undefined] };
const instArr = (a) => a;
const posErr = (m) => new LuaError((VM.current ? VM.current.pos() : '') + m);
function waitForChildGen(self, name, timeout) {
  return function* () {
    const f = self.findChild(name); if (f) return f;
    const vm = VM.current; let timer = null, warn = null, conn = null;
    const r = yield {
      block: (th) => {
        conn = self.signal('ChildAdded').connectJS((ch) => { if (ch.props.Name === name) { cleanup(); vm.wakeThread(th, [ch]); } });
        const cleanup = () => { if (conn) conn.disconnect(); if (timer) timer.dead = true; if (warn) warn.dead = true; };
        if (timeout !== undefined) timer = vm.after(timeout, () => { cleanup(); vm.wakeThread(th, [undefined]); });
        else warn = vm.after(5, () => vm.onPrint('warn', 'Infinite yield possible on \'' + fullNameOf(self) + ':WaitForChild("' + name + '")\''));
      }
    };
    return r;
  }();
}

// ---------------------------------------------------------------------------------------- Instance base
defClass('Instance', null, 'full', {
  props: { Name: P.str('Instance'), Archivable: P.bool(true) },
  events: ['Changed', 'ChildAdded', 'ChildRemoved', 'DescendantAdded', 'DescendantRemoving', 'AncestryChanged', 'Destroying', 'AttributeChanged'],
  get: {
    ClassName: (s) => s.className, Parent: (s) => s.parent || undefined,
  },
  set: { Parent: (s, v) => { if (v !== undefined && v !== null && !(v instanceof RInstance)) throw new LuaError('Unable to assign property Parent. Instance expected, got ' + typeofRb(v)); s.setParent(v || null); } },
  methods: {
    Destroy: (s) => { s.destroy(); }, Remove: (s) => { s.destroy(); },
    Clone: (s) => { if (!s.get('Archivable')) return undefined; return s.clone(); },
    ClearAllChildren: (s) => { for (const c of s.children.slice()) c.destroy(); },
    FindFirstChild: (s, n, r) => s.findChild(n, truthy(r)),
    FindFirstChildOfClass: (s, cn) => s.children.find(c => c.className === cn),
    FindFirstChildWhichIsA: (s, cn, r) => { const f = (x) => { for (const c of x.children) if (c.isA(cn)) return c; if (r) for (const c of x.children) { const q = f(c); if (q) return q; } }; return f(s); },
    FindFirstAncestor: (s, n) => { for (let p = s.parent; p; p = p.parent) if (p.props.Name === n) return p; },
    FindFirstAncestorOfClass: (s, cn) => { for (let p = s.parent; p; p = p.parent) if (p.className === cn) return p; },
    FindFirstAncestorWhichIsA: (s, cn) => { for (let p = s.parent; p; p = p.parent) if (p.isA(cn)) return p; },
    GetChildren: (s) => { const t = VM.current.newTable(); s.children.forEach((c, i) => t.set(i + 1, c)); return t; },
    GetDescendants: (s) => { const t = VM.current.newTable(); s.descendants().forEach((c, i) => t.set(i + 1, c)); return t; },
    GetFullName: (s) => fullNameOf(s),
    IsA: (s, n) => s.isA(n), IsDescendantOf: (s, a) => s.isDescendantOf(a), IsAncestorOf: (s, d) => d.isDescendantOf(s),
    WaitForChild: (s, n, t) => waitForChildGen(s, n, t),
    GetAttribute: (s, k) => s.attrs ? s.attrs.get(k) : undefined,
    SetAttribute: (s, k, v) => { if (!s.attrs) s.attrs = new Map(); if (v === undefined) s.attrs.delete(k); else s.attrs.set(k, v); s.fire('AttributeChanged', k); s.fire('attr:' + k); },
    GetAttributes: (s) => { const t = VM.current.newTable(); if (s.attrs) for (const [k, v] of s.attrs) t.set(k, v); return t; },
    GetAttributeChangedSignal: (s, k) => s.signal('attr:' + k),
    GetPropertyChangedSignal: (s, k) => s.signal('prop:' + k),
    GetDebugId: (s) => 'WBX' + s.id,
    AddTag: (s, t) => { if (!s.tags) s.tags = new Set(); if (!s.tags.has(t)) { s.tags.add(t); WORLD.tagAdded && WORLD.tagAdded(s, t); } },
    RemoveTag: (s, t) => { if (s.tags && s.tags.delete(t)) WORLD.tagRemoved && WORLD.tagRemoved(s, t); },
    HasTag: (s, t) => !!(s.tags && s.tags.has(t)),
    GetTags: (s) => { const t = VM.current.newTable(); if (s.tags) [...s.tags].forEach((x, i) => t.set(i + 1, x)); return t; },
    IsPropertyModified: () => false,
  },
});
defClass('DataModel', 'Instance', 'full', { noCreate: true, props: { PlaceId: P.num(0), GameId: P.num(0), JobId: P.str('webblox-local') } });
defClass('Folder', 'Instance', 'full');
defClass('Configuration', 'Instance', 'stored');

// ---------------------------------------------------------------------------------------- Parts
function bboxOfParts(parts) {
  if (!parts.length) return null; let mn = [1e30, 1e30, 1e30], mx = [-1e30, -1e30, -1e30];
  for (const p of parts) {
    const cf = p.get('CFrame'), s = p.get('Size'); const h = [s.x / 2, s.y / 2, s.z / 2]; const r = cf.r;
    const e = [Math.abs(r[0]) * h[0] + Math.abs(r[1]) * h[1] + Math.abs(r[2]) * h[2], Math.abs(r[3]) * h[0] + Math.abs(r[4]) * h[1] + Math.abs(r[5]) * h[2], Math.abs(r[6]) * h[0] + Math.abs(r[7]) * h[1] + Math.abs(r[8]) * h[2]];
    const c = [cf.x, cf.y, cf.z]; for (let i = 0; i < 3; i++) { mn[i] = Math.min(mn[i], c[i] - e[i]); mx[i] = Math.max(mx[i], c[i] + e[i]); }
  }
  return { mn, mx, center: [(mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, (mn[2] + mx[2]) / 2], size: [mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]] };
}
const partsOf = (inst) => inst.descendants().filter(d => d.isA('BasePart'));
function modelPivot(m) {
  const pp = m.get('PrimaryPart'); if (pp && pp.isA('BasePart')) return pp.get('CFrame').mul(pp.data && pp.data.pivotOffset ? pp.data.pivotOffset : new CFrame());
  const wp = m.props.WorldPivot; if (wp) return wp;
  const bb = bboxOfParts(partsOf(m)); return bb ? new CFrame(bb.center[0], bb.center[1], bb.center[2]) : new CFrame();
}
function pivotTo(m, cf) {
  const cur = modelPivot(m); const delta = cf.mul(cur.inverse());
  for (const p of partsOf(m)) p.$newindex('CFrame', delta.mul(p.get('CFrame')));
  if (m.props.WorldPivot) m.props.WorldPivot = cf;
}
function eulerFromCF(cf) { const o = CFM.ToOrientation(cf); const d = 180 / Math.PI; return new Vector3(o[0] * d, o[1] * d, o[2] * d); }
const basePartProps = { Anchored: P.bool(false), CanCollide: P.bool(true), CanTouch: P.bool(true), CanQuery: P.bool(true), CastShadow: P.bool(true), Massless: P.bool(false), Locked: P.bool(false), Transparency: P.num(0), Reflectance: P.num(0), Color: P.c3(0.639, 0.635, 0.647), Size: ['Vector3', () => new Vector3(4, 1, 2)], CFrame: ['CFrame', () => new CFrame()], Material: P.en('Material', 'Plastic'), CollisionGroup: P.str('Default'), TopSurface: P.en('SurfaceType', 'Smooth'), BottomSurface: P.en('SurfaceType', 'Smooth'), RootPriority: P.num(0) };
defClass('PVInstance', 'Instance', 'full');
defClass('BasePart', 'PVInstance', 'full', {
  props: basePartProps, events: ['Touched', 'TouchEnded'],
  get: {
    Position: (s) => { const c = s.get('CFrame'); return new Vector3(c.x, c.y, c.z); },
    Orientation: (s) => eulerFromCF(s.get('CFrame')), Rotation: (s) => eulerFromCF(s.get('CFrame')),
    BrickColor: (s) => brickFromColor(s.get('Color')),
    AssemblyLinearVelocity: (s) => s.vel || new Vector3(), Velocity: (s) => s.vel || new Vector3(),
    AssemblyAngularVelocity: (s) => s.angVel || new Vector3(), RotVelocity: (s) => s.angVel || new Vector3(),
    Mass: (s) => { const z = s.get('Size'); return Math.max(z.x * z.y * z.z * 0.7, 0.001); },
    AssemblyMass: (s) => { const z = s.get('Size'); return Math.max(z.x * z.y * z.z * 0.7, 0.001); },
    PivotOffset: (s) => (s.data && s.data.pivotOffset) || new CFrame(),
  },
  set: {
    Position: (s, v) => { const c = s.get('CFrame'); s.props.CFrame = new CFrame(v.x, v.y, v.z, c.r); s.changed('CFrame'); },
    Orientation: (s, v) => { const d = Math.PI / 180; const c = s.get('CFrame'); const r = eulerYXZ(v.x * d, v.y * d, v.z * d).r; s.props.CFrame = new CFrame(c.x, c.y, c.z, r); s.changed('CFrame'); },
    Rotation: (s, v) => { const d = Math.PI / 180; const c = s.get('CFrame'); const r = eulerYXZ(v.x * d, v.y * d, v.z * d).r; s.props.CFrame = new CFrame(c.x, c.y, c.z, r); s.changed('CFrame'); },
    BrickColor: (s, v) => { s.props.Color = v.color; s.changed('Color'); },
    AssemblyLinearVelocity: (s, v) => { s.vel = v; s.wake = true; }, Velocity: (s, v) => { s.vel = v; s.wake = true; },
    AssemblyAngularVelocity: (s, v) => { s.angVel = v; }, RotVelocity: (s, v) => { s.angVel = v; },
    PivotOffset: (s, v) => { s.data = s.data || {}; s.data.pivotOffset = v; },
  },
  methods: {
    GetMass: (s) => s.$index('Mass'), GetPivot: (s) => s.get('CFrame').mul((s.data && s.data.pivotOffset) || new CFrame()),
    PivotTo: (s, cf) => { s.$newindex('CFrame', cf.mul(((s.data && s.data.pivotOffset) || new CFrame()).inverse())); },
    ApplyImpulse: (s, v) => { const m = s.$index('Mass'); s.vel = (s.vel || new Vector3()).$arith('+', s.vel || new Vector3(), new Vector3(v.x / m, v.y / m, v.z / m)); s.wake = true; },
    SetNetworkOwner: () => undefined, GetNetworkOwner: () => undefined, SetNetworkOwnershipAuto: () => undefined,
    BreakJoints: () => undefined, MakeJoints: () => undefined,
    GetTouchingParts: (s) => { const t = VM.current.newTable(); const r = WORLD.touching ? WORLD.touching(s) : []; r.forEach((p, i) => t.set(i + 1, p)); return t; },
    GetConnectedParts: () => VM.current.newTable(), GetJoints: () => VM.current.newTable(),
    CanCollideWith: () => true, IsGrounded: (s) => !!s.grounded,
  },
});
const PartShape = { Ball: 0, Block: 1, Cylinder: 2 };
defClass('Part', 'BasePart', 'full', { props: { Shape: P.en('PartType', 'Block') } });
defClass('WedgePart', 'BasePart', 'full');
defClass('CornerWedgePart', 'BasePart', 'partial', { note: 'colisão/render aproximados por caixa' });
defClass('TrussPart', 'BasePart', 'partial', { note: 'tratado como caixa; escalada não implementada' });
defClass('SpawnLocation', 'Part', 'full', { props: { Neutral: P.bool(true), Duration: P.num(10), AllowTeamChangeOnTouch: P.bool(false), Enabled: P.bool(true), TeamColor: ['any', undefined] }, events: [] });
defClass('Seat', 'Part', 'partial', { note: 'sentar não implementado', props: { Disabled: P.bool(false) }, get: { Occupant: () => undefined } });
defClass('VehicleSeat', 'Part', 'partial', { note: 'veículos não implementados', props: { Disabled: P.bool(false), MaxSpeed: P.num(25), Torque: P.num(10), TurnSpeed: P.num(1), Throttle: P.num(0), Steer: P.num(0) } });
defClass('MeshPart', 'BasePart', 'partial', { note: 'malhas do Roblox não são baixadas: desenhado como caixa do tamanho do MeshPart', props: { MeshId: ['Content', ''], TextureID: ['Content', ''], DoubleSided: P.bool(false), CollisionFidelity: ['any', undefined], RenderFidelity: ['any', undefined] } });
defClass('UnionOperation', 'BasePart', 'partial', { note: 'geometria CSG não decodificada: desenhado como caixa', props: { UsePartColor: P.bool(false) } });
defClass('Model', 'PVInstance', 'full', {
  props: { PrimaryPart: P.ref(), WorldPivot: ['any', undefined], LevelOfDetail: ['any', undefined], ModelStreamingMode: ['any', undefined] },
  get: { WorldPivot: (s) => modelPivot(s) },
  set: { WorldPivot: (s, v) => { s.props.WorldPivot = v; } },
  methods: {
    GetPivot: (s) => modelPivot(s), PivotTo: (s, cf) => pivotTo(s, cf),
    MoveTo: (s, v) => { const c = modelPivot(s); pivotTo(s, new CFrame(v.x, v.y, v.z, c.r)); },
    TranslateBy: (s, v) => { const c = modelPivot(s); pivotTo(s, new CFrame(c.x + v.x, c.y + v.y, c.z + v.z, c.r)); },
    SetPrimaryPartCFrame: (s, cf) => pivotTo(s, cf), GetPrimaryPartCFrame: (s) => modelPivot(s),
    GetBoundingBox: (s) => { const bb = bboxOfParts(partsOf(s)); if (!bb) return [new CFrame(), new Vector3()]; return [new CFrame(bb.center[0], bb.center[1], bb.center[2]), new Vector3(...bb.size)]; },
    GetExtentsSize: (s) => { const bb = bboxOfParts(partsOf(s)); return bb ? new Vector3(...bb.size) : new Vector3(); },
    BreakJoints: () => undefined, MakeJoints: () => undefined,
  },
});
defClass('Workspace', 'Model', 'full', { noCreate: true, props: { Gravity: P.num(196.2), FallenPartsDestroyHeight: P.num(-500), CurrentCamera: P.ref(), StreamingEnabled: P.bool(false), Terrain: P.ref() }, get: { DistributedGameTime: () => WORLD.game ? WORLD.game.time : 0 }, methods: { GetServerTimeNow: () => Date.now() / 1000, GetRealPhysicsFPS: () => 60 } });
defClass('Terrain', 'BasePart', 'stored', { note: 'voxels SmoothGrid (binário) não decodificados — terreno NÃO é renderizado nem colide' });
defClass('Camera', 'Instance', 'full', { props: { CFrame: ['CFrame', () => new CFrame(0, 10, 20)], Focus: ['CFrame', () => new CFrame()], FieldOfView: P.num(70), CameraType: P.en('CameraType', 'Custom'), CameraSubject: P.ref(), NearPlaneZ: P.num(0.1) }, get: { ViewportSize: () => WORLD.viewport ? WORLD.viewport() : new Vector2(1280, 720) }, methods: {
  WorldToViewportPoint: (s, v) => WORLD.w2v ? WORLD.w2v(s, v) : [new Vector3(0, 0, 0), false], WorldToScreenPoint: (s, v) => WORLD.w2v ? WORLD.w2v(s, v) : [new Vector3(0, 0, 0), false],
  ViewportPointToRay: (s, x, y) => WORLD.vpRay ? WORLD.vpRay(s, x, y) : new Ray(new Vector3(), new Vector3(0, 0, -1)), ScreenPointToRay: (s, x, y) => WORLD.vpRay ? WORLD.vpRay(s, x, y) : new Ray(new Vector3(), new Vector3(0, 0, -1)),
} });
defClass('Humanoid', 'Instance', 'full', {
  props: { Health: P.num(100), MaxHealth: P.num(100), WalkSpeed: P.num(16), JumpPower: P.num(50), JumpHeight: P.num(7.2), UseJumpPower: P.bool(true), HipHeight: P.num(0), AutoRotate: P.bool(true), Sit: P.bool(false), PlatformStand: P.bool(false), DisplayName: P.str(''), CameraOffset: P.v3(0, 0, 0), RigType: P.en('HumanoidRigType', 'R6'), BreakJointsOnDeath: P.bool(true), RequiresNeck: P.bool(true), AutoJumpEnabled: P.bool(false), DisplayDistanceType: ['any', undefined], HealthDisplayType: ['any', undefined], NameDisplayDistance: P.num(100), HealthDisplayDistance: P.num(100) },
  events: ['Died', 'HealthChanged', 'Running', 'Jumping', 'MoveToFinished', 'StateChanged', 'FreeFalling', 'Landed', 'Seated', 'Touched'],
  get: { MoveDirection: (s) => s.moveDir || new Vector3(), FloorMaterial: () => enumItem('Material', 256), WalkToPoint: (s) => s.walkTo || new Vector3(), Jump: (s) => !!s.jumpReq },
  set: { Jump: (s, v) => { s.jumpReq = !!v; }, WalkToPoint: (s, v) => { s.walkTo = v; s.moveTarget = v; } },
  methods: {
    TakeDamage: (s, n) => { if (s.get('Health') > 0) s.$newindex('Health', Math.max(0, s.get('Health') - n)); },
    MoveTo: (s, pos) => { s.moveTarget = pos; s.walkTo = pos; }, Move: (s, dir, rel) => { s.moveInput = dir; s.moveRelCam = !!rel; },
    GetState: (s) => enumItem('HumanoidStateType', s.state === undefined ? 18 : s.state), ChangeState: (s, st) => { if (st && st.value === 3) s.jumpReq = true; if (st && st.value === 15) s.$newindex('Health', 0); },
    SetStateEnabled: () => undefined, GetStateEnabled: () => true, GetAccessories: () => VM.current.newTable(), AddAccessory: () => undefined, RemoveAccessories: () => undefined, UnequipTools: () => undefined, EquipTool: () => undefined, GetPlayingAnimationTracks: () => VM.current.newTable(),
    LoadAnimation: (s) => animStub('Humanoid:LoadAnimation'),
  },
});
function animStub(src) {
  WORLD.log && WORLD.log('warn', src + ': animações do Roblox (assets) não são carregadas no WebBlox; AnimationTrack é um stub sem efeito.');
  const t = VM.current.newTable(); const noop = () => undefined;
  for (const k of ['Play', 'Stop', 'AdjustSpeed', 'AdjustWeight', 'Destroy']) t.set(k, noop);
  t.set('IsPlaying', false); t.set('Length', 0); t.set('Looped', false); t.set('TimePosition', 0);
  const sig = new LuaSignal('AnimationTrack.Stopped'); t.set('Stopped', sig); t.set('Ended', sig); t.set('Played', sig); t.set('KeyframeReached', sig);
  return t;
}
defClass('Animator', 'Instance', 'partial', { note: 'sem reprodução de animações do Roblox', methods: { LoadAnimation: () => animStub('Animator:LoadAnimation'), GetPlayingAnimationTracks: () => VM.current.newTable() } });
defClass('Animation', 'Instance', 'stored');
for (const n of ['HumanoidDescription', 'BodyColors', 'Shirt', 'Pants', 'ShirtGraphic', 'CharacterMesh']) defClass(n, 'Instance', 'stored');
defClass('Accessory', 'Instance', 'stored'); defClass('Tool', 'Instance', 'stored', { note: 'equipar/ativar ferramentas não implementado' });

// ---- scripts
const scriptProps = { Disabled: P.bool(false), LinkedSource: ['Content', ''], RunContext: P.en('RunContext', 'Legacy') };
defClass('LuaSourceContainer', 'Instance', 'full');
defClass('BaseScript', 'LuaSourceContainer', 'full', { props: scriptProps });
defClass('Script', 'BaseScript', 'full', { props: { Source: P.str('') } });
defClass('LocalScript', 'BaseScript', 'full', { props: { Source: P.str('') } });
defClass('ModuleScript', 'LuaSourceContainer', 'full', { props: { Source: P.str('') } });

// ---- valores
for (const [n, t, d] of [['StringValue', 'string', ''], ['IntValue', 'number', 0], ['NumberValue', 'number', 0], ['BoolValue', 'bool', false], ['ObjectValue', 'Ref', undefined], ['Color3Value', 'Color3', new Color3()], ['Vector3Value', 'Vector3', new Vector3()], ['CFrameValue', 'CFrame', new CFrame()], ['BrickColorValue', 'BrickColor', brickFromNumber(194)]])
  defClass(n, 'Instance', 'full', { valueBase: true, props: { Value: [t, d] } });

// ---- rede / eventos
defClass('RemoteEvent', 'Instance', 'full', { events: ['OnServerEvent', 'OnClientEvent'], methods: { FireServer: (s, ...a) => WORLD.net && WORLD.net.fireServer(s, a), FireClient: (s, p, ...a) => WORLD.net && WORLD.net.fireClient(s, p, a), FireAllClients: (s, ...a) => WORLD.net && WORLD.net.fireAll(s, a) } });
defClass('UnreliableRemoteEvent', 'RemoteEvent', 'full');
defClass('RemoteFunction', 'Instance', 'full', { props: {}, methods: { InvokeServer: (s, ...a) => WORLD.net.invokeServer(s, a), InvokeClient: (s, p, ...a) => WORLD.net.invokeClient(s, p, a) }, get: { OnServerInvoke: (s) => s.data && s.data.onServer, OnClientInvoke: (s) => s.data && s.data.onClient }, set: { OnServerInvoke: (s, f) => { s.data = s.data || {}; s.data.onServer = f; s.data.serverVM = VM.current; }, OnClientInvoke: (s, f) => { s.data = s.data || {}; s.data.onClient = f; s.data.clientVM = VM.current; } } });
defClass('BindableEvent', 'Instance', 'full', { events: ['Event'], methods: { Fire: (s, ...a) => { s.fire('Event', ...a); } } });
defClass('BindableFunction', 'Instance', 'full', { get: { OnInvoke: (s) => s.data && s.data.fn }, set: { OnInvoke: (s, f) => { s.data = s.data || {}; s.data.fn = f; s.data.vm = VM.current; } }, methods: { Invoke: function* (s, ...a) { if (!s.data || !s.data.fn) throw posErr('BindableFunction.OnInvoke não definido'); return yield* s.data.vm.call(s.data.fn, a); } } });

// ---- luz / sons / efeitos (mínimo)
defClass('Lighting', 'Instance', 'full', {
  noCreate: true, loose: false,
  props: { Ambient: P.c3(0.275, 0.275, 0.275), OutdoorAmbient: P.c3(0.275, 0.275, 0.275), Brightness: P.num(2), ClockTime: P.num(14), TimeOfDay: P.str('14:00:00'), FogColor: P.c3(0.75, 0.75, 0.75), FogEnd: P.num(100000), FogStart: P.num(0), GlobalShadows: P.bool(true), ColorShift_Top: P.c3(0, 0, 0), ColorShift_Bottom: P.c3(0, 0, 0), EnvironmentDiffuseScale: P.num(0), EnvironmentSpecularScale: P.num(0), ExposureCompensation: P.num(0), ShadowSoftness: P.num(0.2), GeographicLatitude: P.num(41.73), Technology: ['any', undefined], OutlineColor: ['any', undefined] },
  methods: { GetSunDirection: (s) => WORLD.sunDir ? WORLD.sunDir() : new Vector3(0, 1, 0), GetMoonDirection: () => new Vector3(0, -1, 0), GetMinutesAfterMidnight: (s) => s.get('ClockTime') * 60, SetMinutesAfterMidnight: (s, m) => { s.$newindex('ClockTime', m / 60); } },
});
defClass('Sky', 'Instance', 'stored', { note: 'texturas de skybox são assets do Roblox (não carregados)' });
defClass('Atmosphere', 'Instance', 'partial', { note: 'Density/Color influenciam a névoa', props: { Density: P.num(0.395), Color: P.c3(0.78, 0.78, 0.78), Decay: P.c3(0.36, 0.36, 0.36), Offset: P.num(0), Glare: P.num(0), Haze: P.num(0) } });
for (const n of ['BloomEffect', 'BlurEffect', 'ColorCorrectionEffect', 'SunRaysEffect', 'DepthOfFieldEffect']) defClass(n, 'Instance', 'stored', { note: 'pós-processamento não implementado' });
for (const n of ['PointLight', 'SpotLight', 'SurfaceLight']) defClass(n, 'Instance', 'stored', { note: 'iluminação dinâmica não implementada' });
defClass('Sound', 'Instance', 'partial', {
  note: 'áudio de assets do Roblox não é baixado; só data:/URLs permitidas',
  props: { SoundId: ['Content', ''], Volume: P.num(0.5), Looped: P.bool(false), PlaybackSpeed: P.num(1), Playing: P.bool(false), TimePosition: P.num(0), RollOffMaxDistance: P.num(10000), RollOffMinDistance: P.num(10), RollOffMode: ['any', undefined], PlayOnRemove: P.bool(false) }, events: ['Played', 'Ended', 'Loaded', 'Paused', 'Resumed', 'Stopped'],
  get: { IsPlaying: (s) => !!s.get('Playing'), IsLoaded: () => false, TimeLength: () => 0 },
  methods: { Play: (s) => { s.$newindex('Playing', true); s.fire('Played', s.get('TimePosition')); }, Stop: (s) => { s.$newindex('Playing', false); s.fire('Stopped'); }, Pause: (s) => { s.$newindex('Playing', false); s.fire('Paused'); }, Resume: (s) => { s.$newindex('Playing', true); } },
});
defClass('SoundService', 'Instance', 'stored', { noCreate: true });
for (const n of ['Teams', 'MaterialService', 'TextChatService', 'Chat', 'TestService', 'LogService', 'Selection', 'PhysicsService', 'GuiService', 'ProximityPromptService', 'LocalizationService', 'ServerScriptServiceStub']) defClass(n, 'Instance', 'stored', { noCreate: true });
defClass('Team', 'Instance', 'stored'); defClass('Decal', 'Instance', 'stored', { note: 'texturas são assets do Roblox (não carregados)' }); defClass('Texture', 'Instance', 'stored', { note: 'texturas são assets do Roblox (não carregados)' });
defClass('SpecialMesh', 'Instance', 'stored', { note: 'malhas não carregadas' }); defClass('BlockMesh', 'Instance', 'stored'); defClass('CylinderMesh', 'Instance', 'stored');
defClass('Attachment', 'Instance', 'stored'); defClass('Motor6D', 'Instance', 'stored', { note: 'juntas/animação de rig não simuladas' }); defClass('Weld', 'Instance', 'partial', { note: 'soldas simples seguem Part0→Part1 (sem física articulada)', props: { Part0: P.ref(), Part1: P.ref(), C0: ['CFrame', () => new CFrame()], C1: ['CFrame', () => new CFrame()], Enabled: P.bool(true) } });
defClass('WeldConstraint', 'Instance', 'partial', { note: 'solda rígida entre Part0 e Part1', props: { Part0: P.ref(), Part1: P.ref(), Enabled: P.bool(true) } });
for (const n of ['ParticleEmitter', 'Fire', 'Smoke', 'Sparkles', 'Trail', 'Beam', 'Highlight', 'SelectionBox', 'ForceField', 'Explosion']) defClass(n, 'Instance', 'stored', { note: 'efeito visual não implementado' });
defClass('ClickDetector', 'Instance', 'partial', { note: 'clique do mouse/toque', props: { MaxActivationDistance: P.num(32) }, events: ['MouseClick', 'MouseHoverEnter', 'MouseHoverLeave', 'RightMouseClick'] });
defClass('ProximityPrompt', 'Instance', 'stored', { note: 'prompt de proximidade não implementado' });
