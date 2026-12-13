// ============================================================================
// APP (frontend) — telas Início / Relatório de compatibilidade / Estúdio.
// Nenhum botão decorativo: tudo aqui está ligado a uma ação real.
// ============================================================================
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const h = (tag, attrs, ...kids) => { const e = document.createElement(tag); if (attrs) for (const k in attrs) { if (k === 'class') e.className = attrs[k]; else if (k === 'onclick') e.addEventListener('click', attrs[k]); else e.setAttribute(k, attrs[k]); } for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c))); return e; };
  const fmtB = (n) => n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : n < 1073741824 ? (n / 1048576).toFixed(1) + ' MB' : (n / 1073741824).toFixed(2) + ' GB';
  const pc = (v) => v == null ? 'n/d' : v + '%';
  const views = { home: $('home'), report: $('report'), studio: $('studio') };
  const show = (n) => { for (const k in views) views[k].hidden = k !== n; window.scrollTo(0, 0); };
  const S = { tree: null, analysis: null, game: null, renderer: null, input: null, gui: null, raf: 0, name: '', size: 0, logs: [], errs: 0, last: 0, fpsAcc: 0, fpsN: 0 };

  // ---------- Início: seções informativas (derivadas do código real) ----------
  function buildInfo() {
    const cnt = { full: [], partial: [], stored: [] }; for (const [n, c] of CLASSES) if (!c.noCreate || true) (cnt[c.status] || (cnt[c.status] = [])).push(n);
    const body = $('compatBody'); body.textContent = '';
    const row = (t, st, list) => body.append(h('h3', null, t + ' (' + list.length + ')'), h('p', { class: 'muted small' }, st), h('div', null, list.sort().slice(0, 400).map(n => h('span', { class: 'tag ' + (t.startsWith('Impl') ? 't-ok' : t.startsWith('Parc') ? 't-wa' : '') }, n))));
    row('Implementadas', 'Comportamento real no runtime.', cnt.full); row('Parciais', 'Funcionam com limitações (veja o relatório do projeto).', cnt.partial); row('Apenas armazenadas', 'Reconhecidas e preservadas, mas sem comportamento.', cnt.stored);
    body.append(h('h3', null, 'Limitações conhecidas'), h('ul', null, ['Assets do Roblox (rbxassetid://) não são baixados: meshes, texturas, decals, sons e animações do catálogo não carregam.', 'Terrain (SmoothGrid) não é decodificado.', 'Sem sombras, sem skybox por textura, sem física angular/restrições (Constraints não simuladas).', 'Animações: apenas balanço de membros do personagem padrão R6; Animator/LoadAnimation não reproduz keyframes.', 'Servidor e cliente são duas VMs Luau separadas, mas compartilham a mesma árvore (Play Solo): sem filtragem de replicação.', 'Arquivos .rbxl binários: leitor experimental. Compatibilidade total com Roblox NÃO é afirmada.'].map(t => h('li', null, t))));
    $('docsBody').append(h('h3', null, 'Fluxo'), h('p', null, 'IMPORTAR → CARREGAR → PLAY → TESTAR.'), h('h3', null, 'Controles (PC)'), h('p', null, 'WASD/setas movem, Espaço pula, mouse arrastado (ou botão direito) gira a câmera, roda do mouse dá zoom. Teclas configuráveis em “Controles”.'), h('h3', null, 'Controles (celular)'), h('p', null, 'Joystick virtual, botão de pulo e arrasto para a câmera aparecem automaticamente em telas de toque; tamanho, opacidade e lado são configuráveis.'), h('h3', null, 'Scripts'), h('p', null, 'Luau interpretado por um interpretador próprio (sem eval, sem acesso ao DOM). Limites de passos, tempo, profundidade, memória de strings e tabelas. APIs disponíveis: veja “Compatibilidade”; APIs ausentes geram erro explícito em vez de falhar em silêncio.'), h('h3', null, 'Segurança'), h('p', null, 'O arquivo é lido/validado em um Web Worker; scripts nunca viram JavaScript; HTTP, loadstring e getfenv são bloqueados; nenhuma requisição externa é feita pelo jogo.'));
    $('aboutBody').append(h('p', null, 'WebBlox Studio testa projetos Roblox (.rbxlx) no navegador, sem Roblox Studio e sem instalar nada. É um projeto independente, não afiliado à Roblox Corporation.'), h('p', { class: 'muted small' }, 'Módulos: Importador/Parser (Worker) · Object Mapper · Luau Runtime · API Roblox · Física · Renderer WebGL2 · Input · Game Runtime · Diagnóstico. Tudo em JavaScript puro, sem dependências externas.'));
  }
  // ---------- Recentes ----------
  const RK = 'wbx.recent';
  const recent = () => { try { return JSON.parse(localStorage.getItem(RK) || '[]'); } catch (e) { return []; } };
  function pushRecent(m) { try { const l = recent().filter(x => !(x.name === m.name && x.size === m.size)); l.unshift(m); localStorage.setItem(RK, JSON.stringify(l.slice(0, 8))); } catch (e) {} drawRecent(); }
  function drawRecent() {
    const l = recent(), ul = $('recentList'); ul.textContent = ''; $('clearRecent').hidden = !l.length;
    if (!l.length) ul.append(h('li', { class: 'muted' }, 'Nenhum projeto importado ainda.'));
    for (const r of l) ul.append(h('li', null, h('span', null, h('b', null, r.name), ' ', h('span', { class: 'muted small' }, fmtB(r.size) + ' · ' + r.objects + ' objetos · ' + r.scripts + ' scripts')), h('span', { class: 'muted small' }, new Date(r.at).toLocaleDateString())));
  }
  $('clearRecent').onclick = () => { try { localStorage.removeItem(RK); } catch (e) {} drawRecent(); };
  document.querySelectorAll('[data-jump]').forEach(a => a.addEventListener('click', (e) => { e.preventDefault(); const t = $(a.dataset.jump); t && t.scrollIntoView({ behavior: 'smooth' }); }));

  // ---------- Importação ----------
  const showErr = (m) => { const e = $('importErr'); e.hidden = !m; e.textContent = m || ''; };
  function setProg(p) { $('progress').hidden = false; $('pPhase').textContent = p.phase || ''; const f = p.total ? Math.min(1, p.loaded / p.total) : 0; $('pPct').textContent = Math.round(f * 100) + '%'; $('pBar').style.width = f * 100 + '%'; $('pInfo').textContent = p.items != null ? p.items.toLocaleString() + ' objetos lidos' : ''; }
  function runImport(file, post) {
    return new Promise((res, rej) => {
      let w = null;
      try { const src = $('importer-src').textContent; w = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' }))); } catch (e) { w = null; }
      if (!w) { importFile(file, post).then(res, rej); return; }
      w.onmessage = (ev) => { const m = ev.data; if (m.type === 'progress') post(m); else if (m.type === 'done') { w.terminate(); res(m.tree); } else if (m.type === 'error') { w.terminate(); rej(new Error(m.message)); } };
      w.onerror = (ev) => { w.terminate(); importFile(file, post).then(res, rej); }; // fallback no thread principal (somente leitura/parse)
      w.postMessage({ file });
    });
  }
  async function handleFile(file) {
    showErr(null); if (!file) return;
    if (!/\.(rbxlx|rbxl)$/i.test(file.name)) { showErr('Formato não suportado: “' + file.name + '”.\nSelecione um arquivo .rbxlx (ou .rbxl). Em Roblox Studio use File → Save to File As… → .rbxlx.'); return; }
    $('btnImport').disabled = true; setProg({ phase: 'Iniciando…', loaded: 0, total: file.size });
    try {
      const tree = await runImport(file, setProg); setProg({ phase: 'Mapeando objetos e analisando scripts…', loaded: 1, total: 1 }); await new Promise(r => setTimeout(r, 30));
      S.tree = tree; S.name = file.name; S.size = file.size;
      const dm = new RInstance('DataModel'); const rep = mapProject(tree, dm); S.analysis = analyzeProject(rep, dm);
      pushRecent({ name: file.name, size: file.size, at: Date.now(), objects: rep.total, scripts: S.analysis.scripts.total });
      $('progress').hidden = true; drawReport(); show('report');
    } catch (e) { $('progress').hidden = true; showErr('Não foi possível importar o projeto.\n' + (e && e.message ? e.message : e)); }
    finally { $('btnImport').disabled = false; $('file').value = ''; }
  }
  $('btnImport').onclick = () => $('file').click(); $('drop').onclick = () => $('file').click(); $('drop').onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('file').click(); } };
  $('file').onchange = (e) => handleFile(e.target.files[0]);
  const dz = $('drop'); for (const t of ['dragenter', 'dragover']) window.addEventListener(t, (e) => { e.preventDefault(); if (!views.home.hidden) dz.classList.add('over'); });
  for (const t of ['dragleave', 'drop']) window.addEventListener(t, (e) => { e.preventDefault(); dz.classList.remove('over'); });
  window.addEventListener('drop', (e) => { if (!views.home.hidden && e.dataTransfer && e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0]); });

  // ---------- Relatório de compatibilidade ----------
  function kpi(l, v, d, cls) { return h('div', { class: 'kpi' }, h('div', { class: 'l' }, l), h('div', { class: 'v' + (cls ? ' ' + cls : '') }, v), h('div', { class: 'd' }, d)); }
  function reportDom(a) {
    const o = a.objects, sc = a.scripts, as = a.assets; const f = document.createDocumentFragment();
    f.append(h('div', { class: 'kpis' },
      kpi('Objetos reconhecidos', pc(o.pct), o.recognized + ' de ' + o.total + ' · ' + o.full + ' completos, ' + o.partial + ' parciais, ' + o.stored + ' só armazenados'),
      kpi('Scripts sem problemas', pc(sc.pctClean), sc.compatible + ' compatíveis, ' + sc.partial + ' parciais, ' + sc.incompatible + ' incompatíveis de ' + sc.active + ' ativos'),
      kpi('Assets carregados', pc(as.pct), as.loaded + ' de ' + as.total + ' (apenas data: URIs; rbxassetid não é carregável)'),
      kpi('Física', a.physics.rating.split(' ')[0], a.physics.rating), kpi('Animações', a.animRating.split(' ')[0], a.animRating)));
    const sec = (t, ...c) => f.append(h('section', { class: 'card', style: 'margin-bottom:14px' }, h('h2', null, t), ...c));
    if (a.terrain) sec('Terrain', h('p', null, a.terrain));
    if (a.constraintsUnsupported.length) sec('Constraints/forças não implementadas', h('p', null, a.constraintsUnsupported.join(', ')));
    if (a.unknownClasses.length) sec('Objetos desconhecidos', h('p', { class: 'muted small' }, 'Preservados na árvore, sem comportamento.'), h('div', null, a.unknownClasses.map(([n, c]) => h('span', { class: 'tag t-er' }, n + ' ×' + c))));
    if (a.partials.length) sec('Suporte parcial', h('div', { class: 'tw' }, h('table', null, h('tr', null, h('th', null, 'Classe'), h('th', null, 'Qtd'), h('th', null, 'Limitação')), a.partials.map(([n, v]) => h('tr', null, h('td', null, n), h('td', null, v.n), h('td', null, v.note))))));
    if (a.ignoredProps.length) sec('Propriedades ignoradas (' + a.ignoredProps.length + ')', h('div', null, a.ignoredProps.map(([n, c]) => h('span', { class: 'tag' }, n + ' ×' + c))));
    if (sc.list.length) sec('Scripts (' + sc.total + ')', h('p', { class: 'muted small' }, 'Análise estática da AST: indica uso de APIs ausentes/bloqueadas, não garante o comportamento em execução.'), h('div', { class: 'tw' }, h('table', null, h('tr', null, h('th', null, 'Script'), h('th', null, 'Execução'), h('th', null, 'Status'), h('th', null, 'Motivos')),
      sc.list.slice(0, 300).map(s => h('tr', null, h('td', null, s.path || s.name), h('td', null, s.role || '-'), h('td', null, h('span', { class: 'tag ' + (s.status === 'compatible' ? 't-ok' : s.status === 'partial' ? 't-wa' : s.status === 'incompatible' ? 't-er' : '') }, s.status)), h('td', null, (s.issues || s.reasons || []).slice(0, 6).map(x => h('div', null, typeof x === 'string' ? x : (x.msg || x.message || JSON.stringify(x))))))))));
    if (a.assets.list.length) sec('Assets referenciados (' + a.assets.total + ')', h('p', { class: 'muted small' }, 'Assets externos não são baixados (sem acesso à rede do Roblox).'), h('div', { class: 'tw' }, h('table', null, a.assets.list.slice(0, 100).map(x => h('tr', null, h('td', null, x.url || x.id || String(x)), h('td', null, x.owner || ''))))));
    if (a.warnings.length) sec('Avisos do importador', h('ul', null, a.warnings.slice(0, 50).map(w => h('li', null, String(w)))));
    return f;
  }
  function drawReport() { const b = $('repBody'); b.textContent = ''; b.append(h('h1', { style: 'font-size:28px;letter-spacing:.04em;margin:24px 0 4px;background:none;color:var(--tx)' }, 'Projeto analisado: ' + S.name), h('p', { class: 'muted' }, fmtB(S.size) + ' · ' + S.analysis.objects.total.toLocaleString() + ' objetos'), reportDom(S.analysis)); }
  $('repBack').onclick = () => { S.tree = null; show('home'); };
  $('repPlay').onclick = () => openStudio();

  // ---------- Estúdio ----------
  const clog = $('clog');
  function logLine(level, text, role) {
    const cls = level === 'error' ? 'e' : level === 'warn' ? 'w' : 'i'; if (level === 'error') { S.errs++; $('errN').hidden = false; $('errN').textContent = S.errs; }
    const ok = { print: $('cfP').checked, info: $('cfP').checked, warn: $('cfW').checked, error: $('cfE').checked }[level]; S.logs.push({ level, text, role }); if (S.logs.length > 1000) S.logs.shift();
    if (ok !== false) { const d = h('div', { class: cls }, h('small', null, (role ? role + ' ' : '')), String(text)); clog.append(d); while (clog.childNodes.length > 600) clog.firstChild.remove(); clog.scrollTop = clog.scrollHeight; }
  }
  function redrawLog() { clog.textContent = ''; const l = S.logs; S.logs = []; S.errs = 0; $('errN').hidden = true; for (const x of l) logLine(x.level, x.text, x.role); }
  for (const id of ['cfP', 'cfW', 'cfE']) $(id).onchange = redrawLog;
  $('cClear').onclick = () => { S.logs = []; S.errs = 0; $('errN').hidden = true; clog.textContent = ''; };
  function ensureEngine() {
    if (S.renderer) return true; const cv = $('cv');
    S.renderer = new Renderer(cv); let ok = false; try { ok = S.renderer.init(); } catch (e) { logLine('error', 'Falha ao iniciar WebGL2: ' + e.message); }
    if (!ok) { S.renderer = null; return false; }
    S.input = new InputSystem(cv, $('stage')); S.gui = new GuiLayer($('gui')); WORLD.gui = S.gui; return true;
  }
  function openStudio() {
    show('studio'); $('pname').textContent = S.name; clog.textContent = ''; S.logs = []; S.errs = 0; $('errN').hidden = true;
    if (!ensureEngine()) { logLine('error', 'Este navegador/dispositivo não oferece WebGL2, necessário para executar o jogo. Tente Chrome, Edge, Firefox ou Safari 15+ atualizados.'); $('console').hidden = false; return; }
    S.renderer.setQuality($('qual').value); S.renderer.setResolutionScale($('res').value / 100); startGame(true);
  }
  function startGame(autoPlay) {
    stopGame(); logLine('info', 'Carregando projeto…');
    try {
      S.game = new Game(S.tree, { renderer: S.renderer, input: S.input, gui: S.gui, log: logLine, onKick: (m) => logLine('warn', 'Kick: ' + m) });
      for (const d of S.game.workspace.descendants()) if (d.isA('BasePart')) S.game.attachPart(d); S.game.attached = true;
      S.game.camState = { cf: S.game.camera.get('CFrame'), fov: 70 };
      if (autoPlay) playGame(); else logLine('info', 'Pronto. Pressione Play.');
    } catch (e) { logLine('error', 'Falha ao carregar: ' + (e && e.message || e)); $('console').hidden = false; }
    cancelAnimationFrame(S.raf); S.last = performance.now(); S.raf = requestAnimationFrame(frame);
  }
  function playGame() { const g = S.game; if (!g || g.running) return; if (g.started) { g.running = true; return; } g.started = true; try { g.start(); logLine('info', 'Jogo iniciado.'); } catch (e) { logLine('error', 'Erro ao iniciar: ' + (e && e.message || e)); } $('cv').focus(); }
  function stopGame() { if (!S.game) return; try { S.game.stop(); } catch (e) {} S.game = null; S.renderer && (S.renderer.list.length = 0); if (S.gui) S.gui.clear(); WORLD.gui = S.gui; }
  $('bPlay').onclick = () => { if (!S.game) startGame(true); else playGame(); };
  $('bStop').onclick = () => { if (S.game) { stopGame(); logLine('info', 'Execução parada.'); } };
  $('bRestart').onclick = () => { logLine('info', 'Reiniciando…'); startGame(true); };
  $('stBack').onclick = () => { stopGame(); cancelAnimationFrame(S.raf); if (document.fullscreenElement) document.exitFullscreen(); show('home'); };
  $('qual').onchange = (e) => { S.renderer && S.renderer.setQuality(e.target.value); };
  $('res').oninput = (e) => { $('resV').textContent = e.target.value + '%'; S.renderer && S.renderer.setResolutionScale(e.target.value / 100); };
  $('bFull').onclick = () => { const el = $('studio'); if (document.fullscreenElement) document.exitFullscreen(); else (el.requestFullscreen || el.webkitRequestFullscreen || (() => logLine('warn', 'Tela cheia não suportada neste navegador.'))).call(el); };
  $('bCons').onclick = () => { $('console').hidden = !$('console').hidden; if (S.renderer) setTimeout(() => S.renderer.resize(), 0); };
  function side(kind) { const s = $('side'); if (!s.hidden && s.dataset.k === kind) { s.hidden = true; return; } s.dataset.k = kind; s.hidden = false; s.textContent = ''; s.append(h('button', { class: 'ghost', onclick: () => { s.hidden = true; } }, 'Fechar ✕')); return s; }
  $('bCompat').onclick = () => { const s = side('c'); if (s) { s.append(h('h2', { style: 'color:var(--ac)' }, 'Compatibilidade'), reportDom(S.analysis)); if (S.game) { const g = S.game; s.append(h('p', { class: 'muted small' }, 'Erros de execução: ' + g.errCount + ' · prints: ' + g.printCount)); } } };
  $('bCtl').onclick = () => {
    const s = side('k'); if (!s || !S.input) return; const I = S.input; const names = { forward: 'Frente', back: 'Trás', left: 'Esquerda', right: 'Direita', jump: 'Pular' };
    s.append(h('h2', { style: 'color:var(--ac)' }, 'Controles'), h('p', { class: 'muted small' }, 'Clique numa tecla e pressione a nova. Esc cancela.'));
    const kb = h('div', { class: 'kb' }); for (const k in names) { const b = h('button', { type: 'button' }, I.binds[k]); b.onclick = () => { b.textContent = 'pressione…'; const fn = (e) => { e.preventDefault(); e.stopPropagation(); window.removeEventListener('keydown', fn, true); if (e.code !== 'Escape') I.binds[k] = e.code; b.textContent = I.binds[k]; I.save(); }; window.addEventListener('keydown', fn, true); }; kb.append(h('span', null, names[k]), b); } s.append(kb);
    const fld = (l, c) => h('div', { class: 'field' }, h('span', null, l), c);
    const rng = (key, min, max, step) => { const r = h('input', { type: 'range', min, max, step, value: I.cfg[key] }); r.oninput = () => { I.cfg[key] = +r.value; I.applyTouchCfg(); I.save(); }; return r; };
    const chk = (key) => { const c = h('input', { type: 'checkbox' }); c.checked = !!I.cfg[key]; c.onchange = () => { I.cfg[key] = c.checked; I.applyTouchCfg(); I.save(); }; return c; };
    const sel = h('select', null, ...[['auto', 'Automático'], ['on', 'Sempre mostrar'], ['off', 'Ocultar']].map(([v, t]) => h('option', { value: v }, t))); sel.value = I.cfg.forceTouch; sel.onchange = () => I.setTouchMode(sel.value);
    s.append(h('h3', null, 'Toque'), fld('Controles de toque', sel), fld('Tamanho do joystick', rng('joy', 0.6, 1.8, 0.1)), fld('Tamanho dos botões', rng('btn', 0.6, 1.8, 0.1)), fld('Opacidade', rng('opacity', 0.2, 1, 0.05)), fld('Modo canhoto', chk('leftHanded')), h('h3', null, 'Câmera'), fld('Sensibilidade', rng('sens', 0.3, 3, 0.1)), fld('Inverter eixo Y', chk('invertY')), h('button', { onclick: () => { Object.assign(I.binds, DEFAULT_BINDS); I.save(); $('bCtl').click(); $('bCtl').click(); } }, 'Restaurar teclas padrão'));
  };
  function frame(t) {
    S.raf = requestAnimationFrame(frame); const dt = Math.min(0.1, (t - S.last) / 1000); S.last = t; const g = S.game; if (!g) { if (S.renderer) { S.renderer.gl.clearColor(0.04, 0.05, 0.07, 1); S.renderer.gl.clear(S.renderer.gl.COLOR_BUFFER_BIT); } return; }
    try { g.tick(dt); g.render(dt * 1000); } catch (e) { logLine('error', 'Erro no loop: ' + (e && e.stack || e)); g.running = false; }
    S.fpsAcc += dt; S.fpsN++; if (S.fpsAcc >= 0.5) { const f = Math.round(S.fpsN / S.fpsAcc); $('fps').textContent = f + ' FPS'; S.fpsAcc = S.fpsN = 0; const st = S.renderer.stats; $('hud').textContent = 'Peças: ' + st.drawn + '/' + st.total + ' · draws: ' + st.calls; }
  }
  window.addEventListener('resize', () => S.renderer && S.renderer.resize());
  document.addEventListener('visibilitychange', () => { S.last = performance.now(); });
  buildInfo(); drawRecent();
  window.__wbx = S; // inspeção/depuração
})();
