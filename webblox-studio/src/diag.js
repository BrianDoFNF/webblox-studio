// ============================================================================
// DIAGNOSTICS — análise estática REAL. Todos os números vêm do projeto
// importado; nada é fixo ou inventado. A análise de scripts é por AST e NÃO
// garante comportamento em tempo de execução (isso aparece no console).
// ============================================================================
const KNOWN_GLOBALS = (() => { const vm = new VM(); installStdlib(vm); installTypes(vm); const s = new Set(['game', 'workspace', 'Workspace', 'script', 'Instance', 'shared', 'settings', 'require', 'loadstring', 'getfenv', 'setfenv', 'RaycastParams', 'OverlapParams', 'Region3', 'Vector3int16', 'Rect', 'NumberSequence', 'ColorSequence', 'PhysicalProperties', 'Font', 'CatalogSearchParams', 'DateTime', 'Axes', 'Faces', 'Vector2int16', 'UserSettings', 'plugin', 'warn', 'version', 'stats', 'typeof', 'utf8', 'buffer', 'Content']); for (const [k] of vm.globals.entries()) s.add(k); return s; })();
const UNIMPL_GLOBALS = new Set(['Region3', 'Vector3int16', 'Rect', 'NumberSequence', 'ColorSequence', 'PhysicalProperties', 'Font', 'CatalogSearchParams', 'DateTime', 'Axes', 'Faces', 'Vector2int16', 'UserSettings', 'plugin', 'version', 'stats', 'buffer', 'Content', 'OverlapParams']);
const BLOCKED_GLOBALS = { loadstring: 'desabilitado por segurança (execução de código dinâmico)', getfenv: 'desabilitado por segurança', setfenv: 'desabilitado por segurança' };
const METHOD_NOTES = {
  LoadAnimation: ['warn', 'animações do Roblox (assets) não são reproduzidas — AnimationTrack é um stub'], GetAsync: ['error', 'HttpService/DataStore: rede/persistência indisponível no WebBlox'], PostAsync: ['error', 'HttpService: rede indisponível'], RequestAsync: ['error', 'HttpService: rede indisponível'],
  SetAsync: ['error', 'DataStore não implementado'], UpdateAsync: ['error', 'DataStore não implementado'], IncrementAsync: ['error', 'DataStore não implementado'], GetDataStore: ['error', 'DataStoreService não implementado'], TeleportAsync: ['error', 'TeleportService não implementado'],
  PromptPurchase: ['error', 'MarketplaceService não implementado'], UserOwnsGamePassAsync: ['error', 'MarketplaceService não implementado'], FindPartOnRay: ['warn', 'API depreciada não implementada — use Workspace:Raycast'], FindPartOnRayWithIgnoreList: ['warn', 'API depreciada não implementada — use Workspace:Raycast'],
  Emit: ['warn', 'partículas não implementadas'], SetCore: ['warn', 'StarterGui:SetCore não implementado'], SetCoreGuiEnabled: ['warn', 'CoreGui não implementado'],
};
function walkAst(n, visit, scopes = [new Set()]) {
  const declare = (name) => scopes[scopes.length - 1].add(name);
  const isLocal = (name) => scopes.some(s => s.has(name));
  const block = (b) => { scopes.push(new Set()); for (const s of b) stmt(s); scopes.pop(); };
  const stmt = (s) => {
    if (!s) return;
    switch (s.t) {
      case 'Local': s.exprs.forEach(expr); s.names.forEach(declare); break;
      case 'LocalFunc': declare(s.name); expr(s.func); break;
      case 'Assign': s.targets.forEach(t => { if (t.t === 'Name') { visit({ t: 'Assign', node: t, local: isLocal(t.n) }); } else expr(t); }); s.exprs.forEach(expr); break;
      case 'CompAssign': expr(s.target); expr(s.e); break;
      case 'CallStat': expr(s.e); break;
      case 'If': s.conds.forEach(expr); s.blocks.forEach(block); if (s.els) block(s.els); break;
      case 'While': expr(s.c); block(s.body); break;
      case 'Repeat': scopes.push(new Set()); for (const x of s.body) stmt(x); expr(s.c); scopes.pop(); break;
      case 'Do': block(s.body); break;
      case 'NumFor': expr(s.a); expr(s.b); if (s.c) expr(s.c); scopes.push(new Set([s.v])); for (const x of s.body) stmt(x); scopes.pop(); break;
      case 'GenFor': s.exprs.forEach(expr); scopes.push(new Set(s.names)); for (const x of s.body) stmt(x); scopes.pop(); break;
      case 'Return': s.exprs.forEach(expr); break;
    }
  };
  const expr = (e) => {
    if (!e) return;
    switch (e.t) {
      case 'Name': visit({ t: 'Name', node: e, local: isLocal(e.n) }); break;
      case 'Index': expr(e.o); expr(e.k); break;
      case 'Call': visit({ t: 'Call', node: e }); expr(e.f); e.args.forEach(expr); break;
      case 'Method': visit({ t: 'Method', node: e }); expr(e.o); e.args.forEach(expr); break;
      case 'Bin': case 'And': case 'Or': expr(e.a); expr(e.b); break;
      case 'Un': expr(e.a); break; case 'Paren': expr(e.e); break;
      case 'IfExp': expr(e.c); expr(e.a); expr(e.b); break;
      case 'IStr': e.parts.forEach(p => typeof p !== 'string' && expr(p)); break;
      case 'Table': e.items.forEach(i => { if (i.k && i.kind === 'expr') expr(i.k); expr(i.v); }); break;
      case 'Func': scopes.push(new Set(e.params)); for (const x of e.body) stmt(x); scopes.pop(); break;
    }
  };
  expr(n);
}
function analyzeScript(inst, role) {
  const issues = []; const src = inst.props.Source || ''; const name = fullNameOf(inst);
  const res = { inst, name, cls: inst.className, role, lines: src.split('\n').length, issues, status: 'compatible', disabled: false };
  if (inst.get('Disabled')) { res.disabled = true; res.status = 'disabled'; return res; }
  if (!role && inst.className !== 'ModuleScript') { res.status = 'inactive'; issues.push({ sev: 'info', msg: 'Não executa nesta localização (assim como no Roblox).' }); }
  let ast; try { ast = parseLuau(src, name); } catch (e) { issues.push({ sev: 'error', msg: 'Erro de sintaxe: ' + e.message }); res.status = 'incompatible'; return res; }
  const seen = new Set(); const add = (sev, msg, line) => { const k = sev + msg; if (!seen.has(k)) { seen.add(k); issues.push({ sev, msg, line }); } };
  walkAst(ast, (ev) => {
    const n = ev.node;
    if (ev.t === 'Name' && !ev.local) {
      const g = n.g; if (BLOCKED_GLOBALS[g]) add('error', 'Uso de "' + g + '": ' + BLOCKED_GLOBALS[g], n.line);
      else if (UNIMPL_GLOBALS.has(g)) add('error', 'API global não implementada: ' + g, n.line);
      else if (!KNOWN_GLOBALS.has(g) && !/^[a-z_]/.test(g[0]) && /^[A-Z]/.test(g)) add('error', 'Global desconhecida/não implementada: ' + g + ' (pode ser um serviço usado diretamente)', n.line);
    }
    if (ev.t === 'Method') {
      const mn = n.name;
      if (mn === 'GetService' && n.args[0] && n.args[0].t === 'Str') {
        const sn = n.args[0].v, c = CLASSES.get(sn);
        if (!c || !c.noCreate && !['Teams', 'Chat'].includes(sn)) add('error', 'Serviço não implementado: ' + sn, n.line);
        else if (c.status === 'stored') add('warn', 'Serviço "' + sn + '" existe mas sem comportamento simulado', n.line);
        else if (c.status === 'partial') add('warn', 'Serviço "' + sn + '" parcialmente implementado: ' + c.note, n.line);
      }
      if (METHOD_NOTES[mn]) add(METHOD_NOTES[mn][0], mn + ': ' + METHOD_NOTES[mn][1], n.line);
    }
    if (ev.t === 'Call' && n.f.t === 'Index' && n.f.o.t === 'Name' && n.f.o.g === 'Instance' && n.f.k.v === 'new' && n.args[0] && n.args[0].t === 'Str') {
      const cn = n.args[0].v, c = CLASSES.get(cn);
      if (!c) add('warn', 'Instance.new("' + cn + '"): classe não implementada (criada como objeto inerte)', n.line);
      else if (c.status === 'stored') add('warn', 'Instance.new("' + cn + '"): ' + (c.note || 'sem comportamento simulado'), n.line);
      else if (c.noCreate) add('error', 'Instance.new("' + cn + '") não é permitido', n.line);
    }
    if (ev.t === 'Call' && n.f.t === 'Name' && n.f.g === 'require' && n.args[0] && n.args[0].t === 'Num') add('error', 'require(assetId): módulos do Roblox Marketplace não podem ser baixados', n.line);
  });
  if (issues.some(i => i.sev === 'error')) res.status = 'incompatible'; else if (issues.some(i => i.sev === 'warn')) res.status = 'partial';
  return res;
}
function scriptRole(s, localChar, asTemplate) {
  if (!s.isA('BaseScript') || s.get('Disabled')) return null;
  const rc = s.getEnumName('RunContext'), isLocal = s.className === 'LocalScript';
  const anc = []; for (let a = s.parent; a; a = a.parent) anc.push(a.className);
  const has = (n) => anc.includes(n);
  if (has('ServerStorage')) return null;
  const tmplGui = has('StarterGui') || has('StarterPlayerScripts'), tmplChar = has('StarterCharacterScripts'), tmplPack = has('StarterPack');
  if (!asTemplate && (tmplGui || tmplChar || tmplPack || has('StarterPlayer'))) return null;
  if (asTemplate && (tmplGui || tmplPack)) return isLocal || rc === 'Client' ? 'client' : null;
  if (asTemplate && tmplChar) return isLocal || rc === 'Client' ? 'client' : 'server';
  if (asTemplate && has('StarterPlayer')) return null;
  if (rc === 'Client') return has('ServerScriptService') ? null : 'client';
  if (rc === 'Server') return (has('Workspace') || has('ServerScriptService') || has('ReplicatedStorage')) ? 'server' : null;
  if (isLocal) return (has('PlayerGui') || has('PlayerScripts') || has('Backpack') || has('ReplicatedFirst') || (localChar && s.isDescendantOf(localChar))) ? 'client' : null;
  return (has('Workspace') || has('ServerScriptService')) ? 'server' : null;
}
function analyzeProject(rep, dm) {
  const scripts = []; for (const s of rep.scripts) scripts.push(analyzeScript(s, s.className === 'ModuleScript' ? 'module' : scriptRole(s, null, true)));
  const active = scripts.filter(s => s.status !== 'disabled' && s.status !== 'inactive');
  const comp = active.filter(s => s.status === 'compatible').length, part = active.filter(s => s.status === 'partial').length, inc = active.filter(s => s.status === 'incompatible').length;
  const pct = (a, b) => b === 0 ? null : Math.round(a / b * 1000) / 10;
  const recognized = rep.total - rep.status.unknown;
  const out = {
    objects: { total: rep.total, recognized, pct: pct(recognized, rep.total), full: rep.status.full, partial: rep.status.partial, stored: rep.status.stored, unknown: rep.status.unknown, behaviorPct: pct(rep.status.full + rep.status.partial, rep.total) },
    scripts: { total: scripts.length, active: active.length, compatible: comp, partial: part, incompatible: inc, disabled: scripts.filter(s => s.status === 'disabled').length, inactive: scripts.filter(s => s.status === 'inactive').length, pctNoErrors: pct(comp + part, active.length), pctClean: pct(comp, active.length), list: scripts },
    assets: { total: rep.assetStats.total, loaded: rep.assetStats.loaded, pct: pct(rep.assetStats.loaded, rep.assetStats.total), list: rep.assets },
    physics: { parts: rep.parts.total, exact: rep.parts.exact, approx: rep.parts.approx, byClass: rep.parts.byClass },
    anim: rep.anim, unknownClasses: [...rep.unknownClasses].sort((a, b) => b[1] - a[1]), partials: [...rep.partials].sort((a, b) => b[1].n - a[1].n),
    ignoredProps: [...rep.ignoredProps].sort((a, b) => b[1] - a[1]).slice(0, 40), warnings: rep.warnings, unknownPropTypes: rep.unknownPropTypes,
  };
  const hasTerrain = rep.classes.has('Terrain');
  const phys = out.physics; phys.rating = phys.parts === 0 ? 'N/A (sem peças)' : phys.approx === 0 ? 'Suportada (caixas/cunhas)' : 'Parcial (' + pct(phys.exact, phys.parts) + '% das peças com colisão exata)';
  out.animRating = out.anim === 0 ? 'N/A (nenhuma animação no projeto)' : 'Não suportada (' + out.anim + ' objetos de animação/rig; só balanço básico de membros no personagem padrão)';
  out.terrain = hasTerrain ? 'Terrain presente: voxels SmoothGrid não são decodificados (sem render/colisão)' : null;
  out.constraintsUnsupported = [...rep.unknownClasses].filter(([n]) => /Constraint|Body[A-Z]|Hinge|Spring|Motor$|Rope|Rod|Align|VectorForce/.test(n)).map(x => x[0]);
  return out;
}
