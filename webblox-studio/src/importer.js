// ============================================================================
// IMPORTER — File Importer + RBXLX Parser (streaming) + RBXL binary parser.
// Este arquivo é autônomo: roda tanto na página quanto dentro de um Web Worker.
// Saída: árvore bruta { class, ref, props:{nome:{t:tipo, v:valor}}, children:[] }
// ============================================================================

// ---------- XML SAX streaming parser ----------
const XML_ENT = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
function xmlDecode(s) {
  if (s.indexOf('&') < 0) return s;
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (m, e) => {
    if (e[0] === '#') {
      const cp = e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      try { return String.fromCodePoint(cp); } catch (_) { return ''; }
    }
    return XML_ENT[e] !== undefined ? XML_ENT[e] : m;
  });
}

class XmlStream {
  constructor(h, maxDepth = 512) { this.h = h; this.buf = ''; this.text = ''; this.depth = 0; this.maxDepth = maxDepth; }
  feed(chunk, final) {
    const b = this.buf + chunk; const n = b.length; let i = 0; const h = this.h;
    while (i < n) {
      const lt = b.indexOf('<', i);
      if (lt < 0) { this.text += xmlDecode(b.slice(i)); i = n; break; }
      if (lt > i) { this.text += xmlDecode(b.slice(i, lt)); i = lt; }
      if (n - i < 9 && !final) break; // pode ser início de CDATA/comentário
      if (b.startsWith('<![CDATA[', i)) {
        const e = b.indexOf(']]>', i + 9); if (e < 0) break;
        this.text += b.slice(i + 9, e); i = e + 3; continue;
      }
      if (b.startsWith('<!--', i)) { const e = b.indexOf('-->', i + 4); if (e < 0) break; i = e + 3; continue; }
      if (b.startsWith('<?', i)) { const e = b.indexOf('?>', i + 2); if (e < 0) break; i = e + 2; continue; }
      if (b.startsWith('<!', i)) { const e = b.indexOf('>', i + 2); if (e < 0) break; i = e + 1; continue; }
      const e = b.indexOf('>', i + 1); if (e < 0) break;
      let inner = b.slice(i + 1, e); i = e + 1;
      if (inner.charCodeAt(0) === 47) { // </name>
        this.depth--; h.close(inner.slice(1).trim(), this.text); this.text = ''; continue;
      }
      let selfClose = false;
      if (inner.charCodeAt(inner.length - 1) === 47) { selfClose = true; inner = inner.slice(0, -1); }
      const sp = inner.search(/\s/);
      const name = sp < 0 ? inner : inner.slice(0, sp);
      let attrs = null;
      if (sp >= 0) {
        attrs = {}; const re = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g; let m;
        const rest = inner.slice(sp);
        while ((m = re.exec(rest))) attrs[m[1]] = xmlDecode(m[2] !== undefined ? m[2] : m[3]);
      }
      this.text = '';
      this.depth++;
      if (this.depth > this.maxDepth) throw new Error('Arquivo XML com aninhamento excessivo (>' + this.maxDepth + '). Possível arquivo malicioso ou corrompido.');
      h.open(name, attrs || {});
      if (selfClose) { this.depth--; h.close(name, ''); this.text = ''; }
    }
    this.buf = b.slice(i);
    if (final && this.buf.trim().length) throw new Error('XML truncado: o arquivo termina no meio de uma tag.');
  }
}

// ---------- RBXLX builder ----------
function num(s) {
  s = (s || '').trim();
  if (s === 'INF' || s === 'inf') return Infinity; if (s === '-INF' || s === '-inf') return -Infinity;
  if (s === 'NAN' || s === 'nan' || s === '-nan(ind)') return NaN;
  const v = Number(s); return Number.isNaN(v) ? 0 : v;
}
function color3FromUint(v) { v = (v >>> 0); return { r: ((v >> 16) & 255) / 255, g: ((v >> 8) & 255) / 255, b: (v & 255) / 255 }; }

