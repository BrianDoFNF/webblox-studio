// ============================================================================
// GAME RUNTIME — integra mapper, VMs (servidor/cliente), física, renderer,
// personagem/Humanoid, câmera, serviços e loop. Modelo "Play Solo": uma única
// árvore de instâncias compartilhada, mas DUAS VMs Luau separadas (globais,
// require-cache, agendador e papel distintos). Remotes são roteados com 1 frame
// de latência simulada; NÃO há replicação/FilteringEnabled real.
// ============================================================================
class RaycastParamsObj {
  constructor() { this.list = null; this.type = ENUMS.RaycastFilterType.byName.get('Exclude'); this.ignoreWater = false; this.respect = false; this.group = 'Default'; this.maxParts = 0; }
  $index(k) {
    switch (k) {
      case 'FilterDescendantsInstances': return this.list || (this.list = VM.current.newTable()); case 'FilterType': return this.type; case 'IgnoreWater': return this.ignoreWater;
      case 'RespectCanCollide': return this.respect; case 'CollisionGroup': return this.group; case 'MaxParts': return this.maxParts; case 'AddToFilter': return (s, x) => { s.$index('FilterDescendantsInstances').set(s.list.length() + 1, x); };
    } throw badMember(k, 'RaycastParams');
  }
  $newindex(k, v) { switch (k) { case 'FilterDescendantsInstances': this.list = v; break; case 'FilterType': this.type = v; break; case 'IgnoreWater': this.ignoreWater = v; break; case 'RespectCanCollide': this.respect = v; break; case 'CollisionGroup': this.group = v; break; case 'MaxParts': this.maxParts = v; break; default: throw badMember(k, 'RaycastParams'); } }
  phys() { const l = []; if (this.list instanceof LuaTable) for (const x of this.list.arr) if (x instanceof RInstance) l.push(x); return { include: this.type.value === 1, list: l, respect: this.respect }; }
}
RaycastParamsObj.prototype.$type = 'RaycastParams';
class RaycastResult {
  constructor(h) { this.h = h; }
  $index(k) { const h = this.h; switch (k) { case 'Instance': return h.inst; case 'Position': return new Vector3(...h.pos); case 'Normal': return new Vector3(...h.n); case 'Distance': return h.t; case 'Material': return enumItem('Material', h.mat); } throw badMember(k, 'RaycastResult'); }
}
RaycastResult.prototype.$type = 'RaycastResult';
const vec3a = (v) => [v.x, v.y, v.z];
class MouseObj {
  constructor(game) { this.g = game; this.sigs = {}; for (const n of ['Button1Down', 'Button1Up', 'Button2Down', 'Button2Up', 'Move', 'WheelForward', 'WheelBackward', 'Idle']) this.sigs[n] = new LuaSignal('Mouse.' + n); }
  pick() { const g = this.g, r = g.renderer; const px = g.input.mouse.x / (g.canvasW() || 1), py = g.input.mouse.y / (g.canvasH() || 1); const ray = r.rayFromScreen(px, py); return { ray, hit: g.physics.raycast(ray.o, ray.d.map(x => x * 1000), null, { skip: (i) => i.isCharPart }) }; }
  $index(k) {
    const g = this.g; if (this.sigs[k]) return this.sigs[k];
    switch (k) {
      case 'X': return Math.floor(g.input.mouse.x); case 'Y': return Math.floor(g.input.mouse.y); case 'ViewSizeX': return g.canvasW(); case 'ViewSizeY': return g.canvasH();
      case 'Hit': { const p = this.pick(); const h = p.hit; const pos = h ? h.pos : [p.ray.o[0] + p.ray.d[0] * 1000, p.ray.o[1] + p.ray.d[1] * 1000, p.ray.o[2] + p.ray.d[2] * 1000]; return new CFrame(pos[0], pos[1], pos[2]); }
      case 'Target': { const p = this.pick(); return p.hit ? p.hit.inst : undefined; }
      case 'Origin': { const p = this.pick(); return new CFrame(p.ray.o[0], p.ray.o[1], p.ray.o[2]); }
      case 'UnitRay': { const p = this.pick(); return new Ray(new Vector3(...p.ray.o), new Vector3(...p.ray.d)); }
      case 'Icon': return ''; case 'TargetFilter': return undefined;
    } throw badMember(k, 'Mouse');
  }
  $newindex(k, v) { if (k === 'Icon' || k === 'TargetFilter') return; throw readOnly(k); }
}
MouseObj.prototype.$type = 'Mouse';

