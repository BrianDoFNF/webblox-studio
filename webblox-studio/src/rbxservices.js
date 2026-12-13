// ============================================================================
// ROBLOX API — serviços, GUI, Tween, rede simulada, require, globais do Lua
// ============================================================================
const SERVER_ONLY = new Set(['ServerStorage', 'ServerScriptService']);
const roleOf = () => (VM.current && VM.current.role) || 'server';
const noop = () => undefined;

// ---- classes de serviço
for (const n of ['ReplicatedStorage', 'ServerStorage', 'ServerScriptService', 'StarterGui', 'StarterPack', 'ReplicatedFirst', 'StarterPlayerScripts', 'StarterCharacterScripts', 'PlayerScripts', 'Backpack'])
  defClass(n, 'Instance', 'full', { noCreate: n !== 'Backpack' });
defClass('PlayerGui', 'Instance', 'full', { noCreate: true });
defClass('StarterPlayer', 'Instance', 'full', { noCreate: true, props: { CameraMaxZoomDistance: P.num(128), CameraMinZoomDistance: P.num(0.5), CharacterWalkSpeed: P.num(16), CharacterJumpPower: P.num(50), CharacterJumpHeight: P.num(7.2), CharacterMaxHealth: P.num(100), EnableMouseLockOption: P.bool(true), HealthDisplayDistance: P.num(100), NameDisplayDistance: P.num(100), LoadCharacterAppearance: P.bool(true), AutoJumpEnabled: P.bool(false), UseJumpPower: P.bool(true) } });
defClass('Players', 'Instance', 'full', {
  noCreate: true, props: { RespawnTime: P.num(5), CharacterAutoLoads: P.bool(true), MaxPlayers: P.num(1), LocalPlayer: P.ref() }, events: ['PlayerAdded', 'PlayerRemoving'],
  get: { LocalPlayer: () => roleOf() === 'client' ? WORLD.game.localPlayer : undefined, NumPlayers: () => 1 },
  methods: {
    GetPlayers: () => { const t = VM.current.newTable(); if (WORLD.game.localPlayer) t.set(1, WORLD.game.localPlayer); return t; },
    GetPlayerFromCharacter: (s, c) => (WORLD.game.localPlayer && WORLD.game.localPlayer.get('Character') === c) ? WORLD.game.localPlayer : undefined,
    GetPlayerByUserId: (s, id) => WORLD.game.localPlayer && WORLD.game.localPlayer.props.UserId === id ? WORLD.game.localPlayer : undefined,
    GetUserIdFromNameAsync: () => 1, GetNameFromUserIdAsync: () => 'Player1',
  },
});
defClass('Player', 'Instance', 'full', {
  props: { UserId: P.num(1), DisplayName: P.str('Player1'), Character: P.ref(), CharacterAutoLoads: P.bool(true), AccountAge: P.num(1000), Neutral: P.bool(true), Team: P.ref(), RespawnTime: P.num(5), CameraMode: ['any', undefined] },
  events: ['CharacterAdded', 'CharacterRemoving', 'Chatted', 'CharacterAppearanceLoaded'],
  get: { PlayerGui: (s) => s.findChild('PlayerGui'), Backpack: (s) => s.findChild('Backpack'), PlayerScripts: (s) => s.findChild('PlayerScripts'), MembershipType: () => 0 },
  methods: {
    LoadCharacter: (s) => { WORLD.game.spawnCharacter(s); }, Kick: (s, m) => { WORLD.game.kick(m); }, GetMouse: (s) => WORLD.game.input.mouseObj,
    DistanceFromCharacter: (s, v) => { const c = s.get('Character'); const r = c && c.findChild('HumanoidRootPart'); if (!r) return 0; const p = r.get('CFrame'); return Math.hypot(p.x - v.x, p.y - v.y, p.z - v.z); },
    GetRankInGroup: () => 0, IsInGroup: () => false, ClearCharacterAppearance: noop, HasAppearanceLoaded: () => true, IsFriendsWith: () => false,
  },
});
defClass('RunService', 'Instance', 'full', {
  noCreate: true, events: ['Heartbeat', 'Stepped', 'RenderStepped', 'PreRender', 'PreSimulation', 'PostSimulation', 'PreAnimation'],
  methods: {
    IsServer: () => roleOf() === 'server', IsClient: () => roleOf() === 'client', IsStudio: () => false, IsRunning: () => true, IsRunMode: () => true, IsEdit: () => false,
    BindToRenderStep: (s, name, prio, fn) => { if (roleOf() !== 'client') throw posErr('BindToRenderStep só pode ser usado no cliente'); WORLD.game.renderBinds.push({ name, prio, fn, vm: VM.current }); WORLD.game.renderBinds.sort((a, b) => a.prio - b.prio); },
    UnbindFromRenderStep: (s, name) => { WORLD.game.renderBinds = WORLD.game.renderBinds.filter(b => b.name !== name); },
  },
});
defClass('UserInputService', 'Instance', 'full', {
  noCreate: true, events: ['InputBegan', 'InputEnded', 'InputChanged', 'TouchStarted', 'TouchEnded', 'TouchMoved', 'TouchTap', 'JumpRequest', 'LastInputTypeChanged', 'WindowFocused', 'WindowFocusReleased'],
  props: { MouseBehavior: P.en('MouseBehavior', 'Default'), MouseIconEnabled: P.bool(true), MouseDeltaSensitivity: P.num(1) },
  get: { TouchEnabled: () => WORLD.game.input.isTouch, MouseEnabled: () => !WORLD.game.input.isTouch, KeyboardEnabled: () => !WORLD.game.input.isTouch, GamepadEnabled: () => false, GyroscopeEnabled: () => false, AccelerometerEnabled: () => false, VREnabled: () => false },
  methods: {
    IsKeyDown: (s, k) => WORLD.game.input.isKeyDown(k), GetMouseLocation: () => WORLD.game.input.mousePos(), GetMouseDelta: () => WORLD.game.input.consumeDelta(),
    IsMouseButtonPressed: (s, b) => WORLD.game.input.isMouseDown(b), GetKeysPressed: () => { const t = VM.current.newTable(); WORLD.game.input.pressedKeyItems().forEach((k, i) => t.set(i + 1, k)); return t; },
    GetLastInputType: () => enumItem('UserInputType', WORLD.game.input.isTouch ? 7 : 8), GetFocusedTextBox: () => undefined, GetGamepadConnected: () => false, GetConnectedGamepads: () => VM.current.newTable(),
  },
});
defClass('ContextActionService', 'Instance', 'partial', {
  noCreate: true, note: 'apenas teclado/toque simples',
  methods: {
    BindAction: (s, name, fn, touch, ...keys) => { WORLD.game.input.bindAction(name, fn, VM.current, keys, touch); }, UnbindAction: (s, name) => WORLD.game.input.unbindAction(name),
    BindActionAtPriority: (s, name, fn, touch, prio, ...keys) => { WORLD.game.input.bindAction(name, fn, VM.current, keys, touch); }, SetTitle: noop, SetPosition: noop, GetAllBoundActionInfo: () => VM.current.newTable(),
  },
});
defClass('TweenService', 'Instance', 'full', {
  noCreate: true, methods: {
    Create: (s, inst, info, goals) => WORLD.game.makeTween(inst, info, goals),
    GetValue: (s, a, st, d) => ease(st.name, d.name, a),
  },
});
defClass('CollectionService', 'Instance', 'full', {
  noCreate: true, methods: {
    AddTag: (s, i, t) => i.methods_addTag ? 0 : CLASSES.get('Instance').methods.AddTag(i, t), RemoveTag: (s, i, t) => CLASSES.get('Instance').methods.RemoveTag(i, t), HasTag: (s, i, t) => !!(i.tags && i.tags.has(t)),
    GetTagged: (s, t) => { const r = VM.current.newTable(); let k = 1; const set = WORLD.game.tagged.get(t); if (set) for (const i of set) r.set(k++, i); return r; },
    GetTags: (s, i) => CLASSES.get('Instance').methods.GetTags(i),
    GetInstanceAddedSignal: (s, t) => WORLD.game.tagSignal('add', t), GetInstanceRemovedSignal: (s, t) => WORLD.game.tagSignal('rem', t),
  },
});
defClass('Debris', 'Instance', 'full', { noCreate: true, props: { MaxItems: P.num(1000) }, methods: { AddItem: (s, inst, t) => { const vm = VM.current; vm.after(t === undefined ? 10 : t, () => { try { inst.destroy(); } catch (e) {} }); } } });
defClass('HttpService', 'Instance', 'partial', {
  noCreate: true, note: 'sem requisições de rede: só GenerateGUID/JSONEncode/JSONDecode', props: { HttpEnabled: P.bool(false) },
  methods: {
    GenerateGUID: (s, wrap) => { const g = ([1e7] + -1e3 + -4e3 + -8e3 + -1e11).replace(/[018]/g, c => (c ^ Math.random() * 16 >> c / 4).toString(16)).toUpperCase(); return wrap === false ? g : '{' + g + '}'; },
    JSONEncode: (s, v) => JSON.stringify(luaToJs(v)), JSONDecode: (s, str) => { try { return jsToLua(JSON.parse(str)); } catch (e) { throw posErr("Can't parse JSON"); } },
    GetAsync: () => { throw posErr('HttpService: requisições HTTP são bloqueadas pelo sandbox do WebBlox'); }, PostAsync: () => { throw posErr('HttpService: requisições HTTP são bloqueadas pelo sandbox do WebBlox'); }, RequestAsync: () => { throw posErr('HttpService: requisições HTTP são bloqueadas pelo sandbox do WebBlox'); },
    UrlEncode: (s, str) => encodeURIComponent(str),
  },
});
function luaToJs(v, depth = 0) {
  if (depth > 50) throw posErr('JSONEncode: profundidade excessiva');
  if (v instanceof LuaTable) { if (v.hash === null || v.hash.size === 0) return v.arr.map(x => luaToJs(x, depth + 1)); const o = {}; for (const [k, x] of v.entries()) o[String(k)] = luaToJs(x, depth + 1); return o; }
  if (typeof v === 'function' || v instanceof LuaFunction) throw posErr("Can't convert function to JSON");
  return v === undefined ? null : (typeof v === 'object' ? String(v.$tostring ? v.$tostring() : null) : v);
}
function jsToLua(v) { const vm = VM.current; if (Array.isArray(v)) { const t = vm.newTable(); v.forEach((x, i) => t.set(i + 1, jsToLua(x))); return t; } if (v && typeof v === 'object') { const t = vm.newTable(); for (const k in v) t.set(k, jsToLua(v[k])); return t; } return v === null ? undefined : v; }
// DataModel
defClass('GlobalDataModel', 'DataModel', 'full', {
  noCreate: true, get: { Workspace: () => WORLD.game.workspace, GameId: () => 0, PlaceId: () => 0, CreatorId: () => 0 },
  methods: {
    GetService: (s, n) => WORLD.game.getService(n), FindService: (s, n) => { try { return WORLD.game.getService(n); } catch (e) { return undefined; } },
    IsLoaded: () => true, BindToClose: noop,
  },
});
CLASSES.get('DataModel').methods = CLASSES.get('GlobalDataModel').methods; CLASSES.get('DataModel').getters = CLASSES.get('GlobalDataModel').getters;
CLASSES.get('DataModel').events.add('Close'); CLASSES.get('DataModel').events.add('Loaded');

