// ============================================================================
// ROBLOX OBJECT MAPPER — árvore bruta (importer) -> RInstance tipadas.
// Coleta estatísticas REAIS usadas pelo analisador de compatibilidade.
// ============================================================================
const UNSET = Symbol('unset');
function rawGeneric(raw) {
  switch (raw.t) {
    case 'Vector3': return new Vector3(raw.v.x, raw.v.y, raw.v.z); case 'Vector2': return new Vector2(raw.v.x, raw.v.y);
    case 'Color3': return new Color3(raw.v.r, raw.v.g, raw.v.b); case 'UDim2': return new UDim2(raw.v.xs, raw.v.xo, raw.v.ys, raw.v.yo); case 'UDim': return new UDim(raw.v.s, raw.v.o);
    case 'CFrame': return CFrame.fromMatrix(raw.v.pos, raw.v.rot);
    case 'string': case 'Content': return raw.v; case 'bool': return raw.v;
    case 'int': case 'int64': case 'float': case 'double': case 'token': return raw.v;
    case 'BrickColor': return brickFromNumber(raw.v); case 'NumberRange': return new NumberRange(raw.v.min, raw.v.max);
  }
  return UNSET;
}
function rawTyped(raw, type) {
  const t = raw.t;
  switch (type) {
    case 'string': case 'Content': return (t === 'string' || t === 'Content') ? raw.v : UNSET;
    case 'number': return (t === 'int' || t === 'float' || t === 'double' || t === 'int64' || t === 'token') ? raw.v : UNSET;
    case 'bool': return t === 'bool' ? raw.v : UNSET;
    case 'Vector3': case 'Vector2': case 'Color3': case 'UDim2': case 'UDim': case 'CFrame': return t === type ? rawGeneric(raw) : UNSET;
    case 'BrickColor': return t === 'BrickColor' ? brickFromNumber(raw.v) : UNSET;
    case 'any': return rawGeneric(raw);
  }
  if (type.startsWith('enum:')) return t === 'token' || t === 'int' ? raw.v : UNSET;
  return UNSET;
}
const ASSET_RE = /^(rbxassetid:\/\/|rbxasset:\/\/|rbxthumb:\/\/|https?:\/\/|data:|http:\/\/www\.roblox\.com\/asset)/i;
const ASSET_PROPS = new Set(['MeshId', 'TextureID', 'TextureId', 'Texture', 'SoundId', 'Image', 'SkyboxBk', 'SkyboxDn', 'SkyboxFt', 'SkyboxLf', 'SkyboxRt', 'SkyboxUp', 'ColorMap', 'NormalMap', 'AnimationId', 'ShirtTemplate', 'PantsTemplate', 'GraphicTemplate', 'LinkedSource']);

function mapProject(tree, dm) {
  const byRef = new Map(), pending = []; const rep = {
    total: 0, classes: new Map(), unknownClasses: new Map(), ignoredProps: new Map(), unknownPropTypes: tree.unknownPropTypes || {}, scripts: [], assets: [], assetSeen: new Set(),
    status: { full: 0, partial: 0, stored: 0, unknown: 0 }, partials: new Map(), parts: { total: 0, exact: 0, approx: 0, byClass: new Map() }, anim: 0, warnings: tree.warnings || [],
  };
  const build = (node, parent) => {
    const inst = new RInstance(node.class); rep.total++;
    rep.classes.set(node.class, (rep.classes.get(node.class) || 0) + 1);
    const cls = inst.cls;
    if (!cls) { rep.status.unknown++; rep.unknownClasses.set(node.class, (rep.unknownClasses.get(node.class) || 0) + 1); }
    else { rep.status[cls.status]++; if (cls.status !== 'full') { const k = node.class; const e = rep.partials.get(k) || { n: 0, status: cls.status, note: cls.note }; e.n++; rep.partials.set(k, e); } }
    if (cls && classIsA(cls, 'BasePart')) {
      rep.parts.total++; const shape = node.class === 'Part' || node.class === 'SpawnLocation' ? (node.props.shape ? 'Block' : 'Block') : node.class;
      let exact = node.class === 'WedgePart' || ((node.class === 'Part' || node.class === 'SpawnLocation') && !(node.props.shape && node.props.shape.v !== 1));
      if (exact) rep.parts.exact++; else { rep.parts.approx++; const k = node.class + (node.class === 'Part' && node.props.shape ? ':' + ['Ball', 'Block', 'Cylinder'][node.props.shape.v] : ''); rep.parts.byClass.set(k, (rep.parts.byClass.get(k) || 0) + 1); }
    }
    if (/^(Animation|Animator|AnimationController|Motor6D|KeyframeSequence)$/.test(node.class)) rep.anim++;
    for (const name in node.props) {
      const raw = node.props[name]; let pname = name;
      if (name === 'size') pname = 'Size'; else if (name === 'Color3uint8') pname = 'Color'; else if (name === 'BrickColor' && cls && classIsA(cls, 'BasePart')) continue;
      if (raw.t === 'Ref') { if (raw.v !== 'null' && raw.v !== '') pending.push([inst, pname, raw.v]); continue; }
      if (raw.t === 'nil') continue;
      if ((raw.t === 'Content' || raw.t === 'string') && typeof raw.v === 'string' && raw.v && ASSET_RE.test(raw.v) && (ASSET_PROPS.has(pname) || raw.t === 'Content')) {
        const key = node.class + '.' + pname + '|' + raw.v; if (!rep.assetSeen.has(key)) { rep.assetSeen.add(key); rep.assets.push({ cls: node.class, prop: pname, url: raw.v, name: node.props.Name ? node.props.Name.v : node.class }); }
      }
      const m = cls ? resolveMember(cls, pname) : null;
      if (m && m.kind === 'prop') { const v = rawTyped(raw, m.def[0]); if (v === UNSET) { ign(rep, node.class, pname); } else if (pname === 'Source') inst.props.Source = v; else inst.props[pname] = v; }
      else if (m && m.kind === 'get' && m.set) { try { const v = rawGeneric(raw); if (v !== UNSET) m.set(inst, v); else ign(rep, node.class, pname); } catch (e) { ign(rep, node.class, pname); } }
      else if (!cls || inheritsLoose(cls)) { const v = rawGeneric(raw); if (v !== UNSET) inst.props[pname] = v; else ign(rep, node.class, pname); }
      else if (pname === 'Name') inst.props.Name = raw.v;
      else ign(rep, node.class, pname);
    }
    if (node.ref) byRef.set(node.ref, inst);
    if (parent) { inst.parent = parent; parent.children.push(inst); }
    if (cls && classIsA(cls, 'LuaSourceContainer')) rep.scripts.push(inst);
    for (const ch of node.children) build(ch, inst);
    return inst;
  };
  for (const r of tree.roots) build(r, dm);
  for (const [inst, pname, ref] of pending) { const t = byRef.get(ref); if (!t) continue; const m = inst.cls && resolveMember(inst.cls, pname); if (m && m.kind === 'prop' && m.def[0] !== 'Ref' && m.def[0] !== 'any') continue; inst.props[pname] = t; }
  rep.byRef = byRef;
  // contadores de assets
  rep.assetStats = { total: rep.assets.length, loaded: rep.assets.filter(a => /^data:/i.test(a.url)).length };
  return rep;
}
function ign(rep, cn, p) { const k = cn + '.' + p; rep.ignoredProps.set(k, (rep.ignoredProps.get(k) || 0) + 1); }