function convertXmlProp(type, f, text) {
  switch (type) {
    case 'string': case 'ProtectedString': case 'BinaryString': case 'SharedString': return { t: 'string', v: text };
    case 'bool': return { t: 'bool', v: text.trim() === 'true' };
    case 'int': case 'int64': case 'float': case 'double': return { t: type, v: num(text) };
    case 'token': return { t: 'token', v: num(text) };
    case 'BrickColor': return { t: 'BrickColor', v: num(text) };
    case 'Content': return { t: 'Content', v: f.url !== undefined ? f.url : (f.null !== undefined ? '' : text.trim()) };
    case 'Vector3': return { t: 'Vector3', v: { x: num(f.X), y: num(f.Y), z: num(f.Z) } };
    case 'Vector2': return { t: 'Vector2', v: { x: num(f.X), y: num(f.Y) } };
    case 'Color3': if (f.R === undefined) return { t: 'Color3', v: color3FromUint(num(text)) };
      return { t: 'Color3', v: { r: num(f.R), g: num(f.G), b: num(f.B) } };
    case 'Color3uint8': return { t: 'Color3', v: color3FromUint(num(text)) };
    case 'UDim2': return { t: 'UDim2', v: { xs: num(f.XS), xo: num(f.XO), ys: num(f.YS), yo: num(f.YO) } };
    case 'UDim': return { t: 'UDim', v: { s: num(f.S), o: num(f.O) } };
    case 'CoordinateFrame': case 'CFrame':
      return { t: 'CFrame', v: cfFromFields(f, '') };
    case 'OptionalCoordinateFrame':
      return f['CFrame.X'] !== undefined ? { t: 'CFrame', v: cfFromFields(f, 'CFrame.') } : { t: 'nil', v: null };
    case 'Ref': return { t: 'Ref', v: text.trim() };
    case 'Faces': case 'Axes': return { t: type, v: num(f.faces !== undefined ? f.faces : f.axes) };
    case 'NumberRange': { const p = text.trim().split(/\s+/).map(Number); return { t: 'NumberRange', v: { min: p[0] || 0, max: p[1] || 0 } }; }
    default: return { t: 'unknown:' + type, v: text };
  }
}
function cfFromFields(f, p) {
  return {
    pos: [num(f[p + 'X']), num(f[p + 'Y']), num(f[p + 'Z'])],
    rot: [num(f[p + 'R00']), num(f[p + 'R01']), num(f[p + 'R02']), num(f[p + 'R10']), num(f[p + 'R11']), num(f[p + 'R12']), num(f[p + 'R20']), num(f[p + 'R21']), num(f[p + 'R22'])],
  };
}

class RbxlxBuilder {
  constructor() {
    this.roots = []; this.stack = []; this.prop = null; this.fpath = []; this.fields = null;
    this.items = 0; this.sawRoot = false; this.unknownPropTypes = Object.create(null);
  }
  open(name, a) {
    if (name === 'roblox') { this.sawRoot = true; return; }
    if (this.prop) { this.fpath.push(name); return; }
    if (name === 'Item') {
      const it = { class: a.class || 'Instance', ref: a.referent || '', props: {}, children: [] };
      const top = this.stack[this.stack.length - 1];
      (top ? top.children : this.roots).push(it);
      this.stack.push(it); this.items++;
    } else if (name === 'Properties' || name === 'SharedStrings' || name === 'Meta' || name === 'External') {
      this.inProps = name === 'Properties';
    } else if (this.inProps && this.stack.length) {
      this.prop = { type: name, name: a.name || '', fields: {} }; this.fpath = [];
    }
  }
  close(name, text) {
    if (this.prop) {
      if (this.fpath.length) { this.prop.fields[this.fpath.join('.')] = text; this.fpath.pop(); return; }
      const p = this.prop; this.prop = null;
      const top = this.stack[this.stack.length - 1];
      const val = convertXmlProp(p.type, p.fields, text);
      if (val.t.startsWith('unknown:')) this.unknownPropTypes[p.type] = (this.unknownPropTypes[p.type] || 0) + 1;
      top.props[p.name] = val; return;
    }
    if (name === 'Item') this.stack.pop();
    else if (name === 'Properties') this.inProps = false;
  }
}