// ---- easing
const bounceOut = (t) => { const n1 = 7.5625, d1 = 2.75; if (t < 1 / d1) return n1 * t * t; if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75; if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375; return n1 * (t -= 2.625 / d1) * t + 0.984375; };
const EASE_IN = {
  Linear: t => t, Sine: t => 1 - Math.cos(t * Math.PI / 2), Quad: t => t * t, Cubic: t => t * t * t, Quart: t => t ** 4, Quint: t => t ** 5,
  Exponential: t => t === 0 ? 0 : Math.pow(2, 10 * t - 10), Circular: t => 1 - Math.sqrt(1 - t * t), Back: t => 2.70158 * t * t * t - 1.70158 * t * t,
  Bounce: t => 1 - bounceOut(1 - t), Elastic: t => t === 0 ? 0 : t === 1 ? 1 : -Math.pow(2, 10 * t - 10) * Math.sin((t * 10 - 10.75) * (2 * Math.PI) / 3),
};
function ease(style, dir, a) {
  a = Math.max(0, Math.min(1, a)); const f = EASE_IN[style] || EASE_IN.Linear;
  if (dir === 'In') return f(a); if (dir === 'Out') return 1 - f(1 - a);
  return a < 0.5 ? f(a * 2) / 2 : 1 - f(2 - a * 2) / 2;
}
function lerpValue(a, b, t) {
  if (typeof a === 'number') return a + (b - a) * t;
  if (a instanceof Vector3) return new Vector3(lerp(a.x, b.x, t), lerp(a.y, b.y, t), lerp(a.z, b.z, t));
  if (a instanceof Vector2) return new Vector2(lerp(a.x, b.x, t), lerp(a.y, b.y, t));
  if (a instanceof Color3) return new Color3(lerp(a.r, b.r, t), lerp(a.g, b.g, t), lerp(a.b, b.b, t));
  if (a instanceof CFrame) return a.lerp(b, t);
  if (a instanceof UDim2) return U2M.Lerp(a, b, t);
  return t >= 1 ? b : a;
}
class TweenObj {
  constructor(game, inst, info, goals) { this.game = game; this.inst = inst; this.info = info; this.goals = goals; this.state = 'Begin'; this.elapsed = 0; this.dir = 1; this.reps = 0; this.completed = new LuaSignal('Tween.Completed'); this.from = null; }
  $index(k) {
    switch (k) {
      case 'Play': return (s) => s.play(); case 'Pause': return (s) => { if (s.state === 'Playing' || s.state === 'Delayed') s.setState('Paused'); }; case 'Cancel': return (s) => s.cancel(); case 'Destroy': return (s) => s.cancel();
      case 'Completed': return this.completed; case 'PlaybackState': return enumItem('PlaybackState', ENUMS.PlaybackState.byName.get(this.state).value);
      case 'Instance': return this.inst; case 'TweenInfo': return this.info;
    }
    throw badMember(k, 'Tween');
  }
  setState(st) { this.state = st; }
  play() {
    if (this.state === 'Playing') return;
    if (this.state !== 'Paused') { this.elapsed = 0; this.dir = 1; this.reps = 0; this.from = new Map(); for (const [k] of this.goals) this.from.set(k, this.inst.$index(k)); }
    this.state = this.info.delay > 0 && this.elapsed === 0 ? 'Delayed' : 'Playing'; if (!this.game.tweens.includes(this)) this.game.tweens.push(this);
  }
  cancel() { if (this.state === 'Playing' || this.state === 'Paused' || this.state === 'Delayed') { this.state = 'Cancelled'; this.completed.fire(enumItem('PlaybackState', 5)); } this.game.tweens = this.game.tweens.filter(t => t !== this); }
  update(dt) {
    if (this.state === 'Paused' || this.state === 'Cancelled' || this.state === 'Completed') return;
    this.elapsed += dt; const info = this.info;
    if (this.state === 'Delayed') { if (this.elapsed < info.delay) return; this.elapsed -= info.delay; this.state = 'Playing'; }
    const dur = Math.max(info.time, 1e-6); let a = this.elapsed / dur; let finished = false;
    if (a >= 1) {
      if (info.rep === -1 || this.reps < info.rep) { this.reps++; this.elapsed -= dur; a = Math.min(this.elapsed / dur, 1); if (info.rev) this.dir *= -1; }
      else { a = 1; finished = true; }
    }
    const eased = ease(info.style.name, info.dir.name, this.dir === 1 ? a : 1 - a);
    for (const [k, to] of this.goals) { try { this.inst.$newindex(k, lerpValue(this.from.get(k), to, eased)); } catch (e) { this.cancel(); return; } }
    if (finished) { this.state = 'Completed'; this.game.tweens = this.game.tweens.filter(t => t !== this); this.completed.fire(enumItem('PlaybackState', 4)); }
  }
}
TweenObj.prototype.$type = 'Tween';

