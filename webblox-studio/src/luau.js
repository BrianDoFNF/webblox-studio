// ============================================================================
// LUAU — lexer, parser e interpretador próprio (sem eval / sem new Function).
// Scripts do jogo NUNCA viram código JS: são AST interpretada com limites de
// passos, tempo, profundidade e memória aproximada.
// Desvio conhecido: strings são UTF-16 do JS (não bytes). Sem buffer/vector nativo.
// ============================================================================

class LuaSyntaxError extends Error {}
class LuaError { constructor(value, trace) { this.value = value; this.trace = trace; } }
class KillError { constructor(msg) { this.message = msg; } }   // não capturável por pcall

// ---------------------------------------------------------------- LEXER
const KW = new Set(['and', 'break', 'do', 'else', 'elseif', 'end', 'false', 'for', 'function', 'if', 'in', 'local', 'nil', 'not', 'or', 'repeat', 'return', 'then', 'true', 'until', 'while']);
const OPS3 = ['...', '..=', '//='];
const OPS2 = ['==', '~=', '<=', '>=', '..', '//', '::', '->', '+=', '-=', '*=', '/=', '%=', '^='];
const isDigit = c => c >= 48 && c <= 57;
const isIdStart = c => (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95;
const isIdChar = c => isIdStart(c) || isDigit(c);

function lex(src, chunk) {
  const toks = []; let i = 0, line = 1; const n = src.length;
  const err = (m) => { throw new LuaSyntaxError(chunk + ':' + line + ': ' + m); };
  const push = (type, v, extra) => { const t = { type, v, line }; if (extra) Object.assign(t, extra); toks.push(t); };
  if (src.startsWith('#!')) { while (i < n && src[i] !== '\n') i++; }
  const longBracket = (start) => { // retorna {end,level} se src[start..] abre um long bracket
    let j = start + 1, lvl = 0; while (src[j] === '=') { lvl++; j++; }
    return src[j] === '[' ? { open: j + 1, level: lvl } : null;
  };
  const readLong = (open, level) => {
    const close = ']' + '='.repeat(level) + ']'; const e = src.indexOf(close, open);
    if (e < 0) err('unfinished long string/comment');
    let s = src.slice(open, e); for (const ch of s) if (ch === '\n') line++;
    if (s[0] === '\n') s = s.slice(1); else if (s.startsWith('\r\n')) s = s.slice(2);
    i = e + close.length; return s;
  };
  while (i < n) {
    const c = src.charCodeAt(i);
    if (c === 10) { line++; i++; continue; }
    if (c === 32 || c === 9 || c === 13) { i++; continue; }
    if (c === 45 && src.charCodeAt(i + 1) === 45) { // comentário
      i += 2;
      if (src[i] === '[') { const lb = longBracket(i); if (lb) { readLong(lb.open, lb.level); continue; } }
      while (i < n && src[i] !== '\n') i++; continue;
    }
    if (c === 64) { i++; while (i < n && isIdChar(src.charCodeAt(i))) i++; continue; } // @native etc.
    if (isIdStart(c)) {
      let j = i + 1; while (j < n && isIdChar(src.charCodeAt(j))) j++;
      const w = src.slice(i, j); i = j; push(KW.has(w) ? 'kw' : 'name', w); continue;
    }
    if (isDigit(c) || (c === 46 && isDigit(src.charCodeAt(i + 1)))) {
      let j = i, v;
      if (c === 48 && (src[i + 1] === 'x' || src[i + 1] === 'X')) { j = i + 2; while (/[0-9a-fA-F_]/.test(src[j] || '')) j++; v = parseInt(src.slice(i + 2, j).replace(/_/g, ''), 16); }
      else if (c === 48 && (src[i + 1] === 'b' || src[i + 1] === 'B')) { j = i + 2; while (/[01_]/.test(src[j] || '')) j++; v = parseInt(src.slice(i + 2, j).replace(/_/g, ''), 2); }
      else {
        while (isDigit(src.charCodeAt(j)) || src[j] === '_') j++;
        if (src[j] === '.') { j++; while (isDigit(src.charCodeAt(j)) || src[j] === '_') j++; }
        if (src[j] === 'e' || src[j] === 'E') { let k = j + 1; if (src[k] === '+' || src[k] === '-') k++; if (isDigit(src.charCodeAt(k))) { j = k; while (isDigit(src.charCodeAt(j))) j++; } }
        v = Number(src.slice(i, j).replace(/_/g, ''));
      }
      if (Number.isNaN(v)) err('malformed number near ' + src.slice(i, j));
      i = j; push('num', v); continue;
    }
    if (c === 34 || c === 39) { // string "..." '...'
      const q = c; let j = i + 1, out = '';
      for (;;) {
        if (j >= n) err('unfinished string');
        const d = src.charCodeAt(j);
        if (d === q) { j++; break; }
        if (d === 10) err('unfinished string');
        if (d === 92) {
          j++; const e = src[j];
          switch (e) {
            case 'n': out += '\n'; j++; break; case 't': out += '\t'; j++; break; case 'r': out += '\r'; j++; break;
            case 'a': out += '\x07'; j++; break; case 'b': out += '\b'; j++; break; case 'f': out += '\f'; j++; break; case 'v': out += '\v'; j++; break;
            case '\n': out += '\n'; line++; j++; break;
            case 'x': out += String.fromCharCode(parseInt(src.substr(j + 1, 2), 16)); j += 3; break;
            case 'z': j++; while (/\s/.test(src[j] || '')) { if (src[j] === '\n') line++; j++; } break;
            case 'u': { const e2 = src.indexOf('}', j); out += String.fromCodePoint(parseInt(src.slice(j + 2, e2), 16)); j = e2 + 1; break; }
            default:
              if (isDigit(e.charCodeAt(0))) { let k = j, num = ''; while (k < j + 3 && isDigit(src.charCodeAt(k))) num += src[k++]; out += String.fromCharCode(parseInt(num, 10)); j = k; }
              else { out += e; j++; }
          }
        } else { out += src[j]; j++; }
      }
      i = j; push('str', out); continue;
    }
    if (c === 96) { // `interpolada {expr}`
      let j = i + 1; const parts = []; let cur = '';
      for (;;) {
        if (j >= n) err('unfinished string');
        const ch = src[j];
        if (ch === '`') { j++; break; }
        if (ch === '\\') { const e = src[j + 1]; cur += e === 'n' ? '\n' : e === 't' ? '\t' : e; j += 2; continue; }
        if (ch === '{') {
          let depth = 1, k = j + 1; while (k < n && depth > 0) { if (src[k] === '{') depth++; else if (src[k] === '}') depth--; k++; }
          if (cur) parts.push({ s: cur }); cur = ''; parts.push({ expr: src.slice(j + 1, k - 1), line }); j = k; continue;
        }
        if (ch === '\n') line++; cur += ch; j++;
      }
      if (cur) parts.push({ s: cur }); i = j; push('istr', parts); continue;
    }
    if (c === 91) { const lb = longBracket(i); if (lb) { const startLine = line; const s = readLong(lb.open, lb.level); toks.push({ type: 'str', v: s, line: startLine }); continue; } }
    const s3 = src.substr(i, 3), s2 = src.substr(i, 2);
    if (OPS3.includes(s3)) { push('op', s3); i += 3; continue; }
    if (OPS2.includes(s2)) { push('op', s2); i += 2; continue; }
    push('op', src[i]); i++;
  }
  push('eof', '<eof>');
  return toks;
}

// ---------------------------------------------------------------- PARSER
const BINPRI = { 'or': [1, 1], 'and': [2, 2], '<': [3, 3], '>': [3, 3], '<=': [3, 3], '>=': [3, 3], '~=': [3, 3], '==': [3, 3], '..': [9, 8], '+': [10, 10], '-': [10, 10], '*': [11, 11], '/': [11, 11], '//': [11, 11], '%': [11, 11], '^': [14, 13] };
const UNPRI = 12;
const COMPOUND = { '+=': '+', '-=': '-', '*=': '*', '/=': '/', '//=': '//', '%=': '%', '^=': '^', '..=': '..' };

class Parser {
  constructor(src, chunk) { this.chunk = chunk; this.toks = lex(src, chunk); this.p = 0; this.t = this.toks[0]; this.funcDepth = 0; }
  next() { const t = this.t; this.p++; this.t = this.toks[this.p] || this.toks[this.toks.length - 1]; return t; }
  peek(k = 1) { return this.toks[Math.min(this.p + k, this.toks.length - 1)]; }
  err(msg, t = this.t) { throw new LuaSyntaxError(this.chunk + ':' + t.line + ': ' + msg); }
  isOp(v) { return this.t.type === 'op' && this.t.v === v; }
  isKw(v) { return this.t.type === 'kw' && this.t.v === v; }
  accOp(v) { if (this.isOp(v)) { this.next(); return true; } return false; }
  accKw(v) { if (this.isKw(v)) { this.next(); return true; } return false; }
  expOp(v) { if (!this.accOp(v)) this.err("Expected '" + v + "', got '" + this.t.v + "'"); }
  expKw(v, open, line) { if (!this.accKw(v)) this.err("Expected '" + v + "'" + (open ? " (to close '" + open + "' at line " + line + ')' : '') + ", got '" + this.t.v + "'"); }
  name() { if (this.t.type !== 'name') this.err("Expected identifier, got '" + this.t.v + "'"); return this.next().v; }

  // ---- tipos (descartados) ----
  skipBalanced(open, close) {
    let d = 0;
    do { if (this.t.type === 'eof') this.err('unbalanced type annotation'); if (this.isOp(open)) d++; else if (this.isOp(close)) d--; this.next(); } while (d > 0);
  }
  skipType() { this.skipSimpleType(); while (this.isOp('|') || this.isOp('&')) { this.next(); this.skipSimpleType(); } }
  skipSimpleType() {
    if (this.isOp('<')) this.skipBalanced('<', '>');
    if (this.isOp('(')) { this.skipBalanced('(', ')'); if (this.accOp('->')) this.skipType(); }
    else if (this.isOp('{')) this.skipBalanced('{', '}');
    else if (this.t.type === 'str') this.next();
    else if (this.t.type === 'kw' && (this.t.v === 'nil' || this.t.v === 'true' || this.t.v === 'false')) this.next();
    else if (this.t.type === 'name') {
      const nm = this.next().v;
      if (nm === 'typeof' && this.isOp('(')) this.skipBalanced('(', ')');
      else { while (this.accOp('.')) this.name(); if (this.isOp('<')) this.skipBalanced('<', '>'); }
    } else if (this.isOp('...')) { this.next(); this.skipType(); }
    else this.err("Expected type, got '" + this.t.v + "'");
    while (this.isOp('?')) this.next();
  }

  // ---- blocos ----
  block() {
    const stmts = []; stmts.scope = false;
    for (;;) {
      const t = this.t;
      if (t.type === 'eof' || (t.type === 'kw' && (t.v === 'end' || t.v === 'else' || t.v === 'elseif' || t.v === 'until'))) break;
      if (t.type === 'kw' && t.v === 'return') { stmts.push(this.retStat()); this.accOp(';'); break; }
      const s = this.statement(); this.accOp(';');
      if (s) { stmts.push(s); if (s.t === 'Local' || s.t === 'LocalFunc') stmts.scope = true; }
    }
    return stmts;
  }
  retStat() {
    const line = this.next().line; const exprs = [];
    const t = this.t;
    if (!(t.type === 'eof' || (t.type === 'kw' && (t.v === 'end' || t.v === 'else' || t.v === 'elseif' || t.v === 'until')) || this.isOp(';'))) {
      exprs.push(this.expr()); while (this.accOp(',')) exprs.push(this.expr());
    }
    return { t: 'Return', exprs, line, src: this.chunk };
  }
  statement() {
    const t = this.t, line = t.line; const mk = (o) => { o.line = line; o.src = this.chunk; return o; };
    if (t.type === 'kw') {
      switch (t.v) {
        case 'if': {
          this.next(); const conds = [this.expr()]; this.expKw('then'); const blocks = [this.block()]; let els = null;
          for (;;) {
            if (this.accKw('elseif')) { conds.push(this.expr()); this.expKw('then'); blocks.push(this.block()); }
            else if (this.accKw('else')) { els = this.block(); this.expKw('end', 'if', line); break; }
            else { this.expKw('end', 'if', line); break; }
          }
          return mk({ t: 'If', conds, blocks, els });
        }
        case 'while': { this.next(); const c = this.expr(); this.expKw('do'); const body = this.block(); this.expKw('end', 'while', line); return mk({ t: 'While', c, body }); }
        case 'do': { this.next(); const body = this.block(); this.expKw('end', 'do', line); return mk({ t: 'Do', body }); }
        case 'for': {
          this.next(); const n1 = this.name(); if (this.accOp(':')) this.skipType();
          if (this.isOp('=')) {
            this.next(); const a = this.expr(); this.expOp(','); const b = this.expr(); let c = null; if (this.accOp(',')) c = this.expr();
            this.expKw('do'); const body = this.block(); this.expKw('end', 'for', line);
            return mk({ t: 'NumFor', v: '$' + n1, a, b, c, body });
          }
          const names = ['$' + n1]; while (this.accOp(',')) { names.push('$' + this.name()); if (this.accOp(':')) this.skipType(); }
          this.expKw('in'); const exprs = [this.expr()]; while (this.accOp(',')) exprs.push(this.expr());
          this.expKw('do'); const body = this.block(); this.expKw('end', 'for', line);
          return mk({ t: 'GenFor', names, exprs, body });
        }
        case 'repeat': { this.next(); const body = this.block(); this.expKw('until', 'repeat', line); const c = this.expr(); return mk({ t: 'Repeat', body, c }); }
        case 'function': {
          this.next(); const n1 = this.name(); let target = this.nameNode(n1, line), method = false, fname = n1;
          while (this.isOp('.') || this.isOp(':')) {
            const colon = this.t.v === ':'; this.next(); const k = this.name(); fname += (colon ? ':' : '.') + k;
            target = this.indexNode(target, { t: 'Str', v: k, pure: true }, line);
            if (colon) { method = true; break; }
          }
          const f = this.funcBody(method, line, fname);
          return mk({ t: 'Assign', targets: [target], exprs: [f] });
        }
        case 'local': {
          this.next();
          if (this.accKw('function')) { const n1 = this.name(); const f = this.funcBody(false, line, n1); return mk({ t: 'LocalFunc', name: '$' + n1, func: f }); }
          const names = []; do { names.push('$' + this.name()); if (this.accOp(':')) this.skipType(); } while (this.accOp(','));
          let exprs = []; if (this.accOp('=')) { exprs.push(this.expr()); while (this.accOp(',')) exprs.push(this.expr()); }
          return mk({ t: 'Local', names, exprs });
        }
        case 'break': this.next(); return mk({ t: 'Break' });
        case 'return': return this.retStat();
      }
    }
    if (t.type === 'name') {
      if (t.v === 'continue') { const nx = this.peek(); if (!(nx.type === 'op' && ['=', '.', ':', '(', ',', '[', '+=', '-=', '*=', '/=', '..=', '%=', '^=', '//='].includes(nx.v)) && !(nx.type === 'str')) { this.next(); return mk({ t: 'Continue' }); } }
      if (t.v === 'type' || t.v === 'export') {
        let k = 0; if (t.v === 'export') { const a1 = this.peek(); if (a1.type === 'name' && a1.v === 'type') k = 1; else k = -1; }
        if (k >= 0) {
          const nm = this.peek(k + 1), after = this.peek(k + 2);
          if (nm.type === 'name' && after.type === 'op' && (after.v === '=' || after.v === '<')) {
            if (k) this.next(); this.next(); this.next(); if (this.isOp('<')) this.skipBalanced('<', '>'); this.expOp('='); this.skipType(); return null;
          }
        }
      }
    }
    // expressão / atribuição
    const e = this.suffixedExp();
    if (this.isOp('=') || this.isOp(',')) {
      const targets = [e]; while (this.accOp(',')) targets.push(this.suffixedExp());
      this.expOp('='); const exprs = [this.expr()]; while (this.accOp(',')) exprs.push(this.expr());
      for (const tg of targets) if (tg.t !== 'Name' && tg.t !== 'Index') this.err('Assigned expression must be a variable or a field');
      return mk({ t: 'Assign', targets, exprs });
    }
    if (this.t.type === 'op' && COMPOUND[this.t.v]) {
      const op = COMPOUND[this.next().v]; if (e.t !== 'Name' && e.t !== 'Index') this.err('Assigned expression must be a variable or a field');
      return mk({ t: 'CompAssign', target: e, op, e: this.expr() });
    }
    if (e.t !== 'Call' && e.t !== 'Method') this.err('Incomplete statement: expected assignment or a function call');
    return mk({ t: 'CallStat', e });
  }

  // ---- expressões ----
  nameNode(n, line) { return { t: 'Name', n: '$' + n, g: n, pure: true, line, src: this.chunk }; }
  indexNode(o, k, line) { return { t: 'Index', o, k, pure: o.pure && k.pure, line, src: this.chunk }; }
  expr() { return this.subexpr(0); }
  subexpr(limit) {
    let left; const t = this.t;
    if ((t.type === 'kw' && t.v === 'not') || (t.type === 'op' && (t.v === '-' || t.v === '#'))) {
      this.next(); const a = this.subexpr(UNPRI); left = { t: 'Un', op: t.v, a, pure: a.pure, line: t.line, src: this.chunk };
    } else left = this.simpleExp();
    while (this.isOp('::')) { this.next(); this.skipType(); }
    for (;;) {
      const o = this.t; const key = (o.type === 'op' || (o.type === 'kw' && (o.v === 'and' || o.v === 'or'))) ? o.v : null;
      const pri = key && BINPRI[key]; if (!pri || pri[0] <= limit) break;
      this.next(); const right = this.subexpr(pri[1]);
      if (key === 'and') left = { t: 'And', a: left, b: right, pure: left.pure && right.pure, line: o.line, src: this.chunk };
      else if (key === 'or') left = { t: 'Or', a: left, b: right, pure: left.pure && right.pure, line: o.line, src: this.chunk };
      else left = { t: 'Bin', op: key, a: left, b: right, pure: left.pure && right.pure, line: o.line, src: this.chunk };
      while (this.isOp('::')) { this.next(); this.skipType(); }
    }
    return left;
  }
  simpleExp() {
    const t = this.t, line = t.line; const mk = (o) => { o.line = line; o.src = this.chunk; return o; };
    switch (t.type) {
      case 'num': this.next(); return mk({ t: 'Num', v: t.v, pure: true });
      case 'str': this.next(); return mk({ t: 'Str', v: t.v, pure: true });
      case 'istr': {
        this.next(); const parts = t.v.map(p => p.s !== undefined ? p.s : this.subParse(p.expr, p.line));
        return mk({ t: 'IStr', parts, pure: parts.every(p => typeof p === 'string' || p.pure) });
      }
      case 'kw':
        switch (t.v) {
          case 'nil': this.next(); return mk({ t: 'Nil', pure: true });
          case 'true': this.next(); return mk({ t: 'True', pure: true });
          case 'false': this.next(); return mk({ t: 'False', pure: true });
          case 'function': this.next(); return this.funcBody(false, line, null);
          case 'if': { // if-then-else expresión
            this.next(); const c = this.expr(); this.expKw('then'); const a = this.expr(); let b;
            if (this.isKw('elseif')) { this.t = { type: 'kw', v: 'if', line: this.t.line }; this.toks[this.p] = this.t; b = this.simpleExp(); }
            else { this.expKw('else'); b = this.expr(); }
            return mk({ t: 'IfExp', c, a, b, pure: c.pure && a.pure && b.pure });
          }
        }
        break;
      case 'op':
        if (t.v === '...') { this.next(); return mk({ t: 'Vararg', pure: true }); }
        if (t.v === '{') return this.tableCons();
    }
    return this.suffixedExp();
  }
  subParse(src, line) {
    const sp = new Parser(src, this.chunk); for (const tk of sp.toks) tk.line += line - 1; const e = sp.expr(); return e;
  }
  primaryExp() {
    const t = this.t;
    if (t.type === 'name') { this.next(); return this.nameNode(t.v, t.line); }
    if (this.isOp('(')) { this.next(); const e = this.expr(); this.expOp(')'); return { t: 'Paren', e, pure: e.pure, line: t.line, src: this.chunk }; }
    this.err("Unexpected token '" + t.v + "'");
  }
  suffixedExp() {
    let e = this.primaryExp();
    for (;;) {
      const t = this.t, line = t.line;
      if (t.type === 'op') {
        if (t.v === '.') { this.next(); const k = this.name(); e = this.indexNode(e, { t: 'Str', v: k, pure: true }, line); continue; }
        if (t.v === '[') { this.next(); const k = this.expr(); this.expOp(']'); e = this.indexNode(e, k, line); continue; }
        if (t.v === ':') { this.next(); const nm = this.name(); const args = this.callArgs(); e = { t: 'Method', o: e, name: nm, args, pure: false, line, src: this.chunk }; continue; }
        if (t.v === '(' || t.v === '{') { const args = this.callArgs(); e = { t: 'Call', f: e, args, pure: false, line, src: this.chunk }; continue; }
      } else if (t.type === 'str' || t.type === 'istr') { const args = this.callArgs(); e = { t: 'Call', f: e, args, pure: false, line, src: this.chunk }; continue; }
      return e;
    }
  }
  callArgs() {
    const t = this.t;
    if (t.type === 'str') { this.next(); return [{ t: 'Str', v: t.v, pure: true, line: t.line, src: this.chunk }]; }
    if (t.type === 'istr') return [this.simpleExp()];
    if (this.isOp('{')) return [this.tableCons()];
    this.expOp('(');
    const args = []; if (!this.isOp(')')) { args.push(this.expr()); while (this.accOp(',')) args.push(this.expr()); }
    this.expOp(')'); return args;
  }
  tableCons() {
    const line = this.t.line; this.expOp('{'); const items = []; let pure = true;
    while (!this.isOp('}')) {
      let it;
      if (this.t.type === 'name' && this.peek().type === 'op' && this.peek().v === '=') { const k = this.next().v; this.next(); const v = this.expr(); it = { kind: 'named', k, v }; }
      else if (this.isOp('[')) { this.next(); const k = this.expr(); this.expOp(']'); this.expOp('='); const v = this.expr(); it = { kind: 'expr', k, v }; pure = pure && k.pure; }
      else { const v = this.expr(); it = { kind: 'pos', v }; }
      pure = pure && it.v.pure; items.push(it);
      if (!this.accOp(',') && !this.accOp(';')) break;
    }
    this.expOp('}'); return { t: 'Table', items, pure, line, src: this.chunk };
  }
  funcBody(method, line, name) {
    const params = method ? ['$self'] : []; let vararg = false;
    if (this.isOp('<')) this.skipBalanced('<', '>');
    this.expOp('(');
    if (!this.isOp(')')) {
      do {
        if (this.isOp('...')) { this.next(); vararg = true; if (this.accOp(':')) this.skipType(); break; }
        params.push('$' + this.name()); if (this.accOp(':')) this.skipType();
      } while (this.accOp(','));
    }
    this.expOp(')'); if (this.accOp(':')) this.skipType();
    this.funcDepth++; const body = this.block(); this.funcDepth--;
    this.expKw('end', 'function', line);
    return { t: 'Func', params, vararg, body, name, pure: true, line, src: this.chunk };
  }
  parseChunk() {
    const body = this.block(); if (this.t.type !== 'eof') this.err("Expected '<eof>', got '" + this.t.v + "'");
    return { t: 'Func', params: [], vararg: true, body, name: 'main chunk', pure: true, line: 1, src: this.chunk };
  }
}
function parseLuau(src, chunk) { return new Parser(src, chunk).parseChunk(); }

// ---------------------------------------------------------------- VALORES
class LuaTable {
  constructor() { this.arr = []; this.hash = null; this.mt = undefined; this.frozen = false; this._keys = null; }
  get(k) {
    if (typeof k === 'number') { const i = k - 1; if (i >= 0 && i < this.arr.length && (i | 0) === i) return this.arr[i]; }
    return this.hash === null ? undefined : this.hash.get(k);
  }
  set(k, v) {
    if (this.frozen) throw new LuaError('Attempt to modify a readonly table');
    if (typeof k === 'number') {
      if (k !== k) throw new LuaError('table index is NaN');
      const a = this.arr, i = k - 1;
      if ((i | 0) === i && i >= 0) {
        if (i < a.length) { if (v === undefined && i === a.length - 1) { a.pop(); while (a.length && a[a.length - 1] === undefined) a.pop(); } else a[i] = v; return; }
        if (i === a.length) {
          if (v === undefined) { if (this.hash) this.hash.delete(k); return; }
          if (a.length > 33554432) throw new KillError('table overflow (limite de memória)');
          a.push(v);
          if (this.hash && this.hash.size) { this.hash.delete(k); let nk = a.length + 1, nv; while ((nv = this.hash.get(nk)) !== undefined) { a.push(nv); this.hash.delete(nk); nk++; } }
          return;
        }
      }
    } else if (k === undefined || k === null) throw new LuaError('table index is nil');
    if (this.hash === null) this.hash = new Map();
    if (v === undefined) this.hash.delete(k); else { if (!this.hash.has(k)) this._keys = null; this.hash.set(k, v); }
  }
  length() { return this.arr.length; }
  *entries() { const a = this.arr; for (let i = 0; i < a.length; i++) if (a[i] !== undefined) yield [i + 1, a[i]]; if (this.hash) for (const e of this.hash) yield e; }
  next(k) {
    const a = this.arr;
    let i = 0;
    if (k !== undefined) {
      if (typeof k === 'number' && Number.isInteger(k) && k >= 1 && k <= a.length) i = k;
      else {
        if (!this._keys) { this._keys = { list: this.hash ? Array.from(this.hash.keys()) : [], idx: new Map() }; this._keys.list.forEach((kk, ix) => this._keys.idx.set(kk, ix)); }
        let ix = this._keys.idx.get(k); if (ix === undefined) return undefined;
        for (ix++; ix < this._keys.list.length; ix++) { const kk = this._keys.list[ix]; const v = this.hash.get(kk); if (v !== undefined) return [kk, v]; }
        return undefined;
      }
    }
    for (; i < a.length; i++) if (a[i] !== undefined) return [i + 1, a[i]];
    if (this.hash && this.hash.size) {
      if (!this._keys) { this._keys = { list: Array.from(this.hash.keys()), idx: new Map() }; this._keys.list.forEach((kk, ix) => this._keys.idx.set(kk, ix)); }
      for (const kk of this._keys.list) { const v = this.hash.get(kk); if (v !== undefined) return [kk, v]; }
    }
    return undefined;
  }
}
let objIdCounter = 0x1000;
function objId(o) { if (!o.__id) Object.defineProperty(o, '__id', { value: (objIdCounter += 0x28), enumerable: false }); return o.__id; }
class LuaFunction { constructor(proto, env) { this.proto = proto; this.env = env; } }
class LuaThread { constructor(fn) { this.fn = fn; this.gen = null; this.started = false; this.status = 'suspended'; this.depth = 0; this.wake = null; } }
class Ret { constructor(v) { this.v = v; } }
const BREAK = { b: 1 }, CONT = { c: 1 };
const EMPTY = Object.freeze([]);
const GenProto = Object.getPrototypeOf(function* () {});
const isGen = (r) => r !== null && typeof r === 'object' && r[Symbol.toStringTag] === 'Generator';
const truthy = (v) => v !== undefined && v !== false && v !== null;
const hasOwn = Object.prototype.hasOwnProperty, getProto = Object.getPrototypeOf;

function numToStr(n) {
  if (n !== n) return 'nan'; if (n === Infinity) return 'inf'; if (n === -Infinity) return '-inf';
  if (Number.isInteger(n) && Math.abs(n) < 1e15) return String(n);
  let s = n.toPrecision(14);
  if (s.indexOf('e') >= 0) { let [m, e] = s.split('e'); if (m.includes('.')) m = m.replace(/\.?0+$/, ''); const sg = e[0] === '-' ? '-' : '+'; let d = e.replace(/^[+-]/, ''); if (d.length < 2) d = '0' + d; return m + 'e' + sg + d; }
  if (s.includes('.')) s = s.replace(/\.?0+$/, '');
  return s;
}
function typeOf(v) {
  switch (typeof v) {
    case 'undefined': return 'nil'; case 'boolean': return 'boolean'; case 'number': return 'number'; case 'string': return 'string'; case 'function': return 'function';
  }
  if (v === null) return 'nil';
  if (v instanceof LuaTable) return 'table'; if (v instanceof LuaFunction) return 'function'; if (v instanceof LuaThread) return 'thread';
  return 'userdata';
}
function typeofRb(v) { const t = typeOf(v); return t === 'userdata' ? (v.$type || 'userdata') : t; }

// ---------------------------------------------------------------- VM
class VM {
  constructor(opts = {}) {
    this.name = opts.name || 'vm'; this.onPrint = opts.onPrint || (() => {}); this.onError = opts.onError || (() => {});
    this.limits = Object.assign({ steps: 5e7, ms: 5000, depth: 170, strLen: 1 << 25, tables: 4e6 }, opts.limits || {});
    this.globals = new LuaTable(); this.th = null; this.steps = 0; this.deadline = 0; this.cur = null; this.tablesMade = 0;
    this.root = Object.create(null); this.stringLib = new LuaTable(); this.time = 0; this.waiting = []; this.deferred = []; this.timers = [];
    this.hostIndex = null;
    VM.current = this;
  }
  newTable() { if (++this.tablesMade > this.limits.tables) throw new KillError('Limite de memória: tabelas demais criadas (' + this.limits.tables + ')'); return new LuaTable(); }
  // ---- erros
  pos() { const c = this.cur; return c ? c.src + ':' + c.line + ': ' : ''; }
  rt(msg) { return new LuaError(this.pos() + msg); }
  budget() { if (++this.steps > this.limits.steps) throw new KillError('Script exhausted execution time (limite de passos)'); if ((this.steps & 4095) === 0 && Date.now() > this.deadline) throw new KillError('Script exhausted execution time (limite de ' + this.limits.ms + 'ms sem ceder)'); }
  // ---- carregar
  load(src, chunk, env) { const ast = parseLuau(src, chunk); return new LuaFunction(ast, env || this.root); }
  // ---- operações
  tostr(v) {
    switch (typeof v) { case 'string': return v; case 'number': return numToStr(v); case 'boolean': return v ? 'true' : 'false'; case 'undefined': return 'nil'; case 'function': return 'function: builtin: 0x' + objId(v).toString(16); }
    if (v === null) return 'nil';
    if (v instanceof LuaTable) {
      if (v.mt) { const m = v.mt.get('__tostring'); if (m !== undefined) { const r = this.callSync(m, [v]); return typeof r[0] === 'string' ? r[0] : this.tostr(r[0]); } const nm = v.mt.get('__type'); if (typeof nm === 'string') return nm; }
      return 'table: 0x' + objId(v).toString(16);
    }
    if (v instanceof LuaFunction) return 'function: 0x' + objId(v).toString(16);
    if (v instanceof LuaThread) return 'thread: 0x' + objId(v).toString(16);
    return v.$tostring ? v.$tostring() : 'userdata';
  }
  index(o, k) {
    if (o instanceof LuaTable) {
      const v = o.get(k); if (v !== undefined || !o.mt) return v;
      const h = o.mt.get('__index'); if (h === undefined) return undefined;
      if (h instanceof LuaTable) return this.index(h, k);
      return this.callSync(h, [o, k])[0];
    }
    if (typeof o === 'string') return this.stringLib.get(k);
    if (o !== null && typeof o === 'object' && o.$index) return o.$index(k, this);
    throw this.rt('attempt to index ' + typeOf(o) + " with '" + (typeof k === 'string' ? k : this.tostr(k)) + "'");
  }
  setindex(o, k, v) {
    if (o instanceof LuaTable) {
      if (o.mt && o.get(k) === undefined) {
        const h = o.mt.get('__newindex');
        if (h !== undefined) { if (h instanceof LuaTable) return this.setindex(h, k, v); this.callSync(h, [o, k, v]); return; }
      }
      try { o.set(k, v); } catch (e) { if (e instanceof LuaError && typeof e.value === 'string' && !e.value.includes(':')) throw this.rt(e.value); throw e; } return;
    }
    if (o !== null && typeof o === 'object' && o.$newindex) { o.$newindex(k, v, this); return; }
    throw this.rt('attempt to index ' + typeOf(o) + " with '" + (typeof k === 'string' ? k : this.tostr(k)) + "' (assign)");
  }
  tonum(v) { if (typeof v === 'number') return v; if (typeof v === 'string') { const n = strToNum(v); return n; } return undefined; }
  arith(op, a, b) {
    if (typeof a === 'number' && typeof b === 'number') return this.arithNum(op, a, b);
    const ev = { '+': '__add', '-': '__sub', '*': '__mul', '/': '__div', '%': '__mod', '^': '__pow', '//': '__idiv' }[op];
    for (const x of [a, b]) {
      if (x instanceof LuaTable && x.mt) { const m = x.mt.get(ev); if (m !== undefined) return this.callSync(m, [a, b])[0]; }
      else if (x !== null && typeof x === 'object' && x.$arith) return x.$arith(op, a, b, this);
    }
    const na = this.tonum(a), nb = this.tonum(b);
    if (na !== undefined && nb !== undefined) return this.arithNum(op, na, nb);
    const names = { '+': 'add', '-': 'sub', '*': 'mul', '/': 'div', '%': 'mod', '^': 'pow', '//': 'idiv' };
    throw this.rt('attempt to perform arithmetic (' + names[op] + ') on ' + typeOf(na === undefined ? a : b) + (na === undefined && nb === undefined ? ' and ' + typeOf(b) : ''));
  }
  arithNum(op, a, b) {
    switch (op) { case '+': return a + b; case '-': return a - b; case '*': return a * b; case '/': return a / b; case '%': return b === 0 ? NaN : a - Math.floor(a / b) * b; case '^': return Math.pow(a, b); case '//': return Math.floor(a / b); }
  }
  concat(a, b) {
    const ta = typeof a, tb = typeof b;
    if ((ta === 'string' || ta === 'number') && (tb === 'string' || tb === 'number')) {
      const r = (ta === 'number' ? numToStr(a) : a) + (tb === 'number' ? numToStr(b) : b);
      if (r.length > this.limits.strLen) throw new KillError('Limite de memória: string muito grande'); return r;
    }
    for (const x of [a, b]) if (x instanceof LuaTable && x.mt) { const m = x.mt.get('__concat'); if (m !== undefined) return this.callSync(m, [a, b])[0]; }
    throw this.rt('attempt to concatenate ' + typeOf(ta === 'string' || ta === 'number' ? b : a) + ' value');
  }
  eq(a, b) {
    if (a === b) return true; if (a === undefined || b === undefined || a === null || b === null) return a == b;
    if (typeof a !== 'object' || typeof b !== 'object') return false;
    if (a.$eq) return a.$eq(b);
    if (a instanceof LuaTable && b instanceof LuaTable) { const m = (a.mt && a.mt.get('__eq')) || (b.mt && b.mt.get('__eq')); if (m !== undefined) return truthy(this.callSync(m, [a, b])[0]); }
    return false;
  }
  lt(a, b) {
    const ta = typeof a, tb = typeof b;
    if (ta === 'number' && tb === 'number') return a < b; if (ta === 'string' && tb === 'string') return a < b;
    for (const x of [a, b]) if (x instanceof LuaTable && x.mt) { const m = x.mt.get('__lt'); if (m !== undefined) return truthy(this.callSync(m, [a, b])[0]); }
    throw this.rt('attempt to compare ' + typeOf(a) + ' < ' + typeOf(b));
  }
  le(a, b) {
    const ta = typeof a, tb = typeof b;
    if (ta === 'number' && tb === 'number') return a <= b; if (ta === 'string' && tb === 'string') return a <= b;
    for (const x of [a, b]) if (x instanceof LuaTable && x.mt) { const m = x.mt.get('__le'); if (m !== undefined) return truthy(this.callSync(m, [a, b])[0]); }
    throw this.rt('attempt to compare ' + typeOf(a) + ' <= ' + typeOf(b));
  }
  len(v) {
    if (typeof v === 'string') return v.length;
    if (v instanceof LuaTable) { if (v.mt) { const m = v.mt.get('__len'); if (m !== undefined) return this.callSync(m, [v])[0]; } return v.length(); }
    throw this.rt('attempt to get length of a ' + typeOf(v) + ' value');
  }
  binop(op, a, b) {
    switch (op) {
      case '+': return typeof a === 'number' && typeof b === 'number' ? a + b : this.arith('+', a, b);
      case '-': return typeof a === 'number' && typeof b === 'number' ? a - b : this.arith('-', a, b);
      case '*': return typeof a === 'number' && typeof b === 'number' ? a * b : this.arith('*', a, b);
      case '/': return typeof a === 'number' && typeof b === 'number' ? a / b : this.arith('/', a, b);
      case '%': case '^': case '//': return this.arith(op, a, b);
      case '..': return this.concat(a, b);
      case '==': return this.eq(a, b); case '~=': return !this.eq(a, b);
      case '<': return this.lt(a, b); case '<=': return this.le(a, b);
      case '>': return this.lt(b, a); case '>=': return this.le(b, a);
    }
  }
  unop(op, a) {
    if (op === 'not') return !truthy(a);
    if (op === '#') return this.len(a);
    if (typeof a === 'number') return -a;
    if (a instanceof LuaTable && a.mt) { const m = a.mt.get('__unm'); if (m !== undefined) return this.callSync(m, [a, a])[0]; }
    else if (a !== null && typeof a === 'object' && a.$arith) return a.$arith('unm', a, a, this);
    const n = this.tonum(a); if (n !== undefined) return -n;
    throw this.rt('attempt to perform arithmetic (unm) on ' + typeOf(a));
  }
  // ---- avaliação síncrona (expressões puras) ----
  sv(n, env) {
    switch (n.t) {
      case 'Num': case 'Str': return n.v;
      case 'Nil': return undefined; case 'True': return true; case 'False': return false;
      case 'Name': { if (n.n in env) return env[n.n]; return this.globals.get(n.g); }
      case 'Index': { const o = this.sv(n.o, env); this.cur = n; return this.index(o, this.sv(n.k, env)); }
      case 'Bin': { const a = this.sv(n.a, env), b = this.sv(n.b, env); this.cur = n; return this.binop(n.op, a, b); }
      case 'Un': { const a = this.sv(n.a, env); this.cur = n; return this.unop(n.op, a); }
      case 'And': { const a = this.sv(n.a, env); return truthy(a) ? this.sv(n.b, env) : a; }
      case 'Or': { const a = this.sv(n.a, env); return truthy(a) ? a : this.sv(n.b, env); }
      case 'Paren': return this.sv(n.e, env);
      case 'Vararg': { const va = env['...']; return va ? va[0] : undefined; }
      case 'Func': return new LuaFunction(n, env);
      case 'IfExp': return truthy(this.sv(n.c, env)) ? this.sv(n.a, env) : this.sv(n.b, env);
      case 'IStr': { let s = ''; for (const p of n.parts) s += typeof p === 'string' ? p : this.tostr(this.sv(p, env)); return s; }
      case 'Table': {
        const t = this.newTable(); let pos = 1;
        for (let i = 0; i < n.items.length; i++) {
          const it = n.items[i];
          if (it.kind === 'pos') {
            if (i === n.items.length - 1 && (it.v.t === 'Vararg')) { for (const v of (env['...'] || EMPTY)) t.set(pos++, v); }
            else t.set(pos++, this.sv(it.v, env));
          } else if (it.kind === 'named') t.set(it.k, this.sv(it.v, env));
          else { const k = this.sv(it.k, env); this.cur = n; if (k === undefined) throw this.rt('table index is nil'); t.set(k, this.sv(it.v, env)); }
        }
        return t;
      }
    }
    throw new Error('sv: nó inesperado ' + n.t);
  }
  callSync(f, args) {
    const g = this.call(f, args); const r = g.next();
    if (!r.done) throw this.rt('attempt to yield across a metamethod/C-call boundary');
    return r.value;
  }
  // ---- avaliação geral (geradores)
  *ev(n, env) {
    if (n.pure) return this.sv(n, env);
    switch (n.t) {
      case 'Call': case 'Method': return (yield* this.evCall(n, env))[0];
      case 'Paren': return yield* this.ev(n.e, env);
      case 'Index': { const o = yield* this.ev(n.o, env); const k = yield* this.ev(n.k, env); this.cur = n; return this.index(o, k); }
      case 'Bin': { const a = yield* this.ev(n.a, env); const b = yield* this.ev(n.b, env); this.cur = n; return this.binop(n.op, a, b); }
      case 'Un': { const a = yield* this.ev(n.a, env); this.cur = n; return this.unop(n.op, a); }
      case 'And': { const a = yield* this.ev(n.a, env); return truthy(a) ? yield* this.ev(n.b, env) : a; }
      case 'Or': { const a = yield* this.ev(n.a, env); return truthy(a) ? a : yield* this.ev(n.b, env); }
      case 'IfExp': return truthy(yield* this.ev(n.c, env)) ? yield* this.ev(n.a, env) : yield* this.ev(n.b, env);
      case 'IStr': { let s = ''; for (const p of n.parts) s += typeof p === 'string' ? p : this.tostr(yield* this.ev(p, env)); return s; }
      case 'Table': {
        const t = this.newTable(); let pos = 1;
        for (let i = 0; i < n.items.length; i++) {
          const it = n.items[i];
          if (it.kind === 'pos') {
            if (i === n.items.length - 1 && (it.v.t === 'Call' || it.v.t === 'Method' || it.v.t === 'Vararg')) { for (const v of yield* this.evMulti(it.v, env)) t.set(pos++, v); }
            else t.set(pos++, yield* this.ev(it.v, env));
          } else if (it.kind === 'named') t.set(it.k, yield* this.ev(it.v, env));
          else { const k = yield* this.ev(it.k, env); this.cur = n; if (k === undefined) throw this.rt('table index is nil'); t.set(k, yield* this.ev(it.v, env)); }
        }
        return t;
      }
    }
    throw new Error('ev: nó inesperado ' + n.t);
  }
  *evMulti(n, env) {
    if (n.t === 'Call' || n.t === 'Method') return yield* this.evCall(n, env);
    if (n.t === 'Vararg') return env['...'] || EMPTY;
    return [yield* this.ev(n, env)];
  }
  *evList(exprs, env) {
    const n = exprs.length; if (n === 0) return EMPTY; const out = [];
    for (let i = 0; i < n - 1; i++) out.push(yield* this.ev(exprs[i], env));
    const last = exprs[n - 1];
    if (last.t === 'Call' || last.t === 'Method' || last.t === 'Vararg') { for (const v of yield* this.evMulti(last, env)) out.push(v); }
    else out.push(yield* this.ev(last, env));
    return out;
  }
  *evCall(n, env) {
    let f, args;
    if (n.t === 'Method') {
      const o = yield* this.ev(n.o, env); this.cur = n;
      f = this.index(o, n.name);
      if (f === undefined || f === null) throw this.rt('attempt to call missing method ' + "'" + n.name + "' of " + (o instanceof LuaTable ? 'table' : typeofRb(o)));
      args = [o]; const rest = yield* this.evList(n.args, env); for (let i = 0; i < rest.length; i++) args.push(rest[i]);
    } else {
      f = yield* this.ev(n.f, env); args = yield* this.evList(n.args, env);
      if (typeof f !== 'function' && !(f instanceof LuaFunction)) { this.cur = n; if (!(f instanceof LuaTable && f.mt && f.mt.get('__call') !== undefined) && !(f && typeof f === 'object' && f.$call)) throw this.rt('attempt to call a ' + typeOf(f) + ' value' + (n.f.t === 'Name' ? " (global '" + n.f.g + "')" : n.f.t === 'Index' && n.f.k.t === 'Str' ? " (field '" + n.f.k.v + "')" : '')); }
    }
    this.cur = n;
    const r = yield* this.call(f, args); this.cur = n; return r;
  }
  *call(f, args) {
    if (f instanceof LuaFunction) {
      const th = this.th; if (th && ++th.depth > this.limits.depth) { th.depth--; throw this.rt('stack overflow'); }
      this.budget();
      try {
        const p = f.proto, env = Object.create(f.env), ps = p.params;
        for (let i = 0; i < ps.length; i++) env[ps[i]] = args[i];
        if (p.vararg) env['...'] = args.length > ps.length ? args.slice(ps.length) : EMPTY;
        const sig = yield* this.execBlock(p.body, env);
        return sig instanceof Ret ? sig.v : EMPTY;
      } finally { if (th) th.depth--; }
    }
    if (typeof f === 'function') {
      let r = f(...args);
      if (isGen(r)) r = yield* r;
      return r === undefined ? EMPTY : Array.isArray(r) ? r : [r];
    }
    if (f instanceof LuaTable && f.mt) { const m = f.mt.get('__call'); if (m !== undefined) return yield* this.call(m, [f, ...args]); }
    if (f && typeof f === 'object' && f.$call) { let r = f.$call(args, this); if (isGen(r)) r = yield* r; return r === undefined ? EMPTY : Array.isArray(r) ? r : [r]; }
    throw this.rt('attempt to call a ' + typeOf(f) + ' value');
  }
  *execBlock(stmts, env) {
    for (let i = 0; i < stmts.length; i++) { const r = yield* this.exec(stmts[i], env); if (r !== undefined) return r; }
  }
  *runBlock(blk, env) { return yield* this.execBlock(blk, blk.scope ? Object.create(env) : env); }
  setVar(env, name, g, v) {
    if (name in env) { let e = env; while (!hasOwn.call(e, name)) e = getProto(e); e[name] = v; }
    else this.globals.set(g, v);
  }
  *assignTo(tg, v, env) {
    if (tg.t === 'Name') this.setVar(env, tg.n, tg.g, v);
    else { const o = yield* this.ev(tg.o, env); const k = yield* this.ev(tg.k, env); this.cur = tg; this.setindex(o, k, v); }
  }
  *exec(s, env) {
    this.cur = s;
    switch (s.t) {
      case 'Local': {
        const ex = s.exprs;
        if (ex.length === 1 && s.names.length === 1 && ex[0].pure) { env[s.names[0]] = this.sv(ex[0], env); return; }
        const vals = ex.length ? yield* this.evList(ex, env) : EMPTY;
        for (let i = 0; i < s.names.length; i++) env[s.names[i]] = vals[i];
        return;
      }
      case 'Assign': {
        if (s.targets.length === 1 && s.exprs.length === 1) {
          const tg = s.targets[0];
          if (tg.t === 'Name') { const v = yield* this.ev(s.exprs[0], env); this.cur = s; this.setVar(env, tg.n, tg.g, v); return; }
          const o = yield* this.ev(tg.o, env); const k = yield* this.ev(tg.k, env); const v = yield* this.ev(s.exprs[0], env); this.cur = s; this.setindex(o, k, v); return;
        }
        // atribuição múltipla: avalia tudo antes de atribuir
        const pre = [];
        for (const tg of s.targets) { if (tg.t === 'Index') pre.push([yield* this.ev(tg.o, env), yield* this.ev(tg.k, env)]); else pre.push(null); }
        const vals = yield* this.evList(s.exprs, env); this.cur = s;
        for (let i = 0; i < s.targets.length; i++) { const tg = s.targets[i]; if (tg.t === 'Name') this.setVar(env, tg.n, tg.g, vals[i]); else this.setindex(pre[i][0], pre[i][1], vals[i]); }
        return;
      }
      case 'CompAssign': {
        const tg = s.target;
        if (tg.t === 'Name') { const cur = tg.n in env ? env[tg.n] : this.globals.get(tg.g); const r = yield* this.ev(s.e, env); this.cur = s; this.setVar(env, tg.n, tg.g, this.binop(s.op, cur, r)); }
        else { const o = yield* this.ev(tg.o, env); const k = yield* this.ev(tg.k, env); this.cur = s; const cur = this.index(o, k); const r = yield* this.ev(s.e, env); this.cur = s; this.setindex(o, k, this.binop(s.op, cur, r)); }
        return;
      }
      case 'CallStat': yield* this.evCall(s.e, env); return;
      case 'If': {
        for (let i = 0; i < s.conds.length; i++) if (truthy(yield* this.ev(s.conds[i], env))) return yield* this.runBlock(s.blocks[i], env);
        if (s.els) return yield* this.runBlock(s.els, env);
        return;
      }
      case 'While': {
        while (truthy(yield* this.ev(s.c, env))) {
          this.budget(); const r = yield* this.runBlock(s.body, env);
          if (r !== undefined) { if (r === BREAK) break; if (r === CONT) continue; return r; }
        }
        return;
      }
      case 'Repeat': {
        for (;;) {
          this.budget(); const sc = Object.create(env); const r = yield* this.execBlock(s.body, sc);
          if (r !== undefined) { if (r === BREAK) break; if (r !== CONT) return r; }
          if (truthy(yield* this.ev(s.c, sc))) break;
        }
        return;
      }
      case 'Do': return yield* this.runBlock(s.body, env);
      case 'NumFor': {
        const a = yield* this.ev(s.a, env), b = yield* this.ev(s.b, env), c = s.c ? yield* this.ev(s.c, env) : 1; this.cur = s;
        if (typeof a !== 'number' || typeof b !== 'number' || typeof c !== 'number') throw this.rt("'for' initial value must be a number");
        if (c === 0) throw this.rt("'for' step is zero");
        for (let i = a; c > 0 ? i <= b : i >= b; i += c) {
          this.budget(); const sc = Object.create(env); sc[s.v] = i; const r = yield* this.execBlock(s.body, sc);
          if (r !== undefined) { if (r === BREAK) break; if (r === CONT) continue; return r; }
        }
        return;
      }
      case 'GenFor': {
        const init = yield* this.evList(s.exprs, env); this.cur = s; let f = init[0], st = init[1], ctl = init[2];
        const names = s.names;
        if (f instanceof LuaTable) { // Luau: iteração direta
          const mi = f.mt && f.mt.get('__iter');
          if (mi !== undefined) { const r = yield* this.call(mi, [f]); f = r[0]; st = r[1]; ctl = r[2]; }
          else { st = f; f = this.nextFn; ctl = undefined; }
        }
        if (f === this.nextFn && st instanceof LuaTable) { // caminho rápido pairs/next
          for (const [k, v] of st.entries()) {
            this.budget(); const sc = Object.create(env); sc[names[0]] = k; if (names.length > 1) sc[names[1]] = v;
            const r = yield* this.execBlock(s.body, sc);
            if (r !== undefined) { if (r === BREAK) break; if (r === CONT) continue; return r; }
          }
          return;
        }
        if (f === this.ipairsIter && st instanceof LuaTable && !st.mt) {
          for (let i = 1; ; i++) {
            const v = st.get(i); if (v === undefined) break; this.budget();
            const sc = Object.create(env); sc[names[0]] = i; if (names.length > 1) sc[names[1]] = v;
            const r = yield* this.execBlock(s.body, sc);
            if (r !== undefined) { if (r === BREAK) break; if (r === CONT) continue; return r; }
          }
          return;
        }
        for (;;) {
          this.budget(); const rs = yield* this.call(f, [st, ctl]); this.cur = s;
          if (rs[0] === undefined || rs[0] === null) break; ctl = rs[0];
          const sc = Object.create(env); for (let i = 0; i < names.length; i++) sc[names[i]] = rs[i];
          const r = yield* this.execBlock(s.body, sc);
          if (r !== undefined) { if (r === BREAK) break; if (r === CONT) continue; return r; }
        }
        return;
      }
      case 'LocalFunc': env[s.name] = new LuaFunction(s.func, env); return;
      case 'Return': {
        const ex = s.exprs;
        if (ex.length === 1) { const e = ex[0]; if (e.t === 'Call' || e.t === 'Method') return new Ret(yield* this.evCall(e, env)); if (e.t === 'Vararg') return new Ret(env['...'] || EMPTY); return new Ret([yield* this.ev(e, env)]); }
        return new Ret(ex.length ? yield* this.evList(ex, env) : EMPTY);
      }
      case 'Break': return BREAK;
      case 'Continue': return CONT;
    }
    throw new Error('exec: instrução inesperada ' + s.t);
  }
  // ---- threads / corrotinas / agendador
  resume(th, vals) {
    if (th.status === 'dead') return { error: new LuaError('cannot resume dead coroutine') };
    if (th.status === 'running') return { error: new LuaError('cannot resume non-suspended coroutine') };
    const prev = this.th; if (prev) prev.status = 'normal'; this.th = th; th.status = 'running';
    if (!prev) { this.steps = 0; this.deadline = Date.now() + this.limits.ms; }
    const prevVM = VM.current; VM.current = this;
    try {
      let r;
      if (!th.started) { th.started = true; th.gen = this.call(th.fn, vals); r = th.gen.next(); } else r = th.gen.next(vals);
      if (r.done) { th.status = 'dead'; return { done: true, values: r.value }; }
      th.status = 'suspended'; return { yield: r.value };
    } catch (e) { th.status = 'dead'; return { error: e }; }
    finally { this.th = prev; if (prev) prev.status = 'running'; VM.current = prevVM; }
  }
  errValue(e) {
    if (e instanceof LuaError) return e.value;
    if (e instanceof RangeError) return this.pos() + 'stack overflow';
    return this.pos() + 'internal error: ' + (e && e.message);
  }
  // trata o resultado de resume() para threads do agendador
  settle(th, res) {
    if (res.done) return;
    if (res.error) {
      if (res.error instanceof KillError) { this.onError(res.error.message, 'kill'); return; }
      const v = this.errValue(res.error); this.onError(typeof v === 'string' ? v : this.tostr(v), 'error'); return;
    }
    const y = res.yield;
    if (y && y.wait !== undefined) { th.waitStart = this.time; th.wake = this.time + Math.max(y.wait, 0); this.waiting.push(th); }
    else if (y && y.block) { y.block(th); }
    // yield {co} em thread do agendador: fica suspensa até alguém dar resume
  }
  spawn(fnOrThread, args) {
    const th = fnOrThread instanceof LuaThread ? fnOrThread : new LuaThread(fnOrThread);
    this.settle(th, this.resume(th, args)); return th;
  }
  defer(fnOrThread, args) { const th = fnOrThread instanceof LuaThread ? fnOrThread : new LuaThread(fnOrThread); this.deferred.push([th, args]); return th; }
  wakeThread(th, vals) { this.settle(th, this.resume(th, vals)); }
  after(sec, fn) { const t = { at: this.time + sec, fn, dead: false }; this.timers.push(t); return t; }
  step(dt) {
    this.time += dt; const pv = VM.current; VM.current = this;
    if (this.timers.length) { const due = this.timers.filter(t => t.at <= this.time && !t.dead); this.timers = this.timers.filter(t => t.at > this.time && !t.dead); for (const t of due) { try { t.fn(); } catch (e) { if (e instanceof KillError) this.onError(e.message, 'kill'); } } }
    for (let guard = 0; guard < 4; guard++) {
      if (this.deferred.length) { const d = this.deferred; this.deferred = []; for (const [th, a] of d) this.settle(th, this.resume(th, a)); }
      if (!this.waiting.length) break;
      const due = [], rest = [];
      for (const th of this.waiting) (th.wake <= this.time ? due : rest).push(th);
      if (!due.length) break;
      due.sort((a, b) => a.wake - b.wake); this.waiting = rest;
      for (const th of due) { if (th.status === 'suspended') this.settle(th, this.resume(th, [this.time - th.waitStart])); }
      if (!this.deferred.length) break;
    }
    VM.current = pv;
  }
  killAll() { this.waiting = []; this.deferred = []; this.timers = []; }
}
VM.current = null;

function strToNum(s) {
  s = s.trim(); if (!s.length) return undefined;
  if (/^[+-]?0[xX][0-9a-fA-F]+$/.test(s)) return (s[0] === '-' ? -1 : 1) * parseInt(s.replace(/^[+-]/, ''), 16);
  if (/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(s)) return Number(s);
  if (/^[+-]?(inf|nan)$/i.test(s)) return undefined;
  return undefined;
}