// ---------- RBXL binary (experimental) ----------
function lz4Block(src, outLen) {
  const out = new Uint8Array(outLen); let ip = 0, op = 0; const n = src.length;
  while (ip < n) {
    const tok = src[ip++]; let lit = tok >> 4;
    if (lit === 15) { let s; do { s = src[ip++]; lit += s; } while (s === 255); }
    if (op + lit > outLen || ip + lit > n) throw new Error('LZ4: literais fora dos limites');
    out.set(src.subarray(ip, ip + lit), op); ip += lit; op += lit;
    if (ip >= n) break;
    const off = src[ip] | (src[ip + 1] << 8); ip += 2;
    let ml = tok & 15; if (ml === 15) { let s; do { s = src[ip++]; ml += s; } while (s === 255); }
    ml += 4; let mp = op - off;
    if (off === 0 || mp < 0 || op + ml > outLen) throw new Error('LZ4: referência inválida');
    for (let k = 0; k < ml; k++) out[op++] = out[mp++];
  }
  return out;
}
const ROT_IDS = {
  0x02: [1, 0, 0, 0, 1, 0, 0, 0, 1], 0x03: [1, 0, 0, 0, 0, -1, 0, 1, 0], 0x05: [1, 0, 0, 0, -1, 0, 0, 0, -1], 0x06: [1, 0, 0, 0, 0, 1, 0, -1, 0],
  0x07: [0, 1, 0, 1, 0, 0, 0, 0, -1], 0x09: [0, 0, 1, 1, 0, 0, 0, 1, 0], 0x0a: [0, -1, 0, 1, 0, 0, 0, 0, 1], 0x0c: [0, 0, -1, 1, 0, 0, 0, -1, 0],
  0x0d: [0, 1, 0, 0, 0, 1, 1, 0, 0], 0x0e: [0, 0, -1, 0, 1, 0, 1, 0, 0], 0x10: [0, -1, 0, 0, 0, -1, 1, 0, 0], 0x11: [0, 0, 1, 0, -1, 0, 1, 0, 0],
  0x14: [-1, 0, 0, 0, 1, 0, 0, 0, -1], 0x15: [-1, 0, 0, 0, 0, 1, 0, 1, 0], 0x17: [-1, 0, 0, 0, -1, 0, 0, 0, 1], 0x18: [-1, 0, 0, 0, 0, -1, 0, -1, 0],
  0x19: [0, 1, 0, -1, 0, 0, 0, 0, 1], 0x1b: [0, 0, -1, -1, 0, 0, 0, 1, 0], 0x1c: [0, -1, 0, -1, 0, 0, 0, 0, -1], 0x1e: [0, 0, 1, -1, 0, 0, 0, -1, 0],
  0x1f: [0, 1, 0, 0, 0, -1, -1, 0, 0], 0x20: [0, 0, 1, 0, 1, 0, -1, 0, 0], 0x22: [0, -1, 0, 0, 0, 1, -1, 0, 0], 0x23: [0, 0, -1, 0, -1, 0, -1, 0, 0],
};
class BinReader {
  constructor(u8) { this.u = u8; this.dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength); this.p = 0; }
  u8() { return this.u[this.p++]; }
  u32() { const v = this.dv.getUint32(this.p, true); this.p += 4; return v; }
  f32() { const v = this.dv.getFloat32(this.p, true); this.p += 4; return v; }
  f64() { const v = this.dv.getFloat64(this.p, true); this.p += 8; return v; }
  str() { const l = this.u32(); const s = new TextDecoder().decode(this.u.subarray(this.p, this.p + l)); this.p += l; return s; }
  il32(n) { const a = new Uint32Array(n), u = this.u, p = this.p; for (let i = 0; i < n; i++) a[i] = ((u[p + i] << 24) | (u[p + n + i] << 16) | (u[p + 2 * n + i] << 8) | u[p + 3 * n + i]) >>> 0; this.p += 4 * n; return a; }
  ints(n) { const a = this.il32(n), o = new Array(n); for (let i = 0; i < n; i++) { const x = a[i]; o[i] = (x >>> 1) ^ -(x & 1); } return o; }
  refs(n) { const o = this.ints(n); let acc = 0; for (let i = 0; i < n; i++) { acc += o[i]; o[i] = acc; } return o; }
  floats(n) { const a = this.il32(n), o = new Array(n), dv = new DataView(new ArrayBuffer(4)); for (let i = 0; i < n; i++) { dv.setUint32(0, ((a[i] >>> 1) | (a[i] << 31)) >>> 0); o[i] = dv.getFloat32(0); } return o; }
  bytes(n) { const o = this.u.subarray(this.p, this.p + n); this.p += n; return o; }
}