// ---- GUI
const guiBase = { Position: P.u2(0, 0, 0, 0), Size: P.u2(0, 100, 0, 100), AnchorPoint: ['Vector2', new Vector2(0, 0)], BackgroundColor3: P.c3(0.64, 0.64, 0.64), BackgroundTransparency: P.num(0), BorderSizePixel: P.num(1), BorderColor3: P.c3(0.1, 0.1, 0.1), Visible: P.bool(true), ZIndex: P.num(1), Rotation: P.num(0), LayoutOrder: P.num(0), ClipsDescendants: P.bool(false), Active: P.bool(false), AutomaticSize: P.en('AutomaticSize', 'None'), SizeConstraint: P.en('SizeConstraint', 'RelativeXY'), Selectable: P.bool(false) };
const textProps = { Text: P.str(''), TextColor3: P.c3(0.1, 0.1, 0.1), TextSize: P.num(14), TextTransparency: P.num(0), TextScaled: P.bool(false), TextWrapped: P.bool(false), TextXAlignment: P.en('TextXAlignment', 'Center'), TextYAlignment: P.en('TextYAlignment', 'Center'), Font: P.en('Font', 'SourceSans'), RichText: P.bool(false), TextStrokeTransparency: P.num(1), TextStrokeColor3: P.c3(0, 0, 0), LineHeight: P.num(1), FontFace: ['any', undefined], MaxVisibleGraphemes: P.num(-1), TextTruncate: ['any', undefined], TextDirection: ['any', undefined] };
const absGet = { AbsoluteSize: (s) => WORLD.gui ? WORLD.gui.absSize(s) : new Vector2(), AbsolutePosition: (s) => WORLD.gui ? WORLD.gui.absPos(s) : new Vector2() };
defClass('LayerCollector', 'Instance', 'full');
defClass('ScreenGui', 'LayerCollector', 'full', { props: { Enabled: P.bool(true), ResetOnSpawn: P.bool(true), DisplayOrder: P.num(0), IgnoreGuiInset: P.bool(false), ZIndexBehavior: ['any', undefined] }, get: { AbsoluteSize: () => WORLD.viewport ? WORLD.viewport() : new Vector2(1280, 720) } });
defClass('GuiObject', 'Instance', 'full', { props: guiBase, get: absGet, events: ['InputBegan', 'InputEnded', 'InputChanged', 'MouseEnter', 'MouseLeave', 'MouseMoved'], methods: { TweenPosition: (s, p) => { s.$newindex('Position', p); return true; }, TweenSize: (s, p) => { s.$newindex('Size', p); return true; }, TweenSizeAndPosition: (s, sz, p) => { s.$newindex('Size', sz); s.$newindex('Position', p); return true; } } });
defClass('Frame', 'GuiObject', 'full'); defClass('CanvasGroup', 'Frame', 'partial', { note: 'GroupTransparency ignorado' });
defClass('TextLabel', 'GuiObject', 'full', { props: textProps });
defClass('GuiButton', 'GuiObject', 'full', { events: ['MouseButton1Click', 'MouseButton1Down', 'MouseButton1Up', 'MouseButton2Click', 'Activated', 'TouchTap'], props: { AutoButtonColor: P.bool(true), Modal: P.bool(false) } });
defClass('TextButton', 'GuiButton', 'full', { props: textProps });
defClass('ImageLabel', 'GuiObject', 'partial', { note: 'imagens do Roblox (assets) não são carregadas: desenhado como caixa colorida', props: { Image: ['Content', ''], ImageColor3: P.c3(1, 1, 1), ImageTransparency: P.num(0), ScaleType: P.en('ScaleType', 'Stretch'), ResampleMode: ['any', undefined] } });
defClass('ImageButton', 'GuiButton', 'partial', { note: 'imagens do Roblox (assets) não são carregadas', props: { Image: ['Content', ''], ImageColor3: P.c3(1, 1, 1), ImageTransparency: P.num(0), ScaleType: P.en('ScaleType', 'Stretch') } });
defClass('TextBox', 'GuiObject', 'partial', { note: 'campo de texto HTML simples', props: Object.assign({ PlaceholderText: P.str(''), ClearTextOnFocus: P.bool(true), MultiLine: P.bool(false), TextEditable: P.bool(true) }, textProps), events: ['FocusLost', 'Focused', 'ReturnPressedFromOnScreenKeyboard'], get: { }, methods: { CaptureFocus: (s) => { s.fire('Focused'); }, ReleaseFocus: noop, IsFocused: () => false } });
defClass('ScrollingFrame', 'Frame', 'partial', { note: 'rolagem por CSS; CanvasPosition não sincronizado', props: { CanvasSize: P.u2(0, 0, 2, 0), ScrollBarThickness: P.num(12), ScrollingEnabled: P.bool(true), CanvasPosition: ['Vector2', new Vector2()] } });
defClass('UIComponent', 'Instance', 'full');
defClass('UICorner', 'UIComponent', 'full', { props: { CornerRadius: ['UDim', new UDim(0, 8)] } });
defClass('UIListLayout', 'UIComponent', 'partial', { note: 'via CSS flex (sem SortOrder.Custom avançado)', props: { FillDirection: P.en('FillDirection', 'Vertical'), Padding: ['UDim', new UDim()], HorizontalAlignment: P.en('HorizontalAlignment', 'Left'), VerticalAlignment: P.en('VerticalAlignment', 'Top'), SortOrder: P.en('SortOrder', 'Name') } });
defClass('UIPadding', 'UIComponent', 'full', { props: { PaddingTop: ['UDim', new UDim()], PaddingBottom: ['UDim', new UDim()], PaddingLeft: ['UDim', new UDim()], PaddingRight: ['UDim', new UDim()] } });
defClass('UIStroke', 'UIComponent', 'full', { props: { Color: P.c3(0, 0, 0), Thickness: P.num(1), Transparency: P.num(0), Enabled: P.bool(true) } });
defClass('UIScale', 'UIComponent', 'full', { props: { Scale: P.num(1) } });
for (const n of ['UIGradient', 'UIAspectRatioConstraint', 'UISizeConstraint', 'UIGridLayout', 'UITextSizeConstraint', 'BillboardGui', 'SurfaceGui', 'ViewportFrame']) defClass(n, 'Instance', 'stored', { note: 'não renderizado' });

