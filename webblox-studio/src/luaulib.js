// ============================================================================
// LUAU STDLIB — string (com padrões Lua), table, math, os, coroutine, bit32,
// utf8, task, funções base. Tudo implementado em JS puro.
// ============================================================================

// ---------- Padrões Lua (port de lstrlib) ----------
const CAP_UNF = -1, CAP_POS = -2;
function patError(m) { throw new LuaError(VM.current ? VM.current.pos() + m : m); }
class MS { constructor(src, pat) { this.src = src; this.pat = pat; this.level = 0; this.cap = []; this.depth = 0; } }
const isAlphaC = c => (c >= 65 && c <= 90) || (c >= 97 && c <= 122), isDigitC = c => c >= 48 && c <= 57;
function matchClass(c, cl) {
  let res;
  switch (cl | 32) {
    case 97: res = isAlphaC(c); break; case 99: res = c < 32 || c === 127; break; case 100: res = isDigitC(c); break;
    case 103: res = c > 32 && c < 127; break; case 108: res = c >= 97 && c <= 122; break;
    case 112: res = (c >= 33 && c <= 47) || (c >= 58 && c <= 64) || (c >= 91 && c <= 96) || (c >= 123 && c <= 126); break;
    case 115: res = c === 32 || (c >= 9 && c <= 13); break; case 117: res = c >= 65 && c <= 90; break;
    case 119: res = isAlphaC(c) || isDigitC(c); break; case 120: res = isDigitC(c) || (c >= 65 && c <= 70) || (c >= 97 && c <= 102); break;
    default: return cl === c;
  }
  if (cl >= 65 && cl <= 90) res = !res; return res;
}
function classEnd(ms, p) {
  const pat = ms.pat; if (p >= pat.length) patError('malformed pattern'); const c = pat[p++];
  if (c === '%') { if (p >= pat.length) patError("malformed pattern (ends with '%')"); return p + 1; }
  if (c === '[') { if (pat[p] === '^') p++; do { if (p >= pat.length) patError("malformed pattern (missing ']')"); const cc = pat[p++]; if (cc === '%') p++; } while (pat[p] !== ']'); return p + 1; }
  return p;
}
function matchBracket(ms, c, p, ec) {
  const pat = ms.pat; let sig = true; if (pat[p + 1] === '^') { sig = false; p++; }
  while (++p < ec) {
    if (pat[p] === '%') { p++; if (matchClass(c, pat.charCodeAt(p))) return sig; }
    else if (pat[p + 1] === '-' && p + 2 < ec) { p += 2; if (pat.charCodeAt(p - 2) <= c && c <= pat.charCodeAt(p)) return sig; }
    else if (pat.charCodeAt(p) === c) return sig;
  }
  return !sig;
}
function singleMatch(ms, s, p, ep) {
  if (s >= ms.src.length) return false; const c = ms.src.charCodeAt(s);
  switch (ms.pat[p]) { case '.': return true; case '%': return matchClass(c, ms.pat.charCodeAt(p + 1)); case '[': return matchBracket(ms, c, p, ep - 1); default: return ms.pat.charCodeAt(p) === c; }
}
function doMatch(ms, s, p) {
  if (ms.depth++ > 190) patError('pattern too complex');
  try {
    const pat = ms.pat, plen = pat.length, src = ms.src;
    for (;;) {
      if (p === plen) return s;
      const pc = pat[p];
      if (pc === '(') { return startCapture(ms, s, pat[p + 1] === ')' ? p + 2 : p + 1, pat[p + 1] === ')' ? CAP_POS : CAP_UNF); }
      if (pc === ')') return endCapture(ms, s, p + 1);
      if (pc === '$' && p + 1 === plen) return s === src.length ? s : -1;
      if (pc === '%') {
        const nx = pat[p + 1];
        if (nx === 'b') {
          if (p + 3 >= plen) patError('missing arguments to %b'); if (s >= src.length || src[s] !== pat[p + 2]) return -1;
          const b = pat[p + 2], e = pat[p + 3]; let cont = 1, i = s + 1, r = -1;
          while (i < src.length) { const c = src[i]; if (c === e) { if (--cont === 0) { r = i + 1; break; } } else if (c === b) cont++; i++; }
          if (r !== -1) { s = r; p += 4; continue; } return -1;
        }
        if (nx === 'f') {
          p += 2; if (pat[p] !== '[') patError("missing '[' after '%f' in pattern");
          const ep = classEnd(ms, p); const prev = s === 0 ? 0 : src.charCodeAt(s - 1), cur = s < src.length ? src.charCodeAt(s) : 0;
          if (!matchBracket(ms, prev, p, ep - 1) && matchBracket(ms, cur, p, ep - 1)) { p = ep; continue; } return -1;
        }
        if (nx >= '0' && nx <= '9') {
          const l = nx.charCodeAt(0) - 49; if (l < 0 || l >= ms.level || ms.cap[l].len === CAP_UNF) patError('invalid capture index %' + (l + 1));
          const cp = ms.cap[l]; const len = cp.len;
          if (src.length - s >= len && src.substr(cp.init, len) === src.substr(s, len)) { s += len; p += 2; continue; } return -1;
        }
      }
      const ep = classEnd(ms, p), epc = pat[ep];
      if (!singleMatch(ms, s, p, ep)) { if (epc === '*' || epc === '?' || epc === '-') { p = ep + 1; continue; } return -1; }
      switch (epc) {
        case '?': { const r = doMatch(ms, s + 1, ep + 1); if (r !== -1) return r; p = ep + 1; continue; }
        case '+': s++; // fallthrough
        case '*': { let i = 0; while (singleMatch(ms, s + i, p, ep)) i++; while (i >= 0) { const r = doMatch(ms, s + i, ep + 1); if (r !== -1) return r; i--; } return -1; }
        case '-': for (;;) { const r = doMatch(ms, s, ep + 1); if (r !== -1) return r; if (singleMatch(ms, s, p, ep)) s++; else return -1; }
        default: s++; p = ep; continue;
      }
    }
  } finally { ms.depth--; }
}
function startCapture(ms, s, p, what) { ms.cap[ms.level] = { init: s, len: what }; ms.level++; const r = doMatch(ms, s, p); if (r === -1) ms.level--; return r; }
function endCapture(ms, s, p) {
  let l = -1; for (let lv = ms.level - 1; lv >= 0; lv--) if (ms.cap[lv].len === CAP_UNF) { l = lv; break; }
  if (l < 0) patError('invalid pattern capture');
  ms.cap[l].len = s - ms.cap[l].init; const r = doMatch(ms, s, p); if (r === -1) ms.cap[l].len = CAP_UNF; return r;
}
function getCapture(ms, i, s, e) {
  if (i >= ms.level) { if (i === 0) return ms.src.slice(s, e); patError('invalid capture index %' + (i + 1)); }
  const c = ms.cap[i]; if (c.len === CAP_UNF) patError('unfinished capture');
  return c.len === CAP_POS ? c.init + 1 : ms.src.substr(c.init, c.len);
}
function getCaptures(ms, s, e, wholeIfNone) { const n = (ms.level === 0 && wholeIfNone) ? 1 : ms.level; const out = []; for (let i = 0; i < n; i++) out.push(getCapture(ms, i, s, e)); return out; }
const PAT_SPECIALS = /[\^$*+?.()[\]%-]/;
function posRel(i, len) { return i >= 0 ? i : (-i > len ? 0 : len + i + 1); }
function strFindAux(find, s, pat, init, plain) {
  const ls = s.length; init = init === undefined ? 1 : posRel(init, ls); if (init < 1) init = 1;
  if (init > ls + 1) return [undefined];
  if (find && (truthy(plain) || !PAT_SPECIALS.test(pat))) { const idx = s.indexOf(pat, init - 1); return idx >= 0 ? [idx + 1, idx + pat.length] : [undefined]; }
  const anchor = pat[0] === '^'; const p0 = anchor ? 1 : 0; let s1 = init - 1;
  do {
    const ms = new MS(s, pat); const e = doMatch(ms, s1, p0);
    if (e !== -1) return find ? [s1 + 1, e, ...getCaptures(ms, s1, e, false)] : getCaptures(ms, s1, e, true);
    s1++;
  } while (s1 <= ls && !anchor);
  return [undefined];
}
function fmtG(x, prec, alt, upper) {
  if (prec === 0) prec = 1; if (x === 0) return '0';
  const exp = Math.floor(Math.log10(Math.abs(x))); let s;
  if (exp < -4 || exp >= prec) { s = x.toExponential(prec - 1); let [m, e] = s.split('e'); if (!alt && m.includes('.')) m = m.replace(/\.?0+$/, ''); const sg = e[0] === '-' ? '-' : '+'; e = e.replace(/^[+-]/, ''); if (e.length < 2) e = '0' + e; s = m + 'e' + sg + e; }
  else { s = x.toFixed(Math.max(0, prec - 1 - exp)); if (!alt && s.includes('.')) s = s.replace(/\.?0+$/, ''); }
  return upper ? s.toUpperCase() : s;
}
function strFormat(vm, fmt, args) {
  let ai = 0;
  return fmt.replace(/%([-+ #0]*)(\d+)?(?:\.(\d+))?([a-zA-Z%])/g, (m, flags, width, prec, conv) => {
    if (conv === '%') return '%';
    const idx = ai++; const arg = args[idx]; let s;
    const needNum = () => { const n = vm.tonum(arg); if (n === undefined) throw vm.rt("bad argument #" + (idx + 2) + " to 'format' (number expected, got " + (arg === undefined ? 'no value' : typeOf(arg)) + ')'); return n; };
    switch (conv) {
      case 'd': case 'i': { const n = Math.trunc(needNum()); s = String(Math.abs(n)); if (prec !== undefined) s = s.padStart(+prec, '0'); s = (n < 0 ? '-' : flags.includes('+') ? '+' : flags.includes(' ') ? ' ' : '') + s; break; }
      case 'u': s = String(Math.abs(Math.trunc(needNum()))); break;
      case 'x': s = (Math.trunc(needNum()) >>> 0).toString(16); if (flags.includes('#')) s = '0x' + s; break;
      case 'X': s = (Math.trunc(needNum()) >>> 0).toString(16).toUpperCase(); if (flags.includes('#')) s = '0X' + s; break;
      case 'o': s = (Math.trunc(needNum()) >>> 0).toString(8); break;
      case 'c': s = String.fromCharCode(needNum()); break;
      case 'e': case 'E': { const n = needNum(); s = n.toExponential(prec === undefined ? 6 : +prec).replace(/e([+-])(\d)$/, 'e$10$2'); if (conv === 'E') s = s.toUpperCase(); if (n >= 0 && flags.includes('+')) s = '+' + s; break; }
      case 'f': case 'F': { const n = needNum(); s = Number.isFinite(n) ? n.toFixed(prec === undefined ? 6 : +prec) : numToStr(n); if (n >= 0 && flags.includes('+')) s = '+' + s; else if (n >= 0 && flags.includes(' ')) s = ' ' + s; break; }
      case 'g': case 'G': { const n = needNum(); s = Number.isFinite(n) ? fmtG(n, prec === undefined ? 6 : +prec, flags.includes('#'), conv === 'G') : numToStr(n); break; }
      case 's': s = vm.tostr(arg); if (prec !== undefined) s = s.slice(0, +prec); break;
      case 'q': s = '"' + vm.tostr(arg).replace(/[\\"]/g, '\\$&').replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\0/g, '\\0') + '"'; break;
      default: throw vm.rt("invalid conversion '%" + conv + "' to 'format'");
    }
    if (width !== undefined && s.length < +width) {
      if (flags.includes('-')) s = s.padEnd(+width);
      else if (flags.includes('0') && 'diuxXfFeEgGo'.includes(conv)) { const sign = /^[+-]/.test(s) ? s[0] : ''; s = sign + s.slice(sign.length).padStart(+width - sign.length, '0'); }
      else s = s.padStart(+width);
    }
    return s;
  });
}

// ---------- PRNG ----------
function makeRng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
// ruído de Perlin 3D (math.noise)
const PERM = (() => { const p = []; const r = makeRng(1337); const a = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } for (let i = 0; i < 512; i++) p[i] = a[i & 255]; return p; })();
function perlin(x, y, z) {
  const X = Math.floor(x) & 255, Y = Math.floor(y) & 255, Z = Math.floor(z) & 255; x -= Math.floor(x); y -= Math.floor(y); z -= Math.floor(z);
  const f = t => t * t * t * (t * (t * 6 - 15) + 10), l = (t, a, b) => a + t * (b - a);
  const g = (h, x, y, z) => { h &= 15; const u = h < 8 ? x : y, v = h < 4 ? y : (h === 12 || h === 14 ? x : z); return ((h & 1) ? -u : u) + ((h & 2) ? -v : v); };
  const u = f(x), v = f(y), w = f(z), P = PERM;
  const A = P[X] + Y, AA = P[A] + Z, AB = P[A + 1] + Z, B = P[X + 1] + Y, BA = P[B] + Z, BB = P[B + 1] + Z;
  return l(w, l(v, l(u, g(P[AA], x, y, z), g(P[BA], x - 1, y, z)), l(u, g(P[AB], x, y - 1, z), g(P[BB], x - 1, y - 1, z))), l(v, l(u, g(P[AA + 1], x, y, z - 1), g(P[BA + 1], x - 1, y, z - 1)), l(u, g(P[AB + 1], x, y - 1, z - 1), g(P[BB + 1], x - 1, y - 1, z - 1))));
}

// ---------- instalação ----------
function installStdlib(vm) {
  const G = vm.globals; const T = () => vm.newTable();
  const reg = (tbl, name, fn) => { tbl.set(name, fn); return fn; };
  const argErr = (n, fname, msg) => vm.rt('bad argument #' + n + " to '" + fname + "' (" + msg + ')');
  const chkNum = (v, n, fname) => { if (typeof v === 'number') return v; const x = typeof v === 'string' ? strToNum(v) : undefined; if (x === undefined) throw argErr(n, fname, 'number expected, got ' + (v === undefined ? 'no value' : typeOf(v))); return x; };
  const chkTbl = (v, n, fname) => { if (!(v instanceof LuaTable)) throw argErr(n, fname, 'table expected, got ' + (v === undefined ? 'no value' : typeOf(v))); return v; };
  const chkStr = (v, n, fname) => { if (typeof v === 'string') return v; if (typeof v === 'number') return numToStr(v); throw argErr(n, fname, 'string expected, got ' + (v === undefined ? 'no value' : typeOf(v))); };
  vm.chk = { num: chkNum, tbl: chkTbl, str: chkStr, err: argErr };

  // ---- base
  G.set('_G', G); G.set('_VERSION', 'Luau (WebBlox)');
  reg(G, 'print', (...a) => { vm.onPrint('print', a.map(x => vm.tostr(x)).join('\t')); });
  reg(G, 'warn', (...a) => { vm.onPrint('warn', a.map(x => vm.tostr(x)).join(' ')); });
  reg(G, 'type', (v) => typeOf(v));
  reg(G, 'typeof', (v) => typeofRb(v));
  reg(G, 'tostring', (v) => vm.tostr(v));
  reg(G, 'tonumber', (v, base) => {
    if (base !== undefined) { const b = chkNum(base, 2, 'tonumber'); const s = String(v).trim().toLowerCase(); const re = new RegExp('^-?[0-9a-z]+$'); if (!re.test(s)) return undefined; const r = parseInt(s, b); return Number.isNaN(r) ? undefined : r; }
    return typeof v === 'number' ? v : typeof v === 'string' ? strToNum(v) : undefined;
  });
  reg(G, 'rawget', (t, k) => t instanceof LuaTable ? t.get(k) : undefined);
  reg(G, 'rawset', (t, k, v) => { t.set(k, v); return t; });
  reg(G, 'rawequal', (a, b) => a === b);
  reg(G, 'rawlen', (t) => t instanceof LuaTable ? t.length() : String(t).length);
  reg(G, 'setmetatable', (t, mt) => {
    chkTbl(t, 1, 'setmetatable'); if (t.mt && t.mt.get('__metatable') !== undefined) throw vm.rt('cannot change a protected metatable');
    if (mt !== undefined && !(mt instanceof LuaTable)) throw argErr(2, 'setmetatable', 'nil or table expected'); t.mt = mt; return t;
  });
  reg(G, 'getmetatable', (t) => { if (t instanceof LuaTable) { if (!t.mt) return undefined; const p = t.mt.get('__metatable'); return p !== undefined ? p : t.mt; } if (typeof t === 'string') { const m = T(); m.set('__index', vm.stringLib); return m; } return undefined; });
  reg(G, 'assert', (v, msg, ...rest) => { if (!truthy(v)) throw new LuaError(msg === undefined ? 'assertion failed!' : msg); return [v, msg, ...rest]; });
  reg(G, 'error', (msg, level) => { if (typeof msg === 'string' && level !== 0) msg = vm.pos() + msg; throw new LuaError(msg); });
  reg(G, 'select', (n, ...a) => { if (n === '#') return a.length; n = chkNum(n, 1, 'select'); if (n < 0) n = a.length + n; else n = n - 1; if (n < 0) throw argErr(1, 'select', 'index out of range'); return a.slice(n); });
  reg(G, 'unpack', (t, i, j) => unpackT(t, i, j));
  function unpackT(t, i, j) { chkTbl(t, 1, 'unpack'); i = i === undefined ? 1 : i; j = j === undefined ? t.length() : j; const o = []; if (j - i > 1e6) throw vm.rt('too many results to unpack'); for (let k = i; k <= j; k++) o.push(vm.index(t, k)); return o; }
  vm.nextFn = reg(G, 'next', (t, k) => { chkTbl(t, 1, 'next'); const r = t.next(k); return r === undefined ? [undefined] : r; });
  vm.ipairsIter = (t, i) => { i = i + 1; const v = vm.index(t, i); return v === undefined ? [undefined] : [i, v]; };
  reg(G, 'pairs', (t) => { if (t instanceof LuaTable && t.mt) { const m = t.mt.get('__pairs'); if (m !== undefined) return vm.callSync(m, [t]).slice(0, 3); } chkTbl(t, 1, 'pairs'); return [vm.nextFn, t, undefined]; });
  reg(G, 'ipairs', (t) => { if (t === undefined) throw argErr(1, 'ipairs', 'table expected, got nil'); return [vm.ipairsIter, t, 0]; });
  reg(G, 'pcall', function* (f, ...args) {
    const saveTh = vm.th, depth = saveTh ? saveTh.depth : 0;
    try { return [true, ...(yield* vm.call(f, args))]; }
    catch (e) { if (e instanceof KillError) throw e; if (saveTh) saveTh.depth = depth; return [false, vm.errValue(e)]; }
  });
  reg(G, 'xpcall', function* (f, handler, ...args) {
    const saveTh = vm.th, depth = saveTh ? saveTh.depth : 0;
    try { return [true, ...(yield* vm.call(f, args))]; }
    catch (e) { if (e instanceof KillError) throw e; if (saveTh) saveTh.depth = depth; return [false, ...(yield* vm.call(handler, [vm.errValue(e)]))]; }
  });
  reg(G, 'collectgarbage', (opt) => opt === 'count' ? 0 : 0);
  reg(G, 'newproxy', () => T());

  // ---- string
  const S = vm.stringLib; G.set('string', S);
  const strIdx = (i, len) => i >= 0 ? i : len + i + 1;
  reg(S, 'len', (s) => chkStr(s, 1, 'len').length);
  reg(S, 'sub', (s, i, j) => { s = chkStr(s, 1, 'sub'); const l = s.length; i = i === undefined ? 1 : Math.trunc(strIdx(chkNum(i, 2, 'sub'), l)); j = j === undefined ? l : Math.trunc(strIdx(chkNum(j, 3, 'sub'), l)); if (i < 1) i = 1; if (j > l) j = l; return i > j ? '' : s.slice(i - 1, j); });
  reg(S, 'upper', (s) => chkStr(s, 1, 'upper').toUpperCase());
  reg(S, 'lower', (s) => chkStr(s, 1, 'lower').toLowerCase());
  reg(S, 'rep', (s, n, sep) => { s = chkStr(s, 1, 'rep'); n = Math.floor(chkNum(n, 2, 'rep')); if (n <= 0) return ''; if ((s.length + (sep ? sep.length : 0)) * n > vm.limits.strLen) throw new KillError('Limite de memória: string.rep muito grande'); return sep ? Array(n).fill(s).join(sep) : s.repeat(n); });
  reg(S, 'reverse', (s) => chkStr(s, 1, 'reverse').split('').reverse().join(''));
  reg(S, 'byte', (s, i, j) => { s = chkStr(s, 1, 'byte'); i = i === undefined ? 1 : strIdx(i, s.length); j = j === undefined ? i : strIdx(j, s.length); const o = []; for (let k = Math.max(i, 1); k <= Math.min(j, s.length); k++) o.push(s.charCodeAt(k - 1)); return o; });
  reg(S, 'char', (...a) => String.fromCharCode(...a.map((x, i) => chkNum(x, i + 1, 'char'))));
  reg(S, 'format', (fmt, ...a) => strFormat(vm, chkStr(fmt, 1, 'format'), a));
  reg(S, 'find', (s, p, init, plain) => strFindAux(true, chkStr(s, 1, 'find'), chkStr(p, 2, 'find'), init, plain));
  reg(S, 'match', (s, p, init) => strFindAux(false, chkStr(s, 1, 'match'), chkStr(p, 2, 'match'), init));
  reg(S, 'split', (s, sep) => { s = chkStr(s, 1, 'split'); sep = sep === undefined ? ',' : chkStr(sep, 2, 'split'); const t = T(); const parts = sep === '' ? s.split('') : s.split(sep); parts.forEach((x, i) => t.set(i + 1, x)); return t; });
  reg(S, 'gmatch', (s, p) => {
    s = chkStr(s, 1, 'gmatch'); p = chkStr(p, 2, 'gmatch'); let pos = 0, last = -1;
    return () => {
      while (pos <= s.length) { const ms = new MS(s, p); const e = doMatch(ms, pos, 0); if (e !== -1 && e !== last) { const st = pos; pos = last = e; return getCaptures(ms, st, e, true); } pos++; }
      return [undefined];
    };
  });
  reg(S, 'gsub', (s, p, repl, maxN) => {
    s = chkStr(s, 1, 'gsub'); p = chkStr(p, 2, 'gsub'); const anchor = p[0] === '^'; const p0 = anchor ? 1 : 0;
    const rt = typeOf(repl); if (!(rt === 'string' || rt === 'number' || rt === 'table' || rt === 'function')) throw argErr(3, 'gsub', 'string/function/table expected, got ' + (repl === undefined ? 'no value' : rt));
    const max = maxN === undefined ? Infinity : maxN; let src = 0, n = 0, out = '', last = -1;
    while (n < max) {
      const ms = new MS(s, p); const e = doMatch(ms, src, p0);
      if (e !== -1 && e !== last) {
        n++; const caps = getCaptures(ms, src, e, true); const whole = s.slice(src, e); let rep;
        if (rt === 'string' || rt === 'number') {
          rep = String(repl).replace(/%(.)/g, (m, c) => { if (c === '%') return '%'; if (c === '0') return whole; if (c >= '1' && c <= '9') { const v = caps[+c - 1]; if (v === undefined) throw vm.rt('invalid capture index %' + c + ' in replacement string'); return typeof v === 'number' ? numToStr(v) : v; } throw vm.rt("invalid use of '%' in replacement string"); });
        } else {
          const v = rt === 'table' ? vm.index(repl, caps[0]) : vm.callSync(repl, caps)[0];
          rep = v === undefined || v === false ? whole : (typeof v === 'string' || typeof v === 'number') ? (typeof v === 'number' ? numToStr(v) : v) : (() => { throw vm.rt('invalid replacement value (a ' + typeOf(v) + ')'); })();
        }
        out += rep; src = last = e;
      } else if (src < s.length) out += s[src++]; else break;
      if (anchor) break;
    }
    if (src < s.length) out += s.slice(src);
    return [out, n];
  });

  // ---- table
  const Tb = T(); G.set('table', Tb);
  Tb.set('insert', (...args) => {
    const t = chkTbl(args[0], 1, 'insert'); const n = t.length();
    if (args.length === 2) { t.set(n + 1, args[1]); return; }
    if (args.length !== 3) throw vm.rt("wrong number of arguments to 'insert'");
    const pos = chkNum(args[1], 2, 'insert'); if (pos < 1 || pos > n + 1) throw argErr(2, 'insert', 'position out of bounds');
    if (!t.mt && t.frozen === false) { t.arr.splice(pos - 1, 0, args[2]); if (args[2] === undefined) { t.arr.splice(pos - 1, 1); } return; }
    for (let i = n; i >= pos; i--) t.set(i + 1, t.get(i)); t.set(pos, args[2]);
  });
  reg(Tb, 'remove', (t, pos) => {
    chkTbl(t, 1, 'remove'); const n = t.length();
    if (pos === undefined) { if (n === 0) return undefined; const v = t.get(n); t.set(n, undefined); return v; }
    pos = chkNum(pos, 2, 'remove'); if (n === 0 && (pos === 0 || pos === n)) return undefined; if (n + 1 === pos) { const v = t.get(pos); t.set(pos, undefined); return v; }
    if (pos < 1 || pos > n + 1) throw argErr(2, 'remove', 'position out of bounds');
    if (t.frozen) throw vm.rt('Attempt to modify a readonly table');
    const v = t.arr[pos - 1]; t.arr.splice(pos - 1, 1); while (t.arr.length && t.arr[t.arr.length - 1] === undefined) t.arr.pop(); return v;
  });
  reg(Tb, 'concat', (t, sep, i, j) => {
    chkTbl(t, 1, 'concat'); sep = sep === undefined ? '' : chkStr(sep, 2, 'concat'); i = i === undefined ? 1 : i; j = j === undefined ? t.length() : j; const o = [];
    for (let k = i; k <= j; k++) { const v = t.get(k); if (typeof v === 'string') o.push(v); else if (typeof v === 'number') o.push(numToStr(v)); else throw vm.rt("invalid value (at index " + k + ") in table for 'concat'"); }
    return o.join(sep);
  });
  reg(Tb, 'unpack', (t, i, j) => unpackT(t, i, j));
  reg(Tb, 'pack', (...a) => { const t = T(); a.forEach((v, i) => t.set(i + 1, v)); t.set('n', a.length); return t; });
  reg(Tb, 'sort', (t, cmp) => {
    chkTbl(t, 1, 'sort'); if (t.frozen) throw vm.rt('Attempt to modify a readonly table');
    const a = t.arr.slice(); const less = cmp === undefined ? (x, y) => vm.lt(x, y) : (x, y) => truthy(vm.callSync(cmp, [x, y])[0]);
    a.sort((x, y) => less(x, y) ? -1 : less(y, x) ? 1 : 0); t.arr = a;
  });
  reg(Tb, 'find', (t, v, init) => { chkTbl(t, 1, 'find'); for (let i = init === undefined ? 1 : init; i <= t.length(); i++) if (vm.eq(t.get(i), v)) return i; return [undefined]; });
  reg(Tb, 'clear', (t) => { chkTbl(t, 1, 'clear'); t.arr = []; t.hash = null; t._keys = null; });
  reg(Tb, 'clone', (t) => { chkTbl(t, 1, 'clone'); const c = T(); c.arr = t.arr.slice(); if (t.hash) c.hash = new Map(t.hash); c.mt = t.mt; return c; });
  reg(Tb, 'create', (n, v) => { const t = T(); if (v !== undefined) for (let i = 1; i <= n; i++) t.set(i, v); return t; });
  reg(Tb, 'freeze', (t) => { chkTbl(t, 1, 'freeze').frozen = true; return t; });
  reg(Tb, 'isfrozen', (t) => !!(t instanceof LuaTable && t.frozen));
  reg(Tb, 'getn', (t) => t.length());
  reg(Tb, 'move', (a1, f, e, t, a2) => { a2 = a2 || a1; if (e >= f) { const tmp = []; for (let i = f; i <= e; i++) tmp.push(a1.get(i)); tmp.forEach((v, k) => a2.set(t + k, v)); } return a2; });

  // ---- math
  const M = T(); G.set('math', M); let rng = makeRng(Date.now() & 0xffffffff);
  M.set('pi', Math.PI); M.set('huge', Infinity); M.set('maxinteger', Number.MAX_SAFE_INTEGER); M.set('mininteger', Number.MIN_SAFE_INTEGER);
  for (const f of ['abs', 'ceil', 'floor', 'sqrt', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'exp', 'sinh', 'cosh', 'tanh', 'log10', 'log2']) reg(M, f, (x) => Math[f](chkNum(x, 1, f)));
  reg(M, 'log', (x, b) => b === undefined ? Math.log(chkNum(x, 1, 'log')) : Math.log(x) / Math.log(b));
  reg(M, 'atan2', (y, x) => Math.atan2(y, x)); reg(M, 'pow', (a, b) => Math.pow(a, b));
  reg(M, 'fmod', (a, b) => a % b); reg(M, 'modf', (x) => { const i = Math.trunc(x); return [i, x - i]; });
  reg(M, 'rad', (x) => x * Math.PI / 180); reg(M, 'deg', (x) => x * 180 / Math.PI);
  reg(M, 'max', (...a) => { if (!a.length) throw argErr(1, 'max', 'number expected, got no value'); return Math.max(...a.map((x, i) => chkNum(x, i + 1, 'max'))); });
  reg(M, 'min', (...a) => { if (!a.length) throw argErr(1, 'min', 'number expected, got no value'); return Math.min(...a.map((x, i) => chkNum(x, i + 1, 'min'))); });
  reg(M, 'clamp', (x, lo, hi) => { chkNum(x, 1, 'clamp'); return x < lo ? lo : x > hi ? hi : x; });
  reg(M, 'sign', (x) => x > 0 ? 1 : x < 0 ? -1 : 0);
  reg(M, 'round', (x) => x < 0 ? -Math.round(-x) : Math.round(x));
  reg(M, 'lerp', (a, b, t) => a + (b - a) * t);
  reg(M, 'noise', (x, y = 0, z = 0) => perlin(x, y, z));
  reg(M, 'randomseed', (s) => { rng = makeRng(Math.floor(chkNum(s, 1, 'randomseed'))); });
  reg(M, 'random', (a, b) => {
    const r = rng(); if (a === undefined) return r;
    if (b === undefined) { b = a; a = 1; } if (a > b) throw argErr(b === a ? 1 : 2, 'random', 'interval is empty'); return Math.floor(r * (b - a + 1)) + a;
  });

  // ---- os
  const OS = T(); G.set('os', OS);
  reg(OS, 'time', (t) => { if (t instanceof LuaTable) return Math.floor(new Date(t.get('year'), (t.get('month') || 1) - 1, t.get('day') || 1, t.get('hour') === undefined ? 12 : t.get('hour'), t.get('min') || 0, t.get('sec') || 0).getTime() / 1000); return Math.floor(Date.now() / 1000); });
  reg(OS, 'clock', () => performance.now() / 1000);
  reg(OS, 'difftime', (a, b) => a - b);
  reg(OS, 'date', (fmt, t) => {
    fmt = fmt === undefined ? '%c' : fmt; const utc = fmt[0] === '!'; if (utc) fmt = fmt.slice(1);
    const d = new Date((t === undefined ? Date.now() / 1000 : t) * 1000); const g = (k) => utc ? d['getUTC' + k]() : d['get' + k]();
    if (fmt.startsWith('*t')) { const r = T(); r.set('year', g('FullYear')); r.set('month', g('Month') + 1); r.set('day', g('Date')); r.set('hour', g('Hours')); r.set('min', g('Minutes')); r.set('sec', g('Seconds')); r.set('wday', g('Day') + 1); r.set('yday', 1); r.set('isdst', false); return r; }
    const p2 = (n) => String(n).padStart(2, '0');
    return fmt.replace(/%(.)/g, (m, c) => ({ Y: g('FullYear'), y: p2(g('FullYear') % 100), m: p2(g('Month') + 1), d: p2(g('Date')), H: p2(g('Hours')), M: p2(g('Minutes')), S: p2(g('Seconds')), p: g('Hours') < 12 ? 'AM' : 'PM', c: d.toString(), x: d.toLocaleDateString(), X: d.toLocaleTimeString(), '%': '%' }[c] ?? m));
  });
  reg(OS, 'getenv', () => undefined);

  // ---- bit32
  const B = T(); G.set('bit32', B); const u32 = (x) => x >>> 0;
  reg(B, 'band', (...a) => u32(a.reduce((x, y) => x & y, -1))); reg(B, 'bor', (...a) => u32(a.reduce((x, y) => x | y, 0))); reg(B, 'bxor', (...a) => u32(a.reduce((x, y) => x ^ y, 0)));
  reg(B, 'bnot', (x) => u32(~x)); reg(B, 'lshift', (x, n) => n >= 32 ? 0 : u32(x << n)); reg(B, 'rshift', (x, n) => n >= 32 ? 0 : u32(x) >>> n); reg(B, 'arshift', (x, n) => u32(x >> Math.min(n, 31)));
  reg(B, 'btest', (...a) => u32(a.reduce((x, y) => x & y, -1)) !== 0); reg(B, 'extract', (x, f, w = 1) => (u32(x) >>> f) & (w >= 32 ? 0xffffffff : ((1 << w) - 1)));
  reg(B, 'lrotate', (x, n) => u32((x << (n & 31)) | (x >>> (32 - (n & 31))))); reg(B, 'rrotate', (x, n) => u32((x >>> (n & 31)) | (x << (32 - (n & 31)))));

  // ---- utf8 (aproximação baseada em code points do JS)
  const U = T(); G.set('utf8', U);
  U.set('charpattern', '[\x00-\x7F\xC2-\xFD][\x80-\xBF]*');
  reg(U, 'char', (...a) => String.fromCodePoint(...a)); reg(U, 'len', (s) => Array.from(chkStr(s, 1, 'len')).length);
  reg(U, 'codepoint', (s, i = 1, j) => { const cs = Array.from(s); j = j === undefined ? i : j; const o = []; for (let k = i; k <= j; k++) o.push(cs[k - 1].codePointAt(0)); return o; });
  reg(U, 'codes', (s) => { const cs = Array.from(s); return [(_, i) => { if (i >= cs.length) return [undefined]; return [i + 1, cs[i].codePointAt(0)]; }, s, 0]; });

  // ---- coroutine
  const C = T(); G.set('coroutine', C);
  reg(C, 'create', (f) => new LuaThread(f));
  reg(C, 'resume', (co, ...args) => {
    if (!(co instanceof LuaThread)) throw argErr(1, 'resume', 'coroutine expected');
    const res = vm.resume(co, args);
    if (res.done) return [true, ...res.values];
    if (res.error) { if (res.error instanceof KillError) throw res.error; return [false, vm.errValue(res.error)]; }
    const y = res.yield;
    if (y && y.co) return [true, ...y.co];
    vm.settle(co, res); return [true];   // yield do agendador (task.wait dentro da corrotina)
  });
  reg(C, 'yield', function* (...a) { return yield { co: a }; });
  reg(C, 'status', (co) => co.status);
  reg(C, 'isyieldable', () => !!vm.th);
  reg(C, 'running', () => [vm.th, !vm.th]);
  reg(C, 'close', (co) => { co.status = 'dead'; return true; });
  reg(C, 'wrap', (f) => {
    const co = new LuaThread(f);
    return (...args) => {
      const res = vm.resume(co, args);
      if (res.done) return res.values;
      if (res.error) { if (res.error instanceof KillError) throw res.error; const v = vm.errValue(res.error); throw new LuaError(v); }
      if (res.yield && res.yield.co) return res.yield.co;
      vm.settle(co, res); return [];
    };
  });

  // ---- task / wait
  const K = T(); G.set('task', K);
  const asThread = (f) => f instanceof LuaThread ? f : new LuaThread(f);
  reg(K, 'wait', function* (s) { const dt = yield { wait: s === undefined ? 0 : chkNum(s, 1, 'wait') }; return [dt, vm.time]; });
  reg(K, 'spawn', (f, ...a) => { if (typeof f !== 'function' && !(f instanceof LuaFunction) && !(f instanceof LuaThread)) throw argErr(1, 'spawn', 'function or thread expected'); return vm.spawn(asThread(f), a); });
  reg(K, 'defer', (f, ...a) => vm.defer(asThread(f), a));
  reg(K, 'delay', (t, f, ...a) => vm.spawn(delayThread(vm, t, f, a), []));
  reg(K, 'cancel', (th) => { if (th instanceof LuaThread) { th.status = 'dead'; vm.waiting = vm.waiting.filter(x => x !== th); } });
  reg(K, 'synchronize', () => undefined); reg(K, 'desynchronize', () => undefined);
  reg(G, 'wait', function* (s) { const dt = yield { wait: s === undefined ? 0 : s }; return [dt, vm.time]; });
  reg(G, 'spawn', (f, ...a) => vm.spawn(asThread(f), a)); reg(G, 'delay', (t, f, ...a) => vm.spawn(delayThread(vm, t, f, a), []));
  reg(G, 'tick', () => Date.now() / 1000); reg(G, 'time', () => vm.time); reg(G, 'elapsedTime', () => vm.time); reg(G, 'gcinfo', () => 0);

  // ---- debug
  const D = T(); G.set('debug', D);
  reg(D, 'traceback', (msg) => (msg === undefined ? '' : vm.tostr(msg) + '\n') + 'stack traceback:\n\t[WebBlox] traceback indisponível');
  reg(D, 'profilebegin', () => undefined); reg(D, 'profileend', () => undefined);
  reg(D, 'info', () => undefined);
}
// thread helper para task.delay: uma LuaThread cuja função é nativa-generator
function delayThread(vm, t, f, a) {
  const th = new LuaThread(function* () { yield { wait: t }; return yield* vm.call(f, a); });
  return th;
}