function parseRbxlBinary(u8, onProgress) {
  const sig = String.fromCharCode(...u8.subarray(0, 8));
  if (sig !== '<roblox!') throw new Error('Assinatura binária inválida.');
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let p = 14; const version = dv.getUint16(p, true); p += 2;
  const classCount = dv.getInt32(p, true); p += 4; const instCount = dv.getInt32(p, true); p += 4; p += 8;
  if (version !== 0 || classCount < 0 || instCount < 0 || instCount > 50_000_000) throw new Error('Cabeçalho .rbxl não suportado (versão ' + version + ').');
  const classes = new Map(), inst = new Map(); const warnings = []; const unknownPropTypes = Object.create(null);
  const parents = [];
  while (p + 16 <= u8.length) {
    const name = String.fromCharCode(u8[p], u8[p + 1], u8[p + 2], u8[p + 3]);
    const comp = dv.getUint32(p + 4, true), unc = dv.getUint32(p + 8, true); p += 16;
    let data;
    if (comp > 0) { data = lz4Block(u8.subarray(p, p + comp), unc); p += comp; } else { data = u8.subarray(p, p + unc); p += unc; }
    if (name === 'END\0') break;
    const r = new BinReader(data);
    try {
      if (name === 'INST') {
        const id = r.u32(), cname = r.str(); r.u8(); const n = r.u32(); const refs = r.refs(n);
        classes.set(id, { name: cname, refs });
        for (const ref of refs) inst.set(ref, { class: cname, ref: 'B' + ref, props: {}, children: [] });
      } else if (name === 'PROP') {
        const cls = classes.get(r.u32()); const pname = r.str(); const ty = r.u8();
        if (!cls) continue; const n = cls.refs.length;
        const set = (i, t, v) => { const o = inst.get(cls.refs[i]); if (o) o.props[pname] = { t, v }; };
        switch (ty) {
          case 0x01: for (let i = 0; i < n; i++) set(i, 'string', r.str()); break;
          case 0x02: for (let i = 0; i < n; i++) set(i, 'bool', r.u8() !== 0); break;
          case 0x03: { const a = r.ints(n); for (let i = 0; i < n; i++) set(i, 'int', a[i]); break; }
          case 0x04: { const a = r.floats(n); for (let i = 0; i < n; i++) set(i, 'float', a[i]); break; }
          case 0x05: for (let i = 0; i < n; i++) set(i, 'double', r.f64()); break;
          case 0x06: { const s = r.floats(n), o = r.ints(n); for (let i = 0; i < n; i++) set(i, 'UDim', { s: s[i], o: o[i] }); break; }
          case 0x07: { const a = r.floats(n), b = r.floats(n), c = r.ints(n), d = r.ints(n); for (let i = 0; i < n; i++) set(i, 'UDim2', { xs: a[i], ys: b[i], xo: c[i], yo: d[i] }); break; }
          case 0x0b: { const a = r.il32(n); for (let i = 0; i < n; i++) set(i, 'BrickColor', a[i]); break; }
          case 0x0c: { const a = r.floats(n), b = r.floats(n), c = r.floats(n); for (let i = 0; i < n; i++) set(i, 'Color3', { r: a[i], g: b[i], b: c[i] }); break; }
          case 0x0d: { const a = r.floats(n), b = r.floats(n); for (let i = 0; i < n; i++) set(i, 'Vector2', { x: a[i], y: b[i] }); break; }
          case 0x0e: { const a = r.floats(n), b = r.floats(n), c = r.floats(n); for (let i = 0; i < n; i++) set(i, 'Vector3', { x: a[i], y: b[i], z: c[i] }); break; }
          case 0x10: {
            const rots = [];
            for (let i = 0; i < n; i++) {
              const id = r.u8();
              if (id === 0) { const m = []; for (let k = 0; k < 9; k++) m.push(r.f32()); rots.push(m); }
              else if (ROT_IDS[id]) rots.push(ROT_IDS[id]);
              else { rots.push([1, 0, 0, 0, 1, 0, 0, 0, 1]); warnings.push('Rotação compactada desconhecida 0x' + id.toString(16) + ' em ' + cls.name + '.' + pname); }
            }
            const x = r.floats(n), y = r.floats(n), z = r.floats(n);
            for (let i = 0; i < n; i++) set(i, 'CFrame', { pos: [x[i], y[i], z[i]], rot: rots[i] });
            break;
          }
          case 0x12: { const a = r.il32(n); for (let i = 0; i < n; i++) set(i, 'token', a[i]); break; }
          case 0x13: { const a = r.refs(n); for (let i = 0; i < n; i++) set(i, 'Ref', a[i] < 0 ? 'null' : 'B' + a[i]); break; }
          case 0x1a: { const R = r.bytes(n), G = r.bytes(n), B = r.bytes(n); for (let i = 0; i < n; i++) set(i, 'Color3', { r: R[i] / 255, g: G[i] / 255, b: B[i] / 255 }); break; }
          case 0x1b: { const u = r.u, base = r.p; for (let i = 0; i < n; i++) { let x = 0n; for (let k = 0; k < 8; k++) x = (x << 8n) | BigInt(u[base + k * n + i]); const v = (x >> 1n) ^ -(x & 1n); set(i, 'int64', Number(v)); } r.p += 8 * n; break; }
          default: unknownPropTypes['0x' + ty.toString(16)] = (unknownPropTypes['0x' + ty.toString(16)] || 0) + 1;
        }
      } else if (name === 'PRNT') {
        r.u8(); const n = r.u32(); const ch = r.refs(n), pa = r.refs(n);
        for (let i = 0; i < n; i++) parents.push([ch[i], pa[i]]);
      }
    } catch (e) { warnings.push('Chunk ' + name + ' ignorado: ' + e.message); }
    if (onProgress) onProgress(p, u8.length, inst.size);
  }
  const roots = [];
  for (const [c, pa] of parents) { const o = inst.get(c); if (!o) continue; if (pa < 0) roots.push(o); else { const par = inst.get(pa); if (par) par.children.push(o); } }
  return { roots, items: inst.size, warnings, unknownPropTypes };
}