// ---- Mouse / InputObject (userdata usados pelo Lua)
class InputObject {
  constructor(keyCode, type, state, pos, delta) { this.kc = keyCode; this.ty = type; this.st = state; this.pos = pos || new Vector3(); this.delta = delta || new Vector3(); }
  $index(k) { switch (k) { case 'KeyCode': return this.kc; case 'UserInputType': return this.ty; case 'UserInputState': return this.st; case 'Position': return this.pos; case 'Delta': return this.delta; case 'IsModifierKeyDown': return () => false; } throw badMember(k, 'InputObject'); }
}
InputObject.prototype.$type = 'InputObject';

// ---- rede simulada (cliente <-> servidor)
function netClone(v, d = 0) {
  if (v instanceof LuaTable) { if (d > 20) return undefined; const t = VM.current.newTable(); for (const [k, x] of v.entries()) t.set(typeof k === 'object' ? k : k, netClone(x, d + 1)); return t; }
  if (typeof v === 'function' || v instanceof LuaFunction) return undefined; return v;
}
WORLD.net = {
  fireServer(r, a) { const g = WORLD.game; const args = a.map(x => netClone(x)); g.netQueue.push(() => r.fire('OnServerEvent', g.localPlayer, ...args)); },
  fireClient(r, p, a) { const g = WORLD.game; const args = a.map(x => netClone(x)); g.netQueue.push(() => r.fire('OnClientEvent', ...args)); },
  fireAll(r, a) { this.fireClient(r, null, a); },
  invokeServer: (r, a) => (function* () {
    const d = r.data; if (!d || !d.onServer) throw posErr('RemoteFunction.OnServerInvoke não foi definido no servidor'); const cvm = VM.current, svm = d.serverVM, g = WORLD.game;
    const args = a.map(x => netClone(x));
    return yield { block: (th) => { g.netQueue.push(() => { svm.spawn(new LuaThread(function* () { try { const res = yield* svm.call(d.onServer, [g.localPlayer, ...args]); cvm.wakeThread(th, res.map(x => netClone(x))); } catch (e) { svm.onError(String(svm.errValue(e)), 'error'); cvm.wakeThread(th, [undefined]); } }), []); }); } };
  })(),
  invokeClient: (r, p, a) => (function* () {
    const d = r.data; if (!d || !d.onClient) throw posErr('RemoteFunction.OnClientInvoke não foi definido no cliente'); const svm = VM.current, cvm = d.clientVM, g = WORLD.game; const args = a.map(x => netClone(x));
    return yield { block: (th) => { g.netQueue.push(() => { cvm.spawn(new LuaThread(function* () { try { const res = yield* cvm.call(d.onClient, args); svm.wakeThread(th, res); } catch (e) { svm.wakeThread(th, [undefined]); } }), []); }); } };
  })(),
};