const R6 = [['Torso', [2, 2, 1], [0.05, 0.41, 0.67], [0, 0, 0]], ['Head', [2, 1, 1], [0.96, 0.8, 0.19], [0, 1.5, 0]], ['Left Arm', [1, 2, 1], [0.96, 0.8, 0.19], [-1.5, 0, 0]], ['Right Arm', [1, 2, 1], [0.96, 0.8, 0.19], [1.5, 0, 0]], ['Left Leg', [1, 2, 1], [0.29, 0.59, 0.29], [-0.5, -2, 0]], ['Right Leg', [1, 2, 1], [0.29, 0.59, 0.29], [0.5, -2, 0]]];
const LIMBS = { 'Left Arm': 1, 'Right Arm': -1, 'Left Leg': -1, 'Right Leg': 1 };

class Game {
  constructor(tree, env) {
    this.env = env; this.tree = tree; this.running = false; this.time = 0; this.acc = 0; this.tweens = []; this.renderBinds = []; this.netQueue = []; this.tagged = new Map(); this.tagSigs = new Map(); this.shared = {};
    this.timers = []; this.ctrls = []; this.welds = []; this.errors = []; this.errCount = 0; this.printCount = 0; this.yaw = 0; this.pitch = 0.35; this.dist = 14; this.dead = false;
    this.physics = new Physics(); this.renderer = env.renderer; this.input = env.input; this.canvasW = () => this.renderer.canvas.clientWidth; this.canvasH = () => this.renderer.canvas.clientHeight;
    this.dm = new RInstance('DataModel'); this.dm.props.Name = 'Game'; WORLD.game = this; WORLD.log = (l, t) => this.log(l, t); WORLD.warnOnce = new Set();
    this.rep = mapProject(tree, this.dm);
    this.workspace = this.dm.findChild('Workspace') || (() => { const w = new RInstance('Workspace'); w.parent = this.dm; this.dm.children.push(w); return w; })();
    this.workspace.props.Name = 'Workspace'; this.rep.analysis = analyzeProject(this.rep, this.dm);
    if (!this.workspace.get('CurrentCamera')) { let c = this.workspace.findChild('Camera') || (() => { const c = new RInstance('Camera'); c.props.Name = 'Camera'; c.parent = this.workspace; this.workspace.children.push(c); return c; })(); this.workspace.props.CurrentCamera = c; }
    this.camera = this.workspace.get('CurrentCamera');
    if (!this.workspace.findChild('Terrain')) { const t = new RInstance('Terrain'); t.props.Name = 'Terrain'; t.parent = this.workspace; this.workspace.children.push(t); }
    this.workspace.props.Terrain = this.workspace.findChild('Terrain');
    this.sVM = this.makeVM('server'); this.cVM = this.makeVM('client');
    this.setupWorld();
  }
  // ---- VMs / log
  makeVM(role) {
    const vm = new VM({ name: role, onPrint: (lvl, t) => { this.printCount++; this.log(lvl, t, role); }, onError: (m, kind) => this.logError(role, m, kind), limits: { steps: 3e7, ms: 4000 } });
    installStdlib(vm); installRoblox(vm, this, role);
    vm.globals.set('RaycastParams', (() => { const t = vm.newTable(); t.set('new', () => new RaycastParamsObj()); return t; })()); vm.globals.set('OverlapParams', (() => { const t = vm.newTable(); t.set('new', () => new RaycastParamsObj()); return t; })());
    return vm;
  }
  log(level, text, role) { this.env.log && this.env.log(level, text, role); }
  logError(role, msg, kind) { this.errCount++; this.errors.push({ role, msg, kind }); if (this.errors.length > 200) this.errors.shift(); this.log('error', msg, role); if (kind === 'kill') this.log('warn', 'Thread encerrada pelo sandbox (limite de execução).', role); }
  after(sec, fn) { this.timers.push({ at: this.time + sec, fn }); }
  getService(n) {
    if (VM.current && VM.current.role === 'client' && SERVER_ONLY.has(n)) throw posErr("'" + n + "' não é acessível a partir de LocalScripts (somente servidor)");
    let s = this.dm.children.find(c => c.className === n); if (s) return s;
    const cls = CLASSES.get(n); if (!cls || !cls.noCreate || n === 'DataModel') throw posErr("'" + n + "' is not a valid Service name (não implementado no WebBlox)");
    s = new RInstance(n); s.parent = this.dm; this.dm.children.push(s); if (n === 'UserInputService') this.uis = s; return s;
  }
  // ---- mundo / hooks
  setupWorld() {
    this.uis = this.getService('UserInputService'); this.runService = this.getService('RunService'); this.lighting = this.getService('Lighting'); this.players = this.getService('Players');
    this.getService('ReplicatedStorage'); this.getService('TweenService'); this.getService('Debris'); this.getService('CollectionService');
    this.mouseObj = new MouseObj(this); this.input.mouseObj = this.mouseObj; this.input.game = this;
    WORLD.viewport = () => new Vector2(this.canvasW(), this.canvasH());
    WORLD.w2v = (cam, v) => { const s = this.renderer.worldToScreen(v); if (!s) return [new Vector3(), false]; return [new Vector3(s.x * this.canvasW(), s.y * this.canvasH(), s.depth), s.inside]; };
    WORLD.vpRay = (cam, x, y) => { const r = this.renderer.rayFromScreen(x / this.canvasW(), y / this.canvasH()); return new Ray(new Vector3(...r.o), new Vector3(...r.d)); };
    WORLD.touching = (p) => this.physics.touchingOf(p);
    WORLD.sunDir = () => new Vector3(...this.light.sun);
    WORLD.tagAdded = (i, t, silent) => { let s = this.tagged.get(t); if (!s) this.tagged.set(t, s = new Set()); s.add(i); if (!silent) this.tagSignal('add', t).fire(i); };
    WORLD.tagRemoved = (i, t) => { const s = this.tagged.get(t); if (s) s.delete(i); this.tagSignal('rem', t).fire(i); };
    WORLD.onProp = (inst, name, fromPhys) => this.onProp(inst, name, fromPhys);
    WORLD.onParent = (inst, old, nu) => this.onParent(inst, old, nu);
    WORLD.onDestroy = () => {};
    // índice inicial de tags
    for (const d of this.dm.descendants()) if (d.tags) for (const t of d.tags) WORLD.tagAdded(d, t, true);
    const WS = CLASSES.get('Workspace');
    WS.methods.Raycast = (s, o, d, p) => { const h = this.physics.raycast(vec3a(o), vec3a(d), p ? p.phys() : null, { skip: p && p.respect ? (i) => !i.get('CanCollide') : null }); return h ? new RaycastResult(h) : undefined; };
    const boxQuery = (cf, size, params) => { const hull = makeHull(cf, size.x / 2, size.y / 2, size.z / 2, false); const t = VM.current.newTable(); this.physics.overlapHull(hull, params && params.phys ? params.phys() : null).forEach((x, i) => t.set(i + 1, x)); return t; };
    WS.methods.GetPartBoundsInBox = (s, cf, size, p) => boxQuery(cf, size, p); WS.methods.GetPartBoundsInRadius = (s, pos, r, p) => boxQuery(new CFrame(pos.x, pos.y, pos.z), new Vector3(r * 2, r * 2, r * 2), p);
    WS.methods.GetPartsInPart = (s, part, p) => boxQuery(part.get('CFrame'), part.get('Size'), p);
    WS.methods.ClearAllChildren = (s) => { for (const c of s.children.slice()) if (c.className !== 'Terrain' && c.className !== 'Camera') c.destroy(); };
    this.input.cbs.push((k, x, y) => this.onInputEvent(k, x, y));
  }
  tagSignal(kind, t) { const k = kind + ':' + t; let s = this.tagSigs.get(k); if (!s) this.tagSigs.set(k, s = new LuaSignal('Tag ' + k)); return s; }
  inWorkspace(i) { return !!i && (i === this.workspace || i.isDescendantOf(this.workspace)); }
  inGame(i) { return !!i && (i === this.dm || i.isDescendantOf(this.dm)); }
  attachPart(p) { if (p.className === 'Terrain') return; if (!p.phys) this.physics.add(p); if (!p.rend) this.renderer.add(p); }
  detachPart(p) { if (p.phys) this.physics.remove(p); if (p.rend) this.renderer.remove(p); }
  onParent(inst, old, nu) {
    if (!this.running && !this.attached) return;
    const was = this.inWorkspace(old), now = this.inWorkspace(nu);
    if (now && !was) { for (const d of [inst, ...inst.descendants()]) { if (d.isA('BasePart')) this.attachPart(d); this.trackWeld(d); } }
    else if (!now && was) { for (const d of [inst, ...inst.descendants()]) if (d.isA('BasePart')) this.detachPart(d); }
    if (this.running && this.inGame(nu) && !this.inGame(old)) { for (const d of [inst, ...inst.descendants()]) if (d.isA('BaseScript')) this.maybeStart(d); }
    if (this.running && !nu) for (const d of [inst, ...inst.descendants()]) { d.scriptDead = true; }
    if (inst.guiRoot !== undefined || inst.isA('GuiObject') || inst.isA('ScreenGui') || inst.isA('UIComponent')) this.env.gui && this.env.gui.dirty(inst, true);
  }
  onProp(inst, name, fromPhys) {
    if (inst.rend || inst.phys) {
      switch (name) {
        case 'CFrame': case 'Size': case 'Anchored': case 'CanCollide': case 'CanTouch': case 'CanQuery': if (!fromPhys) { if (inst.phys) this.physics.refresh(inst); } if (inst.rend) this.renderer.update(inst); break;
        case 'Color': case 'Transparency': case 'Material': case 'Reflectance': case 'Shape': if (inst.rend) this.renderer.update(inst); break;
      }
    }
    if (inst.className === 'Humanoid' && name === 'Health') { const m = inst.get('MaxHealth'); let h = inst.props.Health; if (h > m) h = inst.props.Health = m; if (h < 0) h = inst.props.Health = 0; inst.fire('HealthChanged', h); if (h <= 0) this.killHumanoid(inst); }
    if (this.env.gui && (inst.isA('GuiObject') || inst.isA('UIComponent') || inst.isA('ScreenGui'))) this.env.gui.dirty(inst);
  }
  trackWeld(d) { if ((d.className === 'WeldConstraint' || d.className === 'Weld') && !this.welds.includes(d)) { this.welds.push(d); d.data = d.data || {}; } }
  // ---- scripts
  loadScript(vm, inst) { const env = Object.create(vm.root); env['$script'] = inst; return vm.load(inst.props.Source || '', fullNameOf(inst), env); }
  maybeStart(s) {
    if (s.scriptStarted || s.scriptDead) return; const lp = this.players && this.localPlayer; const role = scriptRole(s, lp ? lp.get('Character') : null, false); if (!role) return;
    s.scriptStarted = true; const vm = role === 'server' ? this.sVM : this.cVM;
    try { const fn = this.loadScript(vm, s); vm.spawn(fn, []); } catch (e) { this.logError(role, e instanceof LuaSyntaxError ? e.message : String(e && e.message || e), 'syntax'); }
  }
  startAllScripts(filter) { const all = this.dm.descendants().filter(d => d.isA('BaseScript')); for (const s of all) if (!filter || filter(s)) this.maybeStart(s); }
  // ---- ciclo de vida
  start() {
    this.attached = true; this.running = true; this.physics.fallenY = this.workspace.get('FallenPartsDestroyHeight');
    for (const d of this.workspace.descendants()) { if (d.isA('BasePart')) this.attachPart(d); this.trackWeld(d); }
    this.env.input.setEnabled(true); this.buildLocalPlayer();
    // ReplicatedFirst -> servidor -> jogador
    this.startAllScripts(s => s.isDescendantOf(this.dm.findChild('ReplicatedFirst') || {}));
    this.startAllScripts(s => scriptRole(s, null, false) === 'server');
    this.joinPlayer();
    this.startAllScripts(s => scriptRole(s, this.localPlayer && this.localPlayer.get('Character'), false) === 'client');
    this.workspace.props.Gravity = this.workspace.get('Gravity');
  }
  stop() {
    this.running = false; this.attached = false; this.input.setEnabled(false); this.sVM.killAll(); this.cVM.killAll();
    for (const c of this.ctrls) this.physics.removeCharacter(c);
    for (const d of [...this.workspace.descendants()]) { d.rend = null; d.phys = null; }
    this.renderer.list.length = 0; this.env.gui && this.env.gui.clear();
    WORLD.onProp = null; WORLD.onParent = null; WORLD.game = null;
  }
  buildLocalPlayer() {
    const p = this.localPlayer = new RInstance('Player'); p.props.Name = 'Player1'; p.props.DisplayName = 'Player1'; p.props.UserId = 1;
    for (const n of ['PlayerGui', 'Backpack', 'PlayerScripts']) { const c = new RInstance(n); c.parent = p; p.children.push(c); }
  }
  joinPlayer() {
    const p = this.localPlayer; this.players.children.push(p); p.parent = this.players; this.attachPlayerFolders(p);
    this.players.fire('PlayerAdded', p);
    if (this.players.get('CharacterAutoLoads') !== false) this.spawnCharacter(p);
    const sp = this.dm.findChild('StarterPlayer'); const ssc = sp && sp.findChild('StarterPlayerScripts');
    if (ssc) for (const c of ssc.children) { const cl = c.clone(); cl.setParent(p.findChild('PlayerScripts')); }
    this.fillGui(p);
    if (this.env.gui) this.env.gui.setRoot(p.findChild('PlayerGui'));
  }
  attachPlayerFolders(p) { /* pastas já criadas */ }
  fillGui(p) { const sg = this.dm.findChild('StarterGui'); const pg = p.findChild('PlayerGui'); if (!sg) return; for (const c of sg.children) { const cl = c.clone(); cl.setParent(pg); } const sk = this.dm.findChild('StarterPack'); if (sk) for (const c of sk.children) c.clone().setParent(p.findChild('Backpack')); }
  kick(msg) { this.log('warn', 'Jogador removido: ' + msg); this.env.onKick && this.env.onKick(msg); }
  // ---- personagem
  pickSpawn() {
    const spawns = this.workspace.descendants().filter(d => d.className === 'SpawnLocation' && d.get('Enabled') !== false);
    if (!spawns.length) { if (!this.warnedSpawn) { this.warnedSpawn = true; this.log('warn', 'Nenhum SpawnLocation no Workspace — spawn em (0, 10, 0).'); } return null; }
    return spawns[Math.floor(Math.random() * spawns.length)];
  }
  spawnCharacter(player) {
    const old = player.get('Character'); if (old) { player.fire('CharacterRemoving', old); const c = this.ctrls.find(x => x.model === old); if (c) { this.physics.removeCharacter(c); this.ctrls = this.ctrls.filter(x => x !== c); } old.destroy(); }
    const sp = this.pickSpawn(); const scf = sp ? sp.get('CFrame') : new CFrame(0, 7, 0); const ssz = sp ? sp.get('Size') : new Vector3(0, 0, 0);
    const spPos = scf.pt(new Vector3(0, ssz.y / 2 + 3.05, 0));
    const model = new RInstance('Model'); model.props.Name = player.props.Name; const link = (c, p) => { c.parent = p; p.children.push(c); };
    const mk = (name, size, col, tr) => { const p = new RInstance('Part'); p.props.Name = name; p.props.Size = new Vector3(...size); p.props.Color = new Color3(...col); p.props.Transparency = tr; p.props.CanCollide = false; p.isCharPart = true; link(p, model); return p; };
    const root = mk('HumanoidRootPart', [2, 2, 1], [0.64, 0.64, 0.64], 1); const parts = { root };
    const list = [{ inst: root, rel: new CFrame(), swing: 0 }];
    for (const [n, s, c, off] of R6) { const p = mk(n, s, c, 0); parts[n] = p; const rel = new CFrame(off[0], off[1], off[2]); list.push({ inst: p, rel, swing: LIMBS[n] || 0, pivot: LIMBS[n] ? [off[0], off[1] + s[1] / 2, off[2]] : null }); }
    const sprops = this.dm.findChild('StarterPlayer'); const hum = new RInstance('Humanoid'); hum.props.Name = 'Humanoid';
    if (sprops) { hum.props.WalkSpeed = sprops.get('CharacterWalkSpeed'); hum.props.JumpPower = sprops.get('CharacterJumpPower'); hum.props.JumpHeight = sprops.get('CharacterJumpHeight'); hum.props.MaxHealth = sprops.get('CharacterMaxHealth'); hum.props.Health = hum.props.MaxHealth; hum.props.UseJumpPower = sprops.get('UseJumpPower'); }
    link(hum, model); model.props.PrimaryPart = root;
    const hh = 2.5; const ct = { kind: 'player', model, humanoid: hum, parts, list, x: spPos.x, y: spPos.y - 3 + hh, z: spPos.z, vx: 0, vy: 0, vz: 0, hw: 0.9, hh, feetOff: 3, stepH: 1.5, yaw: Math.atan2(-scf.look.x, -scf.look.z), phase: 0, wasGrounded: false, grounded: false, dead: false, jumped: false, prevState: 18 };
    this.ctrls.push(ct); this.physics.addCharacter(ct); this.syncParts(ct, 0);
    player.props.Character = model; model.setParent(this.workspace);
    // StarterCharacterScripts
    const sps = this.dm.findChild('StarterPlayer'); const scs = sps && sps.findChild('StarterCharacterScripts'); if (scs) for (const c of scs.children) c.clone().setParent(model);
    if (this.running) { const pg = player.findChild('PlayerGui'); if (pg && this.respawnCount) { for (const c of pg.children.slice()) if (c.get && c.className === 'ScreenGui' && c.get('ResetOnSpawn')) c.destroy(); this.fillGui(player); } }
    this.respawnCount = (this.respawnCount || 0) + 1;
    player.fire('CharacterAdded', model); this.camYawReset = true;
    hum.fire('StateChanged', enumItem('HumanoidStateType', 18), enumItem('HumanoidStateType', 5));
    return model;
  }
  killHumanoid(h) {
    if (h.dead) return; h.dead = true; h.state = 15; h.fire('StateChanged', enumItem('HumanoidStateType', 8), enumItem('HumanoidStateType', 15)); h.fire('Died');
    const c = this.ctrls.find(x => x.humanoid === h); if (c) { c.dead = true; }
    if (c && c.kind === 'player') { const pl = this.localPlayer; this.after(this.players.get('RespawnTime') || 5, () => { if (this.running && pl.get('Character') === c.model) this.spawnCharacter(pl); }); }
  }
  syncParts(ct, dt) {
    const rootCF = new CFrame(ct.x, ct.y - ct.hh + ct.feetOff, ct.z, rotY(ct.yaw));
    const swing = ct.swingAmt || 0;
    for (const it of ct.list) {
      let rel = it.rel;
      if (it.swing && swing) { const a = Math.sin(ct.phase) * swing * it.swing; const pv = it.pivot; rel = new CFrame(pv[0], pv[1], pv[2], rotX(a)).mul(new CFrame(-pv[0], -pv[1], -pv[2])).mul(it.rel); }
      const cf = rootCF.mul(rel); it.inst.props.CFrame = cf; it.inst.changed('CFrame');
    }
  }
  stepController(ct, dt) {
    const h = ct.humanoid; if (!h || h.destroyed || !ct.model.parent) return;
    const speed = h.get('WalkSpeed'); let dx = 0, dz = 0;
    if (!ct.dead && !h.get('PlatformStand')) {
      if (ct.kind === 'player') {
        const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw), rx = -fz, rz = fx; const mi = h.moveInput;
        if (mi) { if (h.moveRelCam) { dx = fx * -mi.z + rx * mi.x; dz = fz * -mi.z + rz * mi.x; } else { dx = mi.x; dz = mi.z; } }
        else { dx = fx * this.input.moveY + rx * this.input.moveX; dz = fz * this.input.moveY + rz * this.input.moveX; }
      }
      if (h.moveTarget && !(dx || dz)) { const root = ct; const tx = h.moveTarget.x - root.x, tz = h.moveTarget.z - root.z; const d = Math.hypot(tx, tz); if (d < 1.2) { h.moveTarget = null; h.fire('MoveToFinished', true); } else { dx = tx / d; dz = tz / d; } }
    }
    const m = Math.hypot(dx, dz); if (m > 1) { dx /= m; dz /= m; }
    ct.vx = dx * speed; ct.vz = dz * speed; h.moveDir = new Vector3(m > 0.01 ? dx / Math.max(m, 1) : 0, 0, m > 0.01 ? dz / Math.max(m, 1) : 0);
    const wantJump = !ct.dead && ((ct.kind === 'player' && this.input.jump()) || h.jumpReq);
    if (wantJump && ct.grounded && !h.get('Sit')) { const jp = h.get('UseJumpPower') ? h.get('JumpPower') : Math.sqrt(2 * this.physics.gravity * h.get('JumpHeight')); ct.vy = jp; ct.jumped = true; ct.grounded = false; h.fire('Jumping', true); }
    h.jumpReq = false;
    this.physics.stepCharacter(ct, dt);
    if (ct.y - ct.hh < this.physics.fallenY) { h.props.Health = 0; this.onProp(h, 'Health'); }
    // rotação e animação
    if (m > 0.05 && h.get('AutoRotate') && !ct.dead) { const target = Math.atan2(-dx, -dz); let d = target - ct.yaw; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; ct.yaw += Math.max(-20 * dt, Math.min(20 * dt, d)); }
    const moving = ct.grounded && m > 0.05 && !ct.dead; ct.swingAmt = ct.grounded ? (moving ? 0.9 : 0) : 0.35; if (moving) ct.phase += dt * speed * 0.55; else if (!ct.grounded) ct.phase = Math.PI / 2;
    // estados
    const ns = ct.dead ? 15 : ct.grounded ? 8 : ct.vy > 0 ? 3 : 5; if (ns !== h.state) { const os = h.state === undefined ? 18 : h.state; h.state = ns; h.fire('StateChanged', enumItem('HumanoidStateType', os), enumItem('HumanoidStateType', ns)); if (ns === 5) h.fire('FreeFalling', true); if (os === 5 && ns === 8) h.fire('Landed', 0); }
    const rs = moving ? speed * m : 0; if (rs !== ct.lastRun) { ct.lastRun = rs; h.fire('Running', rs); }
    this.syncParts(ct, dt);
  }
  // ---- câmera
  updateCamera(dt) {
    const cam = this.camera; const ct = this.ctrls.find(c => c.kind === 'player'); const type = cam.getEnumName('CameraType');
    const [dx, dy] = this.input.consumeLook(); const z = this.input.consumeZoom();
    this.yaw -= dx * 0.0045; this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch + dy * 0.0045)); if (z) this.dist = Math.max(0.5, Math.min(60, this.dist * (1 + z * 0.0012)));
    if (this.camYawReset && ct) { this.yaw = ct.yaw; this.camYawReset = false; }
    if (type === 'Custom' && ct) {
      const fx = ct.x, fy = ct.y - ct.hh + ct.feetOff + 1.5, fz = ct.z; const first = this.dist < 1.1;
      const cp = Math.cos(this.pitch), dir = [Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp];
      let d = first ? 0.01 : this.dist;
      if (!first) { const h = this.physics.raycast([fx, fy, fz], dir.map(v => v * d), null, { skip: (i) => i.isCharPart || !i.get('CanCollide') || i.get('Transparency') > 0.9 }); if (h) d = Math.max(0.6, h.t - 0.3); }
      const eye = new Vector3(fx + dir[0] * d, fy + dir[1] * d, fz + dir[2] * d); const cf = cfLookAt(eye, new Vector3(fx, fy, fz), new Vector3(0, 1, 0));
      cam.props.CFrame = cf; cam.props.Focus = new CFrame(fx, fy, fz); for (const it of ct.list) if (it.inst.rend) { it.inst.rend.forceHide = first || it.inst === ct.parts.root; this.renderer.update(it.inst); }
    }
    this.camState = { cf: cam.get('CFrame'), fov: Math.max(1, Math.min(120, cam.get('FieldOfView'))) };
  }
  // ---- eventos de input de alto nível
  onInputEvent(kind, x, y) {
    if (!this.running) return;
    if (kind === 'click') {
      const ray = this.renderer.rayFromScreen(x / this.canvasW(), y / this.canvasH()); const hit = this.physics.raycast(ray.o, ray.d.map(v => v * 500), null, { skip: (i) => i.isCharPart });
      this.mouseObj.sigs.Button1Down.fire(); this.mouseObj.sigs.Button1Up.fire();
      if (hit) { const cd = this.clickDetectorOf(hit.inst); const ct = this.ctrls.find(c => c.kind === 'player'); if (cd && ct) { const d = Math.hypot(hit.pos[0] - ct.x, hit.pos[1] - ct.y, hit.pos[2] - ct.z); if (d <= cd.get('MaxActivationDistance') + 3) cd.fire('MouseClick', this.localPlayer); } }
    } else if (kind === 'interact') { const n = this.nearestDetector(); if (n) n.fire('MouseClick', this.localPlayer); }
  }
  clickDetectorOf(part) { for (let p = part; p && p !== this.workspace; p = p.parent) { const c = p.children.find(x => x.className === 'ClickDetector'); if (c) return c; } return null; }
  nearestDetector() {
    const ct = this.ctrls.find(c => c.kind === 'player'); if (!ct) return null; let best = null, bd = 1e9;
    for (const d of this.detectors || []) { if (!d.parent) continue; const part = d.parent.isA('BasePart') ? d.parent : d.parent.findChild('Part') || null; const cf = part && part.get('CFrame'); if (!cf) continue; const dist = Math.hypot(cf.x - ct.x, cf.y - ct.y, cf.z - ct.z); if (dist <= d.get('MaxActivationDistance') + 4 && dist < bd) { bd = dist; best = d; } }
    return best;
  }
  // ---- loop
  tick(dt) {
    if (!this.running) return; dt = Math.min(dt, 0.1); this.time += dt;
    if (!(this.frameNo++ % 30)) { this.detectors = this.workspace.descendants().filter(d => d.className === 'ClickDetector'); this.input.setInteract(!!this.nearestDetector(), 'Interagir'); }
    this.frameNo = this.frameNo || 1;
    const q = this.netQueue; this.netQueue = []; for (const f of q) { try { f(); } catch (e) { this.logError('net', String(e && e.message || e), 'error'); } }
    if (this.timers.length) { const due = this.timers.filter(t => t.at <= this.time); this.timers = this.timers.filter(t => t.at > this.time); for (const t of due) { try { t.fn(); } catch (e) { } } }
    this.physics.gravity = this.workspace.get('Gravity'); const rs = this.runService;
    rs.fire('Stepped', this.time, dt); rs.fire('PreSimulation', dt); rs.fire('PreAnimation', dt);
    this.acc += dt; let n = 0; const step = 1 / 60;
    while (this.acc >= step && n < 5) { for (const c of this.ctrls) this.stepController(c, step); this.physics.stepDynamics(step); this.acc -= step; n++; }
    if (n === 5) this.acc = 0;
    this.physics.updateTouches(this.ctrls);
    this.updateWelds();
    rs.fire('Heartbeat', dt); rs.fire('PostSimulation', dt);
    this.sVM.step(dt); this.cVM.step(dt);
    for (const t of this.tweens.slice()) t.update(dt);
    this.updateCamera(dt);
    rs.fire('PreRender', dt); rs.fire('RenderStepped', dt); for (const b of this.renderBinds) b.vm.spawn(b.fn, [dt]);
    this.camState = { cf: this.camera.get('CFrame'), fov: Math.max(1, Math.min(120, this.camera.get('FieldOfView'))) };
    this.env.gui && this.env.gui.sync();
  }
  updateWelds() {
    for (const w of this.welds) {
      if (!w.parent) continue; const p0 = w.get('Part0'), p1 = w.get('Part1'); if (!p0 || !p1 || w.get('Enabled') === false) continue;
      let rel; const cf0 = p0.get('CFrame'), cf1 = p1.get('CFrame');
      if (w.className === 'Weld') { rel = w.get('C0').mul(w.get('C1').inverse()); }
      else { if (!w.data.rel) { w.data.rel = cf0.inverse().mul(cf1); if (!p1.get('Anchored') && !p1.isCharPart) { p1.followed = true; if (p1.phys) this.physics.refresh(p1); } if (p0.get('Anchored') && p1.phys) { p1.staticAsm = true; this.physics.refresh(p1); } } rel = w.data.rel; }
      const t = cf0.mul(rel); if (Math.abs(t.x - cf1.x) + Math.abs(t.y - cf1.y) + Math.abs(t.z - cf1.z) > 1e-4 || t.r.some((v, i) => Math.abs(v - cf1.r[i]) > 1e-5)) { p1.props.CFrame = t; this.physics.refresh(p1); if (p1.rend) this.renderer.update(p1); }
    }
  }
  render(dtMs) {
    if (!this.camState) return; const atm = this.lighting.children.find(c => c.className === 'Atmosphere'); this.light = computeLighting(this.lighting, atm);
    this.renderer.render(this.camState, this.light, dtMs);
  }
}