// ---------- Importer front: detecta formato, lê em stream, valida ----------
async function importFile(file, post) {
  const t0 = Date.now(); const total = file.size;
  if (!total) throw new Error('O arquivo está vazio.');
  const head = new Uint8Array(await file.slice(0, 64).arrayBuffer());
  const headStr = new TextDecoder().decode(head).replace(/^﻿/, '').trimStart();
  const isBinary = String.fromCharCode(...head.subarray(0, 8)) === '<roblox!';
  const isXml = headStr.startsWith('<roblox') || headStr.startsWith('<?xml');
  if (!isBinary && !isXml) throw new Error('Formato não reconhecido. Selecione um arquivo .rbxlx (XML) ou .rbxl (binário) exportado pelo Roblox Studio.');
  let tree;
  if (isBinary) {
    post({ type: 'progress', phase: 'Lendo arquivo binário…', loaded: 0, total });
    const buf = new Uint8Array(await file.arrayBuffer());
    post({ type: 'progress', phase: 'Descompactando e analisando chunks (.rbxl)…', loaded: total * 0.3, total });
    const r = parseRbxlBinary(buf, (pp, tt, items) => post({ type: 'progress', phase: 'Analisando chunks…', loaded: pp, total: tt, items }));
    tree = { format: 'rbxl', roots: r.roots, items: r.items, warnings: r.warnings, unknownPropTypes: r.unknownPropTypes };
  } else {
    const b = new RbxlxBuilder(); const xs = new XmlStream(b);
    const dec = new TextDecoder('utf-8'); let loaded = 0, last = 0;
    const reader = file.stream().getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) { xs.feed(dec.decode(), true); break; }
      loaded += value.length; xs.feed(dec.decode(value, { stream: true }), false);
      const now = Date.now(); if (now - last > 80) { last = now; post({ type: 'progress', phase: 'Analisando XML…', loaded, total, items: b.items }); }
    }
    if (!b.sawRoot) throw new Error('XML válido, mas não é um arquivo Roblox (tag <roblox> ausente).');
    tree = { format: 'rbxlx', roots: b.roots, items: b.items, warnings: [], unknownPropTypes: b.unknownPropTypes };
  }
  const hasWorkspace = tree.roots.some(r => r.class === 'Workspace');
  if (!hasWorkspace) throw new Error('Este arquivo não contém um Workspace. Parece um modelo (.rbxm/.rbxmx) e não um lugar (.rbxl/.rbxlx).');
  tree.fileName = file.name; tree.fileSize = total; tree.parseMs = Date.now() - t0;
  return tree;
}

// ---------- Entrada do Worker ----------
if (typeof WorkerGlobalScope !== 'undefined' && typeof self !== 'undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage = async (ev) => {
    try { const tree = await importFile(ev.data.file, m => self.postMessage(m)); self.postMessage({ type: 'done', tree }); }
    catch (e) { self.postMessage({ type: 'error', message: e && e.message ? e.message : String(e) }); }
  };
}