// ---- instalação das globais Roblox em um VM
function newInstance(cn) {
  const i = new RInstance(cn);
  if (cn === 'SpawnLocation') { i.props.Size = new Vector3(6, 1, 6); i.props.Anchored = true; }
  if (cn === 'Humanoid') i.props.DisplayName = '';
  return i;
}
function installRoblox(vm, game, role) {
  vm.role = role; const G = vm.globals; installTypes(vm);
  G.set('game', game.dm); G.set('workspace', game.workspace); G.set('Workspace', game.workspace);
  const IN = vm.newTable(); G.set('Instance', IN);
  IN.set('new', (cn, parent) => {
    if (typeof cn !== 'string') throw posErr('Instance.new: nome de classe deve ser string');
    const cls = CLASSES.get(cn); if (cls && cls.noCreate) throw posErr('Unable to create an Instance of type "' + cn + '"');
    const i = newInstance(cn); if (!cls) i.warnUnknown(); if (parent !== undefined) i.setParent(parent); return i;
  });
  G.set('shared', game.shared[role] || (game.shared[role] = vm.newTable()));
  G.set('settings', () => { const t = vm.newTable(); return t; });
  vm.requireCache = new Map();
  G.set('require', function* (m) {
    if (!(m instanceof RInstance) || !m.isA('ModuleScript')) throw posErr('require: apenas ModuleScripts em instâncias são suportados (ids de assets do Roblox não podem ser carregados)');
    const c = vm.requireCache.get(m);
    if (c) { if (c.loading) throw posErr('Requested module was required recursively'); if (c.err) throw new LuaError(c.err); return c.vals; }
    const ent = { loading: true, vals: [] }; vm.requireCache.set(m, ent);
    try {
      const fn = game.loadScript(vm, m); const r = yield* vm.call(fn, []);
      if (r.length === 0 || r[0] === undefined) throw posErr('Module code did not return exactly one value'); ent.vals = [r[0]];
    } catch (e) { ent.err = e instanceof LuaError ? e.value : 'erro ao carregar módulo ' + m.props.Name; ent.loading = false; throw e; }
    ent.loading = false; return ent.vals;
  });
  G.set('loadstring', () => { throw posErr('loadstring está desabilitado por segurança no WebBlox'); });
  G.set('getfenv', () => { throw posErr('getfenv está desabilitado por segurança no WebBlox'); }); G.set('setfenv', () => { throw posErr('setfenv está desabilitado por segurança no WebBlox'); });
}
