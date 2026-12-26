/* WebGL2 simulator. The convolution is done with an FFT on the GPU, so a step
   costs the same at any kernel radius. Three things keep the number of passes low:
   radix 8 and 16 butterflies, all kernel groups transformed together through
   multiple render targets, and the spectrum product and growth step folded into
   the last pass of each transform. Position, size and growth are also summed on
   the GPU, so only 64 bytes come back per frame. Falls back to the CPU engine in
   core.js when float render targets are missing; both expose the same methods. */
(function (root) {
  'use strict';
  const LC = (root.LC = root.LC || {}), core = LC.core;

  /* Turn 16 sums (taken relative to a reference point, in units of R) into measurements. */
  function summarise(q, ref, R, N) {
    const m = q[0], g = q[8], wrap = (v) => ((v % N) + N) % N; if (!(m > 0)) return { mass: 0 };
    const dx = q[1] / m, dy = q[2] / m, sxx = q[4] / m - dx * dx, syy = q[5] / m - dy * dy, sxy = q[6] / m - dx * dy, mid = (sxx + syy) / 2, dev = Math.hypot((sxx - syy) / 2, sxy);
    return {
      mass: m / (R * R), dx, dy, x: wrap(ref[0] + dx * R), y: wrap(ref[1] + dy * R), area: q[3] / (R * R), growthArea: q[7] / (R * R),
      rg: Math.sqrt(Math.max(0, sxx + syy)), axis: Math.atan2(2 * sxy, sxx - syy) / 2, major: Math.sqrt(Math.max(0, mid + dev)), minor: Math.sqrt(Math.max(0, mid - dev)),
      growth: g / (R * R), gx: g > 0 ? q[9] / g - dx : 0, gy: g > 0 ? q[10] / g - dy : 0, // growth centre, from the centre of mass
      gap: N / R - Math.max(q[12] + q[13], q[14] + q[15]),
    };
  }

  // ---------------------------------------------------------------- shaders
  const VERT = `#version 300 es
  void main(){ vec2 p = vec2((gl_VertexID<<1)&2, gl_VertexID&2); gl_Position = vec4(p*2.-1.,0.,1.); }`;
  const HEAD = '#version 300 es\nprecision highp float; precision highp int; precision highp sampler2D;\n';
  const outs = (n) => Array.from({ length: n }, (_, i) => `layout(location=${i}) out vec4 o${i};`).join('\n');
  const each = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join(' ');
  const GROWTH = `float g(int t, float u, float m, float s){ float d=u-m; if(t==1){ float q=max(0.,1.-d*d/(9.*s*s)); q*=q; return q*q*2.-1.; } if(t==2) return exp(-d*d/(2.*s*s))*2.-1.; return abs(d)<=s?1.:-1.; }`;
  /* GLSL for x = sum over j of v_j exp(i j t), for each layer. Pairs are folded in a tree, so the chain of
     dependent operations is log2(rad) long instead of rad, and only log2(rad) sines are needed. */
  function butterfly(rad, li, first, wide) { // wide: channels 4 to 6 come from a second texture, w
    const out = [], real = first; for (let k = 1; k < rad; k *= 2) out.push(`float c${k} = cos(${k}.*t), s${k} = sin(${k}.*t);`);
    for (let l = 0; l < li; l++) {
      let v = Array.from({ length: rad }, (_, j) => (real ? (l === 2 ? `vec4(v1_${j}.g,0.,v1_${j}.b,0.)` : l ? `vec4(v0_${j}.b,0.,${wide ? `v1_${j}.r` : '0.'},0.)` : `vec4(v0_${j}.r,0.,v0_${j}.g,0.)`) : `v${l}_${j}`)), k = 1, n = 0;
      while (v.length > 1) { const next = []; for (let j = 0; j < v.length; j += 2) { const name = `y${l}_${n++}`; out.push(`vec4 ${name} = ${v[j]} + turn(${v[j + 1]}, c${k}, s${k});`); next.push(name); } v = next; k *= 2; }
      out.push(`vec4 x${l} = ${v[0]};`);
    }
    return out.join('\n    ');
  }
  /* One Stockham pass of radix `rad`. Each texel holds two complex numbers; `li` layers are transformed at once.
     first: read real channels. mul: finish the forward transform and multiply by the kernel spectra of `lo` groups.
     grow: finish the inverse transform and advance the field. */
  function passShader({ rad, li, lo, first, mul, grow, wide }) {
    const reads = first ? (wide ? 2 : 1) : li, clear = 'any(lessThan(p, ivec2(wall))) || any(greaterThanEqual(p, ivec2(N - wall)))';
    return HEAD + (grow ? outs(wide ? 4 : 2) : outs(lo)) + `
  uniform sampler2D ${Array.from({ length: reads }, (_, i) => 'src' + i).join(', ')}; uniform int N, S, axis; uniform float dir;
  ${mul ? `uniform sampler2D ${Array.from({ length: lo }, (_, i) => 'ker' + i).join(', ')}; uniform ivec4 from[4];` : ''}
  ${grow ? `uniform sampler2D A${wide ? ', A2' : ''}; uniform int n, sel, wall; uniform float dt; uniform vec4 par[16]; uniform ivec2 kind[16]; uniform ${wide ? 'float hsum[6]' : 'vec3 hsum'}; ${GROWTH}` : ''}
  // Unrolled, so the texture reads overlap instead of waiting for each other.
  vec4 turn(vec4 v, float c, float s){ return vec4(c*v.x - s*v.y, c*v.y + s*v.x, c*v.z - s*v.w, c*v.w + s*v.z); }
  void main(){
    ivec2 p = ivec2(gl_FragCoord.xy), q = p, up = axis==0 ? ivec2(1,0) : ivec2(0,1); int i = axis==0 ? p.x : p.y, h = S/${rad}, e = (i/S)*h + i%h; q += up*(e-i); up *= N/${rad};
    float t = dir*6.283185307179586*float(i%S)/float(S);
    ${each(rad, (j) => each(reads, (l) => `vec4 v${l}_${j} = texelFetch(src${l}, q+up*${j}, 0);`))}
    ${butterfly(rad, li, first, wide)}
    ${mul ? `vec2 F[${wide ? 6 : 3}]; F[0] = x0.xy; F[1] = x0.zw; F[2] = ${li > 1 ? 'x1.xy' : 'vec2(0.)'};${wide ? ' F[3] = x1.zw; F[4] = x2.xy; F[5] = x2.zw;' : ''} float w = 1./float(N*N);
    ${each(lo, (g) => `{ vec4 k = texelFetch(ker${g},p,0)*w; vec2 a=k.x*F[from[${g}].x], b=k.y*F[from[${g}].y], u=k.z*F[from[${g}].z], v=k.w*F[from[${g}].w]; o${g} = vec4(a.x-b.y, a.y+b.x, u.x-v.y, u.y+v.x); }`)}`
    : grow ? `vec4 U[4]; ${each(4, (l) => `U[${l}] = ${l < li ? 'x' + l : 'vec4(0.)'};`)}
    ${wide ? `float d[6]; for(int c=0;c<6;c++) d[c] = 0.; for(int k=0;k<n;k++){ vec4 z=par[k]; d[kind[k].y] += z.z*g(kind[k].x, U[k/4][k%4], z.x, z.y); }
    for(int c=0;c<6;c++) d[c] /= max(hsum[c], 1e-9); vec3 D = vec3(d[0],d[1],d[2]), D2 = vec3(d[3],d[4],d[5]), a = texelFetch(A,p,0).rgb, a2 = texelFetch(A2,p,0).rgb; bool off = ${clear};
    o0 = vec4(off ? vec3(0.) : clamp(a + dt*D, 0., 1.), 1.); o1 = vec4(D, U[sel/4][sel%4]); o2 = vec4(off ? vec3(0.) : clamp(a2 + dt*D2, 0., 1.), 1.); o3 = vec4(D2, 0.);` : `vec3 D = vec3(0.); for(int k=0;k<n;k++){ vec4 z=par[k]; D[kind[k].y] += z.z*g(kind[k].x, U[k/4][k%4], z.x, z.y); }
    D /= max(hsum, vec3(1e-9)); vec3 a = texelFetch(A,p,0).rgb; o0 = vec4(${clear} ? vec3(0.) : clamp(a + dt*D, 0., 1.), 1.); o1 = vec4(D, U[sel/4][sel%4]);`}`
    : each(lo, (l) => `o${l} = x${l};`)} }`;
  }
  // Sums over blocks of cells: mass, first and second moments, the same for growth, and the furthest cells.
  const SUM0 = HEAD + outs(4) + `uniform sampler2D A, G, A2, G2; uniform int N, C; uniform vec2 ref; uniform float R;
  void main(){ ivec2 b = ivec2(gl_FragCoord.xy)*8; o0=o1=o2=vec4(0.); o3=vec4(-1e9);
    for(int j=0;j<8;j++) for(int i=0;i<8;i++){ ivec2 p = b+ivec2(i,j); vec3 a = texelFetch(A,p,0).rgb; vec3 g3 = max(texelFetch(G,p,0).rgb,0.); if(C<3){ g3.b=0.; if(C<2) g3.g=0.; }
      float v = a.r+a.g+a.b, g = g3.r+g3.g+g3.b; if(C>3){ v += dot(texelFetch(A2,p,0).rgb, vec3(1.)); g += dot(max(texelFetch(G2,p,0).rgb,0.), vec3(1.)); } if(v<=0. && g<=0.) continue; vec2 d = vec2(p)+.5-ref; d = (d - float(N)*floor(d/float(N)+.5))/R;
      o0 += vec4(v, v*d, v>0.?1.:0.); o1 += vec4(v*d.x*d.x, v*d.y*d.y, v*d.x*d.y, g>0.?1.:0.); o2 += vec4(g, g*d, 0.); if(v>.002) o3 = max(o3, vec4(d.x,-d.x,d.y,-d.y)); } }`;
  const SUM = HEAD + outs(4) + `uniform sampler2D s0, s1, s2, s3; uniform int F;
  void main(){ ivec2 b = ivec2(gl_FragCoord.xy)*F; o0=o1=o2=vec4(0.); o3=vec4(-1e9);
    for(int j=0;j<F;j++) for(int i=0;i<F;i++){ ivec2 p = b+ivec2(i,j); o0+=texelFetch(s0,p,0); o1+=texelFetch(s1,p,0); o2+=texelFetch(s2,p,0); o3=max(o3,texelFetch(s3,p,0)); } }`;
  /* what: 0 field, 1 growth, 2 neighbour sum, 3 kernel. Colours follow Chan's viewer: ten flat steps, one colour for 1,
     the empty colour for 0, and greys where growth is below -0.8. */
  const SHOW = HEAD + `out vec4 o; uniform sampler2D A, G, K, map, A2, G2; uniform vec4 rect; uniform vec2 centre, rot; uniform float span, gain; uniform int N, C, what, steps; uniform bool smooth_, edges, grid, open_; uniform vec3 zero, chan[6], marks[3];
  vec4 at(ivec2 p){ p = ((p%N)+N)%N; return what==0 ? texelFetch(A,p,0) : what==3 ? texelFetch(K,p,0) : texelFetch(G,p,0); }
  vec4 at2(ivec2 p){ p = ((p%N)+N)%N; return what==0 ? texelFetch(A2,p,0) : texelFetch(G2,p,0); }
  vec3 pal(float v){ if(v<=1e-6) return zero; int i = steps>0 ? (v>=1. ? 255 : int(float(int(v*10.))*25.5+12.)) : int(min(v,1.)*255.+.5); return texelFetch(map, ivec2(i,0), 0).rgb; }
  float lev(float v){ return v<=1e-6 ? 0. : v>=1. ? 1. : steps>0 ? (floor(v*10.)+1.)/11. : v; }
  void main(){ vec2 s = gl_FragCoord.xy - rect.xy; s.y = rect.w - s.y; s = (s - .5*rect.zw)/min(rect.z,rect.w)*span; vec2 q = centre + vec2(rot.x*s.x - rot.y*s.y, rot.y*s.x + rot.x*s.y);
    if(open_ && (min(q.x,q.y)<0. || max(q.x,q.y)>=float(N))){ o = vec4(zero,1.); return; } // no copies of the dish beyond its border
    ivec2 cell = ivec2(floor(q)); vec4 v, v2 = vec4(-1.); bool wide = C>3 && what<2;
    if(smooth_){ vec2 r = q-.5; ivec2 b = ivec2(floor(r)); vec2 f = r-floor(r); v = mix(mix(at(b),at(b+ivec2(1,0)),f.x), mix(at(b+ivec2(0,1)),at(b+ivec2(1,1)),f.x), f.y); if(wide) v2 = mix(mix(at2(b),at2(b+ivec2(1,0)),f.x), mix(at2(b+ivec2(0,1)),at2(b+ivec2(1,1)),f.x), f.y); } else { v = at(cell); if(wide) v2 = at2(cell); }
    vec3 col; bool light = dot(zero,vec3(.333))>.5;
    if(what>=2 || C==1){ float x = what==2 ? v.a*gain : v.r; col = pal(x); }
    else { vec3 l = vec3(lev(v.r),lev(v.g),C>2?lev(v.b):0.); col = light ? zero*mix(vec3(1.),chan[0],l.x)*mix(vec3(1.),chan[1],l.y)*mix(vec3(1.),chan[2],l.z) : min(vec3(1.), zero + l.x*chan[0] + l.y*chan[1] + l.z*chan[2]);
      if(wide){ l = vec3(lev(v2.r),lev(v2.g),lev(v2.b)); col = light ? col*mix(vec3(1.),chan[3],l.x)*mix(vec3(1.),chan[4],l.y)*mix(vec3(1.),chan[5],l.z) : min(vec3(1.), col + l.x*chan[3] + l.y*chan[4] + l.z*chan[5]); } }
    if(what==1){ float d = C==1 ? v.r : C==2 ? max(v.r,v.g) : max(v.r,max(v.g,v.b)); if(wide) d = max(d, max(v2.r,max(v2.g,v2.b))); if(d<-.8){ float k = (2.+floor((-d-.8)*20.))/15.; col = light ? zero*(1.-k) : zero + (1.-zero)*k; } }
    if(edges && what<3){ ivec2 t = ((cell%N)+N)%N; vec3 d3 = texelFetch(G,t,0).rgb, d6 = C>3 ? texelFetch(G2,t,0).rgb : vec3(0.); for(int c=0;c<C;c++){ float d = c<3 ? d3[c] : d6[c-3]; if(d>=.99) col = marks[0]; else if(abs(d)<=.1) col = marks[1]; else if(d<=-.998 && d>=-.999) col = marks[2]; } }
    if(grid){ float px = min(rect.z,rect.w)/span; if(px>=6.){ vec2 f = (q-floor(q))*px; if(min(f.x,f.y)<1.) col = mix(col, light?vec3(0.):vec3(1.), .13); } }
    o = vec4(col,1.); }`;
  const WHAT = { field: 0, growth: 1, sum: 2, kernel: 3 };
  // Radix of each pass by log2 of the grid size.
  const PLAN = { 5: [8, 4], 6: [8, 8], 7: [16, 8], 8: [16, 16], 9: [8, 8, 8], 10: [16, 8, 8], 11: [16, 16, 8] };

  class GPU {
    static create(canvas) {
      const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
      if (!gl || !gl.getExtension('EXT_color_buffer_float')) return null;
      try { return new GPU(gl, canvas); } catch (e) { console.warn('GPU engine unavailable:', e.message); return null; }
    }
    constructor(gl, canvas) {
      this.gl = gl; this.canvas = canvas; this.kind = 'GPU'; this.N = 0; this.gen = 0; this.version = 0; this.pending = null; this.sel = 0; this.programs = new Map(); this.fbos = []; this.used = null;
      gl.bindVertexArray(gl.createVertexArray()); this.map = this.tex(1, null);
      this.show = this.prog('show', SHOW); this.sum0 = this.prog('sum0', SUM0); this.sum = this.prog('sum', SUM);
      // Prove that a pass really runs before promising a GPU engine.
      const t = this.tex(8); this.target([t]); if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('float targets refused'); this.freeTargets(); gl.deleteTexture(t);
    }
    prog(key, src) {
      if (this.programs.has(key)) return this.programs.get(key);
      const gl = this.gl, p = gl.createProgram();
      for (const [t, code] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, src]]) { const s = gl.createShader(t); gl.shaderSource(s, code); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s); }
      gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      const u = {}, units = {}; let unit = 0; gl.useProgram(p); this.used = p;
      for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const a = gl.getActiveUniform(p, i), name = a.name.replace('[0]', ''); u[name] = gl.getUniformLocation(p, name); if (a.type === gl.SAMPLER_2D) { units[name] = unit; gl.uniform1i(u[name], unit++); } }
      const out = { p, u, units }; this.programs.set(key, out); return out;
    }
    use(g) { if (this.used !== g.p) { this.gl.useProgram(g.p); this.used = g.p; } return g.u; }
    tex(N, data, format) {
      const gl = this.gl, t = gl.createTexture(), [inner, outer] = format === 'one' ? [gl.R32F, gl.RED] : format === 'two' ? [gl.RG32F, gl.RG] : [gl.RGBA32F, gl.RGBA]; gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, inner, N, N, 0, outer, gl.FLOAT, data || null);
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
      return t;
    }
    setColours(palette) {
      const gl = this.gl; this.palette = palette; gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D, this.map); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, palette.lut); this.version++;
    }
    bind(g, name, t) { const gl = this.gl; if (!(name in g.units)) return; gl.activeTexture(gl.TEXTURE0 + g.units[name]); gl.bindTexture(gl.TEXTURE_2D, t); }
    /* Framebuffers are kept, one per set of targets, because re-attaching textures is slow. */
    target(list) {
      const gl = this.gl; let f = this.fbos.find((x) => x.list.length === list.length && x.list.every((t, i) => t === list[i]));
      if (!f) { f = { list: list.slice(), fb: gl.createFramebuffer() }; gl.bindFramebuffer(gl.FRAMEBUFFER, f.fb); list.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0)); gl.drawBuffers(list.map((_, i) => gl.COLOR_ATTACHMENT0 + i)); this.fbos.push(f); } else gl.bindFramebuffer(gl.FRAMEBUFFER, f.fb);
    }
    freeTargets() { this.fbos.forEach((f) => this.gl.deleteFramebuffer(f.fb)); this.fbos = []; }
    free(list) { (list || []).forEach((t) => t && this.gl.deleteTexture(t)); }
    resize(N) {
      if (N === this.N) return; this.cancelRead(); this.freeTargets(); this.free([this.A, this.B, this.G, this.A2, this.B2, this.G2].concat(this.t0, this.t1, this.Kt, this.kernelTex, (this.levels || []).flatMap((l) => l.t)));
      this.N = N; this.A = this.tex(N); this.B = this.tex(N); this.G = this.tex(N); this.A2 = this.B2 = this.G2 = null; this.t0 = []; this.t1 = []; this.Kt = []; this.kernelTex = null; this.rfft = new core.RFFT2(N);
      this.levels = []; for (let n = N; n > 1;) { const f = Math.min(8, n); n /= f; this.levels.push({ f, n, t: [0, 1, 2, 3].map(() => this.tex(n)) }); }
    }
    setRule(rule) {
      this.rule = rule; const { gl, N } = this, M = N / 2 + 1, ks = rule.kernels.slice(0, 16), re = new Float64Array(N * M), im = new Float64Array(N * M), groups = Math.ceil(ks.length / 4), wide = rule.C > 3, LF = wide ? 3 : rule.C > 2 ? 2 : 1;
      if (wide && !this.A2) { this.A2 = this.tex(N); this.B2 = this.tex(N); this.G2 = this.tex(N); } this.wide = wide; // channels 4 to 6 live in a second set of textures
      this.free(this.Kt); this.Kt = [];
      for (let g = 0; g < ks.length; g += 4) {
        const d = new Float32Array(N * N * 4);
        for (let j = 0; j < 4 && g + j < ks.length; j++) {
          this.rfft.forward(core.kernelGrid(ks[g + j], rule.R, N), re, im);
          for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const hy = y <= N / 2; d[(y * N + x) * 4 + j] = re[(hy ? x : (N - x) % N) * M + (hy ? y : N - y)]; }
        }
        this.Kt.push(this.tex(N, d));
      }
      // Scratch space. One channel and at most two kernels fit in two numbers per texel, which halves the memory traffic.
      const slim = rule.C === 1 && ks.length <= 2 ? 'two' : 'four';
      if (this.slim !== slim) { this.freeTargets(); this.free(this.t0.concat(this.t1)); this.t0 = []; this.t1 = []; this.slim = slim; }
      while (this.t0.length < Math.max(groups, LF)) { this.t0.push(this.tex(N, null, slim)); this.t1.push(this.tex(N, null, slim)); }
      // The list of passes for one step.
      const plan = (GPU.plan || PLAN)[Math.log2(N)], last = plan.length - 1; this.passes = [];
      for (const [dir, axis] of [[-1, 0], [-1, 1], [1, 1], [1, 0]]) {
        let S = 1; plan.forEach((rad, i) => {
          S *= rad; const o = { rad, li: dir < 0 ? LF : groups, lo: dir < 0 ? LF : groups, first: dir < 0 && !axis && !i, mul: dir < 0 && axis === 1 && i === last, grow: dir > 0 && !axis && i === last, wide: wide && ((dir < 0 && ((!axis && !i) || (axis === 1 && i === last))) || (dir > 0 && !axis && i === last)) };
          if (o.mul) o.lo = groups; this.passes.push(Object.assign(o, { S, axis, dir, g: this.prog(JSON.stringify([rad, o.li, o.lo, o.first, o.mul, o.grow, o.wide]), passShader(o)) }));
        });
      }
      const par = new Float32Array(64), kinds = new Int32Array(32), from = new Int32Array(16), hsum = wide ? [0, 0, 0, 0, 0, 0] : [0, 0, 0];
      ks.forEach((k, i) => { par.set([k.m, k.s, k.h, 0], i * 4); kinds.set([k.gn, k.c[1]], i * 2); from[i] = k.c[0]; hsum[k.c[1]] += k.h; });
      for (const q of this.passes) { const u = this.use(q.g); gl.uniform1i(u.N, N); if (q.mul) gl.uniform4iv(u.from, from); if (q.grow) { gl.uniform1i(u.n, ks.length); gl.uniform4fv(u.par, par); gl.uniform2iv(u.kind, kinds); wide ? gl.uniform1fv(u.hsum, hsum) : gl.uniform3fv(u.hsum, hsum); } }
      this.select(Math.min(this.sel, ks.length - 1));
    }
    /* Which kernel the neighbour-sum and kernel views show. */
    select(i) {
      this.sel = i; const k = this.rule.kernels[i], d = Float32Array.from(core.kernelGrid(k, this.rule.R, this.N)), top = d.reduce((a, v) => Math.max(a, v), 0) || 1; for (let j = 0; j < d.length; j++) d[j] /= top;
      this.free([this.kernelTex]); this.kernelTex = this.tex(this.N, d, 'one'); this.stale = true; this.version++;
    }
    setField(chs) {
      const gl = this.gl, N = this.N; gl.activeTexture(gl.TEXTURE15);
      [this.A, this.wide && this.A2].forEach((t, k) => { if (!t) return; const d = new Float32Array(N * N * 4); chs.slice(k * 3, k * 3 + 3).forEach((a, c) => { for (let i = 0; i < N * N; i++) d[i * 4 + c] = a[i]; }); gl.bindTexture(gl.TEXTURE_2D, t); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, N, N, gl.RGBA, gl.FLOAT, d); }); this.cancelRead(); this.stale = true; this.version++;
    }
    getField() {
      const gl = this.gl, N = this.N, read = (t) => { const d = new Float32Array(N * N * 4); this.target([t]); gl.readPixels(0, 0, N, N, gl.RGBA, gl.FLOAT, d); return d; }, D = [read(this.A), this.wide && read(this.A2)];
      return Array.from({ length: this.rule.C }, (_, c) => { const a = new Float64Array(N * N), d = D[c > 2 ? 1 : 0]; for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + (c % 3)]; return a; });
    }
    /* One step from A into B, leaving growth and the chosen neighbour sum in G. */
    advance(dt) {
      const gl = this.gl; let from = [this.A, this.A2], to = this.t0; gl.viewport(0, 0, this.N, this.N);
      for (const q of this.passes) {
        const u = this.use(q.g); gl.uniform1i(u.S, q.S); gl.uniform1i(u.axis, q.axis); gl.uniform1f(u.dir, q.dir);
        for (let l = 0; l < (q.first ? (this.wide ? 2 : 1) : q.li); l++) this.bind(q.g, 'src' + l, from[l]); if (q.mul) this.Kt.forEach((K, g) => this.bind(q.g, 'ker' + g, K));
        if (q.grow) { this.bind(q.g, 'A', this.A); if (this.wide) this.bind(q.g, 'A2', this.A2); gl.uniform1f(u.dt, dt); gl.uniform1i(u.sel, this.sel); gl.uniform1i(u.wall, this.wall || 0); this.target(this.wide ? [this.B, this.G, this.B2, this.G2] : [this.B, this.G]); } else this.target(to.slice(0, q.lo));
        gl.drawArrays(gl.TRIANGLES, 0, 3); from = to; to = to === this.t0 ? this.t1 : this.t0;
      }
      this.stale = false;
    }
    /* A thin absorbing edge can shave the front off a small glider and leave the rest stuck there, so every 32nd step clears a strip five times as wide. */
    step(n = 1) { const w = this.wall; for (let i = 0; i < n; i++) { this.wall = this.gen % 32 ? w : 5 * w; this.advance(1 / this.rule.T); const t = this.A; this.A = this.B; this.B = t; if (this.wide) { const t2 = this.A2; this.A2 = this.B2; this.B2 = t2; } this.gen++; } this.wall = w; this.version++; }
    /* After an edit there is no growth yet, so work it out without moving time. */
    refresh() { if (this.stale) this.advance(0); }
    /* views: [{ what, x, y, w, h (pixels, from the top left), cx, cy, span (cells), angle, smooth, edges, grid }] */
    render(views) {
      const gl = this.gl, H = this.canvas.height, P = this.palette, g = this.show; if (views.some((v) => v.edges || v.what === 'growth' || v.what === 'sum')) this.refresh();
      const u = this.use(g); gl.bindFramebuffer(gl.FRAMEBUFFER, null); this.bind(g, 'A', this.A); this.bind(g, 'G', this.G); this.bind(g, 'A2', this.wide ? this.A2 : this.A); this.bind(g, 'G2', this.wide ? this.G2 : this.G); this.bind(g, 'K', this.kernelTex); this.bind(g, 'map', this.map);
      gl.uniform1i(u.N, this.N); gl.uniform1i(u.C, this.rule.C); gl.uniform1i(u.steps, P.steps); gl.uniform3fv(u.zero, P.zero); gl.uniform3fv(u.chan, P.chan.flat()); gl.uniform3fv(u.marks, P.marks.flat()); gl.uniform1f(u.gain, 0.75 / this.rule.kernels[this.sel].m);
      for (const v of views) {
        gl.viewport(v.x, H - v.y - v.h, v.w, v.h); gl.uniform4f(u.rect, v.x, H - v.y - v.h, v.w, v.h); gl.uniform2f(u.centre, v.cx, v.cy); gl.uniform2f(u.rot, Math.cos(v.angle || 0), Math.sin(v.angle || 0)); gl.uniform1f(u.span, v.span);
        gl.uniform1i(u.what, WHAT[v.what]); gl.uniform1i(u.smooth_, v.smooth ? 1 : 0); gl.uniform1i(u.edges, v.edges ? 1 : 0); gl.uniform1i(u.grid, v.grid ? 1 : 0); gl.uniform1i(u.open_, v.open ? 1 : 0); gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
    }
    /* Measure the field without stalling the pipeline. `ref` is a point near the body, in cells. */
    requestStats(ref, cb) {
      if (this.pending) return false; const gl = this.gl; this.refresh(); let g = this.sum0, u = this.use(g);
      this.bind(g, 'A', this.A); this.bind(g, 'G', this.G); this.bind(g, 'A2', this.wide ? this.A2 : this.A); this.bind(g, 'G2', this.wide ? this.G2 : this.G); gl.uniform1i(u.N, this.N); gl.uniform1i(u.C, this.rule.C); gl.uniform2f(u.ref, ref[0], ref[1]); gl.uniform1f(u.R, this.rule.R);
      this.levels.forEach((l, i) => { if (i) { g = this.sum; u = this.use(g); gl.uniform1i(u.F, l.f); this.levels[i - 1].t.forEach((t, k) => this.bind(g, 's' + k, t)); } this.target(l.t); gl.viewport(0, 0, l.n, l.n); gl.drawArrays(gl.TRIANGLES, 0, 3); });
      const buf = gl.createBuffer(); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buf); gl.bufferData(gl.PIXEL_PACK_BUFFER, 64, gl.STREAM_READ);
      for (let k = 0; k < 4; k++) { gl.readBuffer(gl.COLOR_ATTACHMENT0 + k); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, k * 16); }
      gl.readBuffer(gl.COLOR_ATTACHMENT0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      this.pending = { cb, buf, ref: [ref[0], ref[1]], gen: this.gen, R: this.rule.R, sync: gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) }; gl.flush(); return true;
    }
    poll() {
      const q = this.pending, gl = this.gl; if (!q || gl.clientWaitSync(q.sync, 0, 0) === gl.TIMEOUT_EXPIRED) return;
      const d = new Float32Array(16); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, q.buf); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, d); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); this.cancelRead(); q.cb(summarise(d, q.ref, q.R, this.N), q.gen);
    }
    cancelRead() { const q = this.pending; if (q) { this.gl.deleteSync(q.sync); this.gl.deleteBuffer(q.buf); this.pending = null; } }
    finish() { const gl = this.gl; this.target([this.A]); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, new Float32Array(4)); }
  }

  class CPU {
    constructor(canvas) { this.canvas = canvas; this.ctx = canvas.getContext('2d'); this.kind = 'CPU'; this.N = 0; this.sel = 0; this.version = 0; }
    resize(N) { if (N !== this.N) { this.N = N; this.sim = null; } }
    setRule(rule) { this.rule = rule; if (this.sim && this.sim.rule.C === rule.C) this.sim.setRule(rule); else this.sim = new core.Sim(this.N, rule); this.select(Math.min(this.sel, rule.kernels.length - 1)); }
    select(i) { this.sel = i; const d = core.kernelGrid(this.rule.kernels[i], this.rule.R, this.N), top = d.reduce((a, v) => Math.max(a, v), 0) || 1; this.K = d.map((v) => v / top); this.G = null; this.version++; }
    get gen() { return this.sim ? this.sim.gen : 0; } set gen(v) { if (this.sim) this.sim.gen = v; }
    setField(chs) { chs.forEach((a, c) => this.sim.A[c].set(a)); this.G = null; this.version++; }
    getField() { return this.sim.A.map((a) => a.slice()); }
    setColours(p) { this.palette = p; this.version++; }
    step(n = 1) { for (let i = 0; i < n; i++) { this.sim.step(); if (this.wall) { const N = this.N, w = this.wall * (this.sim.gen % 32 ? 1 : 5); this.sim.A.forEach((a) => { for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (x < w || y < w || x >= N - w || y >= N - w) a[y * N + x] = 0; }); } } this.G = null; this.version++; }
    refresh() {
      if (this.G) return; const s = this.sim, n = this.N * this.N; this.G = s.A.map(() => new Float64Array(n)); s.A.forEach((A, c) => s.fft.forward(A, s.specs[c].re, s.specs[c].im, 0, this.N));
      s.rule.kernels.forEach((k, i) => { const F = s.specs[k.c[0]], K = s.spectra[i], D = this.G[k.c[1]], w = k.h / (s.hsum[k.c[1]] || 1), f = core.growthFn[k.gn]; for (let j = 0; j < K.length; j++) { s.re[j] = F.re[j] * K[j]; s.im[j] = F.im[j] * K[j]; } s.fft.inverse(s.re, s.im, s.U, 0, this.N); if (i === this.sel) this.sum = s.U.slice(); for (let j = 0; j < n; j++) D[j] += w * f(s.U[j], k.m, k.s); });
    }
    render(views) {
      const N = this.N, P = this.palette, zero = P.zero.map((v) => v * 255), light = zero[0] + zero[1] + zero[2] > 380, gain = 0.75 / this.rule.kernels[this.sel].m, C = this.rule.C; if (views.some((v) => v.what === 'growth' || v.what === 'sum')) this.refresh();
      const pal = (v, d, o) => { if (v <= 1e-6) { d[o] = zero[0]; d[o + 1] = zero[1]; d[o + 2] = zero[2]; return; } const i = (P.steps ? (v >= 1 ? 255 : Math.floor(v * 10) * 25.5 + 12) | 0 : Math.round(Math.min(1, v) * 255)) * 4; d[o] = P.lut[i]; d[o + 1] = P.lut[i + 1]; d[o + 2] = P.lut[i + 2]; };
      const lev = (v) => (v <= 1e-6 ? 0 : v >= 1 ? 1 : P.steps ? (Math.floor(v * 10) + 1) / 11 : v);
      for (const v of views) {
        const img = this.ctx.createImageData(v.w, v.h), d = img.data, k = v.span / Math.min(v.w, v.h), c = Math.cos(v.angle || 0) * k, s = Math.sin(v.angle || 0) * k, src = v.what === 'kernel' ? [this.K] : v.what === 'sum' ? [this.sum] : v.what === 'growth' ? this.G : this.sim.A;
        for (let y = 0, o = 0; y < v.h; y++) for (let x = 0; x < v.w; x++, o += 4) {
          const sx = x + 0.5 - v.w / 2, sy = y + 0.5 - v.h / 2, X = ((Math.floor(v.cx + c * sx - s * sy) % N) + N) % N, Y = ((Math.floor(v.cy + s * sx + c * sy) % N) + N) % N, i = Y * N + X; d[o + 3] = 255; if (v.open) { const qx = v.cx + c * sx - s * sy, qy = v.cy + s * sx + c * sy; if (qx < 0 || qy < 0 || qx >= N || qy >= N) { for (let b = 0; b < 3; b++) d[o + b] = zero[b]; continue; } }
          if (src.length === 1) pal(src[0][i] * (v.what === 'sum' ? gain : 1), d, o); else for (let b = 0; b < 3; b++) d[o + b] = 255 * src.reduce((a, q, j) => (light ? a * (1 + (P.chan[j][b] - 1) * lev(q[i])) : a + P.chan[j][b] * lev(q[i])), P.zero[b]);
          if (v.what === 'growth') { let m = -1; for (let j = 0; j < C; j++) m = Math.max(m, src[j][i]); if (m < -0.8) { const g = (2 + Math.floor((-m - 0.8) * 20)) / 15; for (let b = 0; b < 3; b++) d[o + b] = light ? zero[b] * (1 - g) : zero[b] + (255 - zero[b]) * g; } }
        }
        this.ctx.putImageData(img, v.x, v.y);
      }
    }
    requestStats(ref, cb) { cb(this.stats(ref), this.gen); return true; }
    stats(ref) {
      this.refresh(); const N = this.N, R = this.rule.R, q = new Float64Array(16); q.fill(-1e9, 12); const A = this.sim.A, G = this.G, wrap = (d) => (d - N * Math.floor(d / N + 0.5)) / R;
      for (let y = 0, i = 0; y < N; y++) { const dy = wrap(y + 0.5 - ref[1]); for (let x = 0; x < N; x++, i++) { let v = 0, g = 0; for (let c = 0; c < A.length; c++) { v += A[c][i]; g += Math.max(0, G[c][i]); } if (v <= 0 && g <= 0) continue; const dx = wrap(x + 0.5 - ref[0]); q[0] += v; q[1] += v * dx; q[2] += v * dy; q[4] += v * dx * dx; q[5] += v * dy * dy; q[6] += v * dx * dy; if (v > 0) q[3]++; if (g > 0) q[7]++; q[8] += g; q[9] += g * dx; q[10] += g * dy; if (v > 0.002) { q[12] = Math.max(q[12], dx); q[13] = Math.max(q[13], -dx); q[14] = Math.max(q[14], dy); q[15] = Math.max(q[15], -dy); } } }
      return summarise(q, ref, R, N);
    }
    poll() {} finish() {}
  }
  LC.engines = { GPU, CPU }; LC.createEngine = (canvas) => GPU.create(canvas) || new CPU(canvas);
})(typeof self !== 'undefined' ? self : this);
