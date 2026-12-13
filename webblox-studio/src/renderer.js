// ============================================================================
// RENDERER — WebGL2 próprio (sem bibliotecas). Instancing por formato,
// frustum culling + culling por distância/tamanho projetado, névoa, céu
// procedural, luz solar derivada de Lighting.ClockTime. SEM sombras e SEM
// texturas de assets do Roblox (documentado no painel de compatibilidade).
// ============================================================================
const MAT_CLASS = { 256: [0, 0.05], 272: [0, 0.1], 288: [4, 0], 512: [2, 0.04], 528: [2, 0.05], 784: [0, 0.5], 788: [1, 0.05], 800: [1, 0.05], 804: [1, 0.1], 816: [1, 0.02], 820: [1, 0.03], 832: [1, 0.08], 836: [1, 0.02], 848: [7, 0.03], 864: [1, 0.03], 880: [7, 0.03], 896: [1, 0.05], 912: [1, 0.02], 1040: [3, 0.3], 1056: [3, 0.5], 1072: [3, 0.7], 1088: [3, 0.6], 1280: [6, 0.0], 1284: [6, 0.0], 1296: [1, 0.0], 1312: [0, 0.0], 1328: [1, 0.1], 1344: [1, 0.0], 1360: [1, 0.0], 1376: [1, 0.02], 1392: [1, 0.05], 1536: [5, 0.6], 1552: [5, 0.6], 1568: [5, 0.9], 1584: [4, 0] };
const m4 = {
  persp(fovY, asp, n, f) { const t = 1 / Math.tan(fovY / 2), r = new Float32Array(16); r[0] = t / asp; r[5] = t; r[10] = (f + n) / (n - f); r[11] = -1; r[14] = 2 * f * n / (n - f); return r; },
  mul(a, b) { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; },
  fromCF(cf) { const r = cf.r; return new Float32Array([r[0], r[3], r[6], 0, r[1], r[4], r[7], 0, r[2], r[5], r[8], 0, cf.x, cf.y, cf.z, 1]); },
};
function geoBox() {
  const p = [], n = [], idx = []; const faces = [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 0, -1], [0, 1, 0]], [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [0, 1, 0], [1, 0, 0]]];
  faces.forEach(([nm, u, v], f) => { for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { p.push(0.5 * (nm[0] + a * u[0] + b * v[0]), 0.5 * (nm[1] + a * u[1] + b * v[1]), 0.5 * (nm[2] + a * u[2] + b * v[2])); n.push(...nm); } const o = f * 4; idx.push(o, o + 1, o + 2, o, o + 2, o + 3); });
  // garante winding externo: testa o primeiro triângulo de cada face
  for (let f = 0; f < 6; f++) { const o = f * 4, nm = faces[f][0]; const A = [p[o * 3], p[o * 3 + 1], p[o * 3 + 2]], B = [p[(o + 1) * 3], p[(o + 1) * 3 + 1], p[(o + 1) * 3 + 2]], C = [p[(o + 2) * 3], p[(o + 2) * 3 + 1], p[(o + 2) * 3 + 2]]; const c = cross3([B[0] - A[0], B[1] - A[1], B[2] - A[2]], [C[0] - A[0], C[1] - A[1], C[2] - A[2]]); if (dot3(c, nm) < 0) { const k = f * 6; const t1 = idx[k + 1]; idx[k + 1] = idx[k + 2]; idx[k + 2] = t1; const t2 = idx[k + 4]; idx[k + 4] = idx[k + 5]; idx[k + 5] = t2; } }
  return { p, n, idx };
}
function geoFromTris(tris) { // tris: [[a,b,c]...] pontos [x,y,z]; normais planas
  const p = [], n = [], idx = [];
  for (let [a, b, c, ref] of tris) {
    let nm = cross3([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]); nm = norm3(nm) || [0, 1, 0];
    if (ref && dot3(nm, ref) < 0) { nm = [-nm[0], -nm[1], -nm[2]]; const t = b; b = c; c = t; }
    const o = p.length / 3; for (const q of [a, b, c]) { p.push(...q); n.push(...nm); } idx.push(o, o + 1, o + 2);
  }
  return { p, n, idx };
}
function geoWedge() {
  const A = [-.5, -.5, -.5], B = [-.5, -.5, .5], C = [-.5, .5, .5], A2 = [.5, -.5, -.5], B2 = [.5, -.5, .5], C2 = [.5, .5, .5];
  return geoFromTris([[A, B, C, [-1, 0, 0]], [A2, B2, C2, [1, 0, 0]], [A, B, B2, [0, -1, 0]], [A, B2, A2, [0, -1, 0]], [B, C, C2, [0, 0, 1]], [B, C2, B2, [0, 0, 1]], [A, C, C2, [0, 1, -1]], [A, C2, A2, [0, 1, -1]]]);
}
function geoSphere(seg = 24, rings = 16) {
  const p = [], n = [], idx = [];
  for (let y = 0; y <= rings; y++) for (let x = 0; x <= seg; x++) { const u = x / seg * Math.PI * 2, v = y / rings * Math.PI; const nx = Math.cos(u) * Math.sin(v), ny = Math.cos(v), nz = Math.sin(u) * Math.sin(v); p.push(nx / 2, ny / 2, nz / 2); n.push(nx, ny, nz); }
  for (let y = 0; y < rings; y++) for (let x = 0; x < seg; x++) { const a = y * (seg + 1) + x, b = a + seg + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  const o = { p, n, idx }; return fixWinding(o);
}
function geoCylinder(seg = 24) { // eixo X
  const p = [], n = [], idx = [];
  for (let i = 0; i <= seg; i++) { const a = i / seg * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); p.push(-.5, c / 2, s / 2, .5, c / 2, s / 2); n.push(0, c, s, 0, c, s); }
  for (let i = 0; i < seg; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  for (const sx of [-1, 1]) { const c0 = p.length / 3; p.push(sx * .5, 0, 0); n.push(sx, 0, 0); for (let i = 0; i <= seg; i++) { const a = i / seg * Math.PI * 2; p.push(sx * .5, Math.cos(a) / 2, Math.sin(a) / 2); n.push(sx, 0, 0); } for (let i = 0; i < seg; i++) idx.push(c0, c0 + 1 + i, c0 + 2 + i); }
  return fixWinding({ p, n, idx });
}
function fixWinding(g) { // inverte triângulos cujo normal geométrico aponta contra a normal do vértice
  for (let i = 0; i < g.idx.length; i += 3) { const [a, b, c] = [g.idx[i], g.idx[i + 1], g.idx[i + 2]]; const P = (k) => [g.p[k * 3], g.p[k * 3 + 1], g.p[k * 3 + 2]]; const A = P(a), B = P(b), C = P(c); const cr = cross3([B[0] - A[0], B[1] - A[1], B[2] - A[2]], [C[0] - A[0], C[1] - A[1], C[2] - A[2]]); const nn = [g.n[a * 3], g.n[a * 3 + 1], g.n[a * 3 + 2]]; if (dot3(cr, nn) < 0) { g.idx[i + 1] = c; g.idx[i + 2] = b; } } return g;
}
const VS = `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNrm;
layout(location=2) in vec4 m0; layout(location=3) in vec4 m1; layout(location=4) in vec4 m2; layout(location=5) in vec4 m3;
layout(location=6) in vec4 aCol; layout(location=7) in vec4 aExt;
uniform mat4 uVP; out vec3 vW; out vec3 vN; out vec4 vCol; out vec4 vExt;
void main(){ mat4 M=mat4(m0,m1,m2,m3); vec4 w=M*vec4(aPos,1.0); vW=w.xyz; vec3 s=vec3(length(m0.xyz),length(m1.xyz),length(m2.xyz)); vN=normalize(mat3(M)*(aNrm/(s*s))); vCol=aCol; vExt=aExt; gl_Position=uVP*w; }`;
const FS = `#version 300 es
precision highp float; in vec3 vW; in vec3 vN; in vec4 vCol; in vec4 vExt; out vec4 o;
uniform vec3 uCam,uSun,uAmbTop,uAmbBot,uSunCol,uFogCol; uniform vec2 uFog; uniform float uBright;
float hash(vec3 p){ p=fract(p*0.3183099+vec3(.1,.2,.3)); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
void main(){
  vec3 N=normalize(vN); if(!gl_FrontFacing) N=-N; vec3 base=vCol.rgb; float mt=vExt.x; float g=0.0;
  if(mt>0.5&&mt<1.5) g=(hash(floor(vW*2.5))-.5)*0.14+(hash(floor(vW*9.))-.5)*0.06;
  else if(mt>1.5&&mt<2.5){ g=sin((vW.x*0.7+vW.z*1.3+vW.y*0.4)*7.0+hash(floor(vW*0.8))*6.0)*0.05; }
  else if(mt>5.5&&mt<6.5){ g=(hash(floor(vW*4.))-.5)*0.18; }
  else if(mt>6.5&&mt<7.5){ vec2 q=vec2(vW.x+vW.z,vW.y*1.0)*1.5; float ln=step(0.93,fract(q.y*0.9))+step(0.93,fract(q.x*0.45+floor(q.y*0.9)*0.5)); g=-0.14*min(ln,1.0)+(hash(floor(vW*3.))-.5)*0.05; }
  base*=1.0+g;
  float ndl=max(dot(N,uSun),0.0); vec3 amb=mix(uAmbBot,uAmbTop,N.y*0.5+0.5);
  vec3 V=normalize(uCam-vW); vec3 H=normalize(uSun+V); float sp=vExt.y; float spec=sp>0.0?pow(max(dot(N,H),0.0),sp*80.0+6.0)*sp:0.0;
  vec3 col=base*(amb+uSunCol*ndl)*uBright+uSunCol*spec;
  if(mt>3.5&&mt<4.5) col=base*1.5;
  float d=length(uCam-vW); float f=clamp((d-uFog.x)/max(uFog.y-uFog.x,1.0),0.0,1.0); col=mix(col,uFogCol,f);
  o=vec4(col,vCol.a); }`;
const SKY_VS = `#version 300 es
out vec2 vUv; void main(){ vec2 p=vec2((gl_VertexID<<1)&2, gl_VertexID&2); vUv=p; gl_Position=vec4(p*2.0-1.0,0.9999,1.0); }`;
const SKY_FS = `#version 300 es
precision highp float; in vec2 vUv; out vec4 o; uniform vec3 uR,uU,uF,uSun,uTop,uHor; uniform float uTan,uAsp,uNight;
float h2(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
void main(){ vec2 nd=vUv*2.0-1.0; vec3 d=normalize(uF+nd.x*uAsp*uTan*uR+nd.y*uTan*uU);
  float t=clamp(d.y*1.4+0.1,0.0,1.0); vec3 c=mix(uHor,uTop,pow(t,0.7));
  float sd=max(dot(d,uSun),0.0); c+=vec3(1.0,0.85,0.6)*(pow(sd,600.0)*3.0+pow(sd,12.0)*0.25)*(1.0-uNight);
  if(uNight>0.0&&d.y>0.0){ vec2 q=floor(d.xz/(d.y+0.3)*90.0); float s=step(0.997,h2(q)); c+=vec3(s)*uNight*0.9; }
  if(d.y<0.0) c=mix(uHor*0.8,c,smoothstep(-0.15,0.0,d.y)); o=vec4(c,1.0); }`;

class Renderer {
  constructor(canvas) {
    this.canvas = canvas; this.gl = null; this.list = []; this.quality = 'auto'; this.resScale = 1; this.drawDist = 2500; this.minPix = 0.0015; this.dprCap = 2;
    this.stats = { total: 0, drawn: 0, calls: 0 }; this.vp = null; this.camCF = new CFrame(); this.fov = 70; this.aspect = 1; this.fpsEMA = 60; this.autoScale = 1; this.lastAuto = 0;
  }
  init() {
    const gl = this.gl = this.canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
    if (!gl) return false;
    const mk = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const prog = (v, f) => { const p = gl.createProgram(); gl.attachShader(p, mk(gl.VERTEX_SHADER, v)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, f)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); return p; };
    this.pr = prog(VS, FS); this.sky = prog(SKY_VS, SKY_FS);
    this.u = {}; for (const n of ['uVP', 'uCam', 'uSun', 'uAmbTop', 'uAmbBot', 'uSunCol', 'uFogCol', 'uFog', 'uBright']) this.u[n] = gl.getUniformLocation(this.pr, n);
    this.su = {}; for (const n of ['uR', 'uU', 'uF', 'uSun', 'uTop', 'uHor', 'uTan', 'uAsp', 'uNight']) this.su[n] = gl.getUniformLocation(this.sky, n);
    this.geos = {}; for (const [k, g] of Object.entries({ box: geoBox(), wedge: geoWedge(), ball: geoSphere(), cyl: geoCylinder() })) this.geos[k] = this.makeGeo(g);
    this.emptyVao = gl.createVertexArray(); this.setQuality(this.quality);
    return true;
  }
  makeGeo(g) {
    const gl = this.gl; const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const bp = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bp); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(g.p), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    const bn = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bn); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(g.n), gl.STATIC_DRAW); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
    const bi = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bi); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(g.idx), gl.STATIC_DRAW);
    const inst = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, inst); const stride = 24 * 4;
    for (let i = 0; i < 6; i++) { gl.enableVertexAttribArray(2 + i); gl.vertexAttribPointer(2 + i, 4, gl.FLOAT, false, stride, i * 16); gl.vertexAttribDivisor(2 + i, 1); }
    gl.bindVertexArray(null);
    return { vao, inst, count: g.idx.length, arr: new Float32Array(24 * 256), cap: 256, gpuCap: 0 };
  }
  setQuality(q) {
    this.quality = q; const P = { low: [0.6, 450, 0.004, 1], medium: [0.85, 1000, 0.002, 1.5], high: [1, 3000, 0.0008, 2], auto: [1, 2000, 0.0015, 2] }[q] || [1, 2000, 0.0015, 2];
    this.resScale = P[0]; this.drawDist = P[1]; this.minPix = P[2]; this.dprCap = P[3]; this.autoScale = 1; this.resize();
  }
  setResolutionScale(s) { this.userScale = s; this.resize(); }
  resize() {
    const c = this.canvas; const dpr = Math.min(window.devicePixelRatio || 1, this.dprCap); const sc = this.resScale * (this.userScale || 1) * (this.quality === 'auto' ? this.autoScale : 1);
    const w = Math.max(2, Math.floor(c.clientWidth * dpr * sc)), h = Math.max(2, Math.floor(c.clientHeight * dpr * sc));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    this.aspect = w / h;
  }
  // ---- entidades
  shapeOf(inst) { const cn = inst.className; if (cn === 'WedgePart') return 'wedge'; if (cn === 'Part' || cn === 'SpawnLocation') { const s = inst.getEnumName('Shape'); if (s === 'Ball') return 'ball'; if (s === 'Cylinder') return 'cyl'; if (s === 'Wedge') return 'wedge'; } return 'box'; }
  add(inst) { if (inst.rend) return; const e = { inst, shape: this.shapeOf(inst), m: null, col: [0, 0, 0, 1], ext: [0, 0, 0, 0], rad: 1, cx: 0, cy: 0, cz: 0, idx: this.list.length, vis: true, alpha: false }; inst.rend = e; this.list.push(e); this.update(inst); }
  remove(inst) { const e = inst.rend; if (!e) return; const last = this.list.pop(); if (last !== e) { this.list[e.idx] = last; last.idx = e.idx; } inst.rend = null; }
  update(inst) {
    const e = inst.rend; if (!e) return; const cf = inst.get('CFrame'), s = inst.get('Size'), c = inst.get('Color'); const tr = inst.get('Transparency');
    e.shape = this.shapeOf(inst); const r = cf.r;
    e.m = new Float32Array([r[0] * s.x, r[3] * s.x, r[6] * s.x, 0, r[1] * s.y, r[4] * s.y, r[7] * s.y, 0, r[2] * s.z, r[5] * s.z, r[8] * s.z, 0, cf.x, cf.y, cf.z, 1]);
    e.cx = cf.x; e.cy = cf.y; e.cz = cf.z; e.rad = 0.5 * Math.hypot(s.x, s.y, s.z);
    const mc = MAT_CLASS[inst.get('Material')] || [0, 0.05]; const refl = inst.get('Reflectance') || 0;
    e.col = [c.r, c.g, c.b, 1 - tr]; e.ext = [mc[0], Math.min(1, mc[1] + refl * 0.8), 0, 0]; e.alpha = tr > 0.001 || mc[0] === 5; e.vis = tr < 0.999 && !e.forceHide;
    if (e.alpha && mc[0] === 5) e.col[3] = Math.min(e.col[3], 0.5 + (1 - tr) * 0.0);
  }
  worldToScreen(v) {
    if (!this.vp) return null; const m = this.vp; const x = m[0] * v.x + m[4] * v.y + m[8] * v.z + m[12], y = m[1] * v.x + m[5] * v.y + m[9] * v.z + m[13], w = m[3] * v.x + m[7] * v.y + m[11] * v.z + m[15];
    const z = m[2] * v.x + m[6] * v.y + m[10] * v.z + m[14]; if (w <= 0) return { x: 0, y: 0, depth: w, inside: false };
    const nx = x / w, ny = y / w; return { x: (nx * 0.5 + 0.5), y: (1 - (ny * 0.5 + 0.5)), depth: w, inside: nx >= -1 && nx <= 1 && ny >= -1 && ny <= 1 };
  }
  rayFromScreen(nx, ny) { // nx,ny em [0,1]
    const cf = this.camCF, t = Math.tan(this.fov * Math.PI / 360); const x = (nx * 2 - 1) * this.aspect * t, y = (1 - ny * 2) * t;
    const d = cf.vec(new Vector3(x, y, -1)); const l = d.len(); return { o: [cf.x, cf.y, cf.z], d: [d.x / l, d.y / l, d.z / l] };
  }
  // ---- frame
  render(cam, L, dtMs) {
    const gl = this.gl; if (!gl) return;
    if (dtMs) { this.fpsEMA = this.fpsEMA * 0.95 + (1000 / dtMs) * 0.05; if (this.quality === 'auto') { const now = performance.now(); if (now - this.lastAuto > 1500) { this.lastAuto = now; if (this.fpsEMA < 38 && this.autoScale > 0.5) { this.autoScale = Math.max(0.5, this.autoScale - 0.1); this.drawDist = Math.max(500, this.drawDist * 0.85); this.resize(); } else if (this.fpsEMA > 57 && this.autoScale < 1) { this.autoScale = Math.min(1, this.autoScale + 0.05); this.drawDist = Math.min(2500, this.drawDist * 1.1); this.resize(); } } } }
    this.resize(); gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    this.camCF = cam.cf; this.fov = cam.fov; const far = Math.min(Math.max(this.drawDist * 1.2, 300), 6000);
    const P = m4.persp(cam.fov * Math.PI / 180, this.aspect, 0.2, far), V = m4.fromCF(cam.cf.inverse()); const VP = this.vp = m4.mul(P, V);
    // planos do frustum
    const pl = []; const r = (i) => [VP[i], VP[4 + i], VP[8 + i], VP[12 + i]]; const r0 = r(0), r1 = r(1), r2 = r(2), r3 = r(3);
    for (const [a, s] of [[r0, 1], [r0, -1], [r1, 1], [r1, -1], [r2, 1], [r2, -1]]) { const p = [r3[0] + s * a[0], r3[1] + s * a[1], r3[2] + s * a[2], r3[3] + s * a[3]]; const l = Math.hypot(p[0], p[1], p[2]) || 1; pl.push([p[0] / l, p[1] / l, p[2] / l, p[3] / l]); }
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.disable(gl.CULL_FACE);
    // céu
    const f = cam.cf.look, ri = cam.cf.right, up = cam.cf.up;
    gl.useProgram(this.sky); gl.disable(gl.DEPTH_TEST); const su = this.su;
    gl.uniform3f(su.uR, ri.x, ri.y, ri.z); gl.uniform3f(su.uU, up.x, up.y, up.z); gl.uniform3f(su.uF, f.x, f.y, f.z); gl.uniform3f(su.uSun, L.sun[0], L.sun[1], L.sun[2]);
    gl.uniform3f(su.uTop, L.skyTop[0], L.skyTop[1], L.skyTop[2]); gl.uniform3f(su.uHor, L.skyHor[0], L.skyHor[1], L.skyHor[2]); gl.uniform1f(su.uTan, Math.tan(cam.fov * Math.PI / 360)); gl.uniform1f(su.uAsp, this.aspect); gl.uniform1f(su.uNight, L.night);
    gl.bindVertexArray(this.emptyVao); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.enable(gl.DEPTH_TEST);
    // peças
    gl.useProgram(this.pr); const u = this.u;
    gl.uniformMatrix4fv(u.uVP, false, VP); gl.uniform3f(u.uCam, cam.cf.x, cam.cf.y, cam.cf.z); gl.uniform3f(u.uSun, L.sun[0], L.sun[1], L.sun[2]);
    gl.uniform3f(u.uAmbTop, L.ambTop[0], L.ambTop[1], L.ambTop[2]); gl.uniform3f(u.uAmbBot, L.ambBot[0], L.ambBot[1], L.ambBot[2]); gl.uniform3f(u.uSunCol, L.sunCol[0], L.sunCol[1], L.sunCol[2]);
    gl.uniform3f(u.uFogCol, L.fogColor[0], L.fogColor[1], L.fogColor[2]); gl.uniform2f(u.uFog, L.fogStart, L.fogEnd); gl.uniform1f(u.uBright, L.bright);
    const counts = { box: [0, 0], wedge: [0, 0], ball: [0, 0], cyl: [0, 0] }; const dd = this.drawDist; const minPix = this.minPix; let drawn = 0;
    for (const k in this.geos) { const g = this.geos[k]; g.n0 = 0; g.n1 = 0; }
    const cx = cam.cf.x, cy = cam.cf.y, cz = cam.cf.z;
    for (let i = 0; i < this.list.length; i++) {
      const e = this.list[i]; if (!e.vis) continue;
      const dx = e.cx - cx, dy = e.cy - cy, dz = e.cz - cz; const d2 = dx * dx + dy * dy + dz * dz; const lim = dd + e.rad; if (d2 > lim * lim) continue;
      if (e.rad * e.rad < minPix * minPix * d2) continue;
      let ok = true; for (let p = 0; p < 6; p++) { const q = pl[p]; if (q[0] * e.cx + q[1] * e.cy + q[2] * e.cz + q[3] < -e.rad) { ok = false; break; } } if (!ok) continue;
      const g = this.geos[e.shape]; const pass = e.alpha ? 1 : 0; const key = pass ? 'n1' : 'n0';
      if (!g.pass) g.pass = [{ arr: new Float32Array(24 * 256), n: 0 }, { arr: new Float32Array(24 * 256), n: 0 }];
      const b = g.pass[pass]; if ((b.n + 1) * 24 > b.arr.length) { const na = new Float32Array(b.arr.length * 2); na.set(b.arr); b.arr = na; }
      const o = b.n * 24; b.arr.set(e.m, o); b.arr[o + 16] = e.col[0]; b.arr[o + 17] = e.col[1]; b.arr[o + 18] = e.col[2]; b.arr[o + 19] = e.col[3]; b.arr[o + 20] = e.ext[0]; b.arr[o + 21] = e.ext[1]; b.n++; drawn++;
    }
    let calls = 0;
    for (const pass of [0, 1]) {
      if (pass === 1) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); }
      for (const k in this.geos) {
        const g = this.geos[k]; if (!g.pass) continue; const b = g.pass[pass]; if (!b.n) continue;
        gl.bindVertexArray(g.vao); gl.bindBuffer(gl.ARRAY_BUFFER, g.inst); const bytes = b.n * 24 * 4;
        if (bytes > g.gpuCap) { g.gpuCap = Math.max(bytes, g.gpuCap * 2); gl.bufferData(gl.ARRAY_BUFFER, g.gpuCap, gl.DYNAMIC_DRAW); }
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, b.arr, 0, b.n * 24); gl.drawElementsInstanced(gl.TRIANGLES, g.count, gl.UNSIGNED_SHORT, 0, b.n); calls++; b.n = 0;
      }
    }
    gl.disable(gl.BLEND); gl.depthMask(true); gl.bindVertexArray(null);
    this.stats.total = this.list.length; this.stats.drawn = drawn; this.stats.calls = calls;
  }
}
// ---- iluminação derivada do Lighting
function computeLighting(lighting, atmosphere) {
  const clock = ((lighting.get('ClockTime') % 24) + 24) % 24; const ang = (clock - 6) / 12 * Math.PI; const elev = Math.sin(ang);
  let sx = Math.cos(ang) * 0.85, sy = Math.max(elev, -1), sz = 0.35; const sl = Math.hypot(sx, sy, sz) || 1; let sun = [sx / sl, sy / sl, sz / sl];
  const day = Math.min(1, Math.max(0, (elev + 0.1) / 0.35)); const night = 1 - day;
  if (elev < 0) sun = [-sun[0], -sun[1], -sun[2]]; // luz da lua
  const amb = lighting.get('Ambient'), oa = lighting.get('OutdoorAmbient'), br = lighting.get('Brightness');
  const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const dayTop = [0.32, 0.55, 0.92], dayHor = [0.72, 0.84, 0.96], nTop = [0.015, 0.025, 0.07], nHor = [0.05, 0.06, 0.13];
  let hor = mixc(nHor, dayHor, day); const sunset = Math.max(0, 1 - Math.abs(elev) * 4) ; hor = mixc(hor, [0.95, 0.55, 0.3], sunset * 0.55);
  const top = mixc(nTop, dayTop, day);
  const ambTop = [Math.max(oa.r, 0.12) * (0.45 + day * 0.9) + 0.04, Math.max(oa.g, 0.12) * (0.45 + day * 0.9) + 0.04, Math.max(oa.b, 0.12) * (0.55 + day * 0.9) + 0.06].map(v => v * (0.35 + 0.65 * day) + (1 - day) * 0.03);
  const ambBot = [Math.max(amb.r, 0.1) * 0.8 * (0.35 + day * 0.65), Math.max(amb.g, 0.1) * 0.8 * (0.35 + day * 0.65), Math.max(amb.b, 0.1) * 0.8 * (0.4 + day * 0.65)];
  const sunStrength = (br / 2) * (elev > 0 ? Math.min(1, elev * 2.5) * 0.95 : 0.06 * (1 - day));
  const sunCol = elev > 0 ? mixc([1, 0.6, 0.35], [1, 0.97, 0.9], Math.min(1, elev * 3)).map(v => v * sunStrength) : [0.35 * sunStrength * 3, 0.4 * sunStrength * 3, 0.6 * sunStrength * 3];
  let fogEnd = lighting.get('FogEnd'), fogStart = lighting.get('FogStart'), fogColor = (() => { const f = lighting.get('FogColor'); return [f.r, f.g, f.b]; })();
  if (atmosphere) { const d = atmosphere.get('Density'); const c = atmosphere.get('Color'); if (fogEnd > 9e4) { fogEnd = Math.min(fogEnd, 2200 / Math.max(d * 2, 0.15)); fogStart = 0; } fogColor = mixc([c.r, c.g, c.b], hor, 0.5); }
  else if (fogEnd > 9e4) { fogColor = hor; fogEnd = 6000; fogStart = 4200; }
  if (fogEnd > 9e4) { fogEnd = 1e6; }
  if (atmosphere) hor = mixc(hor, fogColor, 0.35);
  return { sun, skyTop: top, skyHor: hor, night, ambTop, ambBot, sunCol, fogColor, fogStart, fogEnd, bright: 1 };
}
