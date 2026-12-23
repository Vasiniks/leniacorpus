/* WebGL2 simulator. The convolution is done with an FFT on the GPU, so a step
   costs the same at any kernel radius. Falls back to the CPU engine in core.js
   when float render targets are missing; both expose the same methods. */
(function (root) {
  'use strict';
  const LC = (root.LC = root.LC || {}), core = LC.core;

  const VERT = `#version 300 es
  void main(){ vec2 p = vec2((gl_VertexID<<1)&2, gl_VertexID&2); gl_Position = vec4(p*2.-1.,0.,1.); }`;
  const HEAD = '#version 300 es\nprecision highp float; precision highp int; precision highp sampler2D;\nout vec4 o;\n';
  // Stockham pass (radix 4, or 2 when log2 N is odd) on two complex numbers per texel (rg and ba).
  const FFT = HEAD + `uniform sampler2D src; uniform int N, S, rad, axis; uniform float dir;
  vec4 turn(vec4 v, float t){ float c = cos(t), s = sin(t); return vec4(c*v.x - s*v.y, c*v.y + s*v.x, c*v.z - s*v.w, c*v.w + s*v.z); }
  vec4 at(ivec2 p, int e){ if(axis==0) p.x=e; else p.y=e; return texelFetch(src,p,0); }
  void main(){ ivec2 p = ivec2(gl_FragCoord.xy); int i = axis==0 ? p.x : p.y, h = S/rad, e = (i/S)*h + i%h, d = N/rad;
    float t = dir*6.283185307179586*float(i%S)/float(S); o = at(p,e) + turn(at(p,e+d),t);
    if(rad==4) o += turn(at(p,e+2*d),2.*t) + turn(at(p,e+3*d),3.*t); }`;
  // Channels arrive packed as (a0 + i a1, a2). Unpack, multiply by four real kernel spectra, repack.
  const MUL = HEAD + `uniform sampler2D src, ker; uniform int N; uniform ivec4 from;
  vec2 A[3];
  vec2 pick(int c){ return c==0?A[0]:c==1?A[1]:A[2]; }
  void main(){ ivec2 p = ivec2(gl_FragCoord.xy), q = (ivec2(N)-p)%N; vec4 z = texelFetch(src,p,0), w = texelFetch(src,q,0), k = texelFetch(ker,p,0);
    A[0] = .5*vec2(z.x+w.x, z.y-w.y); A[1] = .5*vec2(z.y+w.y, w.x-z.x); A[2] = z.zw;
    vec2 a=k.x*pick(from.x), b=k.y*pick(from.y), c=k.z*pick(from.z), d=k.w*pick(from.w);
    o = vec4(a.x-b.y, a.y+b.x, c.x-d.y, c.y+d.x) / float(N*N); }`;
  const GROW = HEAD + `uniform sampler2D A, U0, U1, U2, U3; uniform int n, out_growth; uniform float dt;
  uniform vec4 par[16]; uniform ivec2 kind[16]; uniform vec3 hsum;
  float g(int t, float u, float m, float s){ float d=u-m; if(t==1){ float q=max(0.,1.-d*d/(9.*s*s)); q*=q; return q*q*2.-1.; } if(t==2) return exp(-d*d/(2.*s*s))*2.-1.; return abs(d)<=s?1.:-1.; }
  void main(){ ivec2 p = ivec2(gl_FragCoord.xy); vec4 u[4]; u[0]=texelFetch(U0,p,0); u[1]=texelFetch(U1,p,0); u[2]=texelFetch(U2,p,0); u[3]=texelFetch(U3,p,0);
    vec3 D = vec3(0.); for(int i=0;i<n;i++){ vec4 q=par[i]; D[kind[i].y] += q.z*g(kind[i].x, u[i/4][i%4], q.x, q.y); }
    D /= max(hsum, vec3(1e-9)); vec3 a = texelFetch(A,p,0).rgb;
    o = out_growth==1 ? vec4(D,1.) : vec4(clamp(a + dt*D, 0., 1.), 1.); }`;
  const SHOW = HEAD + `uniform sampler2D src, map; uniform vec2 centre, res; uniform float span; uniform int N, C, mode; uniform float gain;
  vec3 at(ivec2 p){ return texelFetch(src, ((p%N)+N)%N, 0).rgb; }
  void main(){ vec2 s = gl_FragCoord.xy; s.y = res.y - s.y; vec2 q = centre + (s - .5*res)/min(res.x,res.y)*span - .5; ivec2 b = ivec2(floor(q)); vec2 f = q - floor(q);
    vec3 v = mix(mix(at(b),at(b+ivec2(1,0)),f.x), mix(at(b+ivec2(0,1)),at(b+ivec2(1,1)),f.x), f.y);
    if(mode==2) v = v*.5+.5; else v *= gain;
    vec3 col;
    if(C==1) col = texture(map, vec2(clamp(v.x,0.,1.)*.99609+.00195,.5)).rgb;
    else { vec3 zero = texture(map, vec2(.00195,.5)).rgb; vec3 c0=vec3(.29,.23,.62), c1=vec3(.88,.33,.50), c2=vec3(.10,.60,.62); v=clamp(v,0.,1.);
      float lum = dot(zero,vec3(.333)); if(lum>.5) col = zero*mix(vec3(1.),c0,v.x)*mix(vec3(1.),c1,v.y)*mix(vec3(1.),c2,v.z); else col = zero + v.x*c0*1.5 + v.y*c1*1.1 + v.z*c2*1.2; }
    o = vec4(col,1.); }`;

  class GPU {
    static create(canvas) {
      const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: true });
      if (!gl || !gl.getExtension('EXT_color_buffer_float')) return null;
      try { return new GPU(gl, canvas); } catch (e) { console.warn('GPU engine unavailable:', e.message); return null; }
    }
    constructor(gl, canvas) {
      this.gl = gl; this.canvas = canvas; this.kind = 'GPU'; this.N = 0; this.gen = 0; this.pending = null;
      gl.bindVertexArray(gl.createVertexArray());
      this.p = { fft: this.prog(FFT), mul: this.prog(MUL), grow: this.prog(GROW), show: this.prog(SHOW) };
      this.map = gl.createTexture(); this.setColours(new Uint8Array(1024).fill(255));
      this.zero = this.tex(1, new Float32Array(4)); this.fb = gl.createFramebuffer();
    }
    prog(fs) {
      const gl = this.gl, p = gl.createProgram();
      for (const [t, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, fs]]) { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s); }
      gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      const u = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const name = gl.getActiveUniform(p, i).name.replace('[0]', ''); u[name] = gl.getUniformLocation(p, name); }
      return { p, u };
    }
    tex(N, data) {
      const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, N, N, 0, gl.RGBA, gl.FLOAT, data || null);
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
      return t;
    }
    setColours(rgba) {
      const gl = this.gl; gl.bindTexture(gl.TEXTURE_2D, this.map); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    }
    bind(unit, t, loc) { const gl = this.gl; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(loc, unit); }
    draw(target) { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target, 0); gl.viewport(0, 0, this.N, this.N); gl.drawArrays(gl.TRIANGLES, 0, 3); }
    resize(N) {
      if (N === this.N) return; const gl = this.gl;
      if (this.N) { [this.A, this.B, this.t0, this.t1, this.G].concat(this.U, this.Kt || []).forEach((t) => gl.deleteTexture(t)); this.Kt = null; }
      this.N = N; this.A = this.tex(N); this.B = this.tex(N); this.t0 = this.tex(N); this.t1 = this.tex(N); this.G = this.tex(N); this.U = [0, 1, 2, 3].map(() => this.tex(N));
      this.rfft = new core.RFFT2(N); this.cancelRead();
    }
    setRule(rule) {
      this.rule = rule; const { gl, N } = this, M = N / 2 + 1, ks = rule.kernels.slice(0, 16), re = new Float64Array(N * M), im = new Float64Array(N * M);
      (this.Kt || []).forEach((t) => gl.deleteTexture(t)); this.Kt = [];
      for (let g = 0; g < ks.length; g += 4) {
        const d = new Float32Array(N * N * 4);
        for (let j = 0; j < 4 && g + j < ks.length; j++) {
          this.rfft.forward(core.kernelGrid(ks[g + j], rule.R, N), re, im);
          for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const hy = y <= N / 2; d[(y * N + x) * 4 + j] = re[(hy ? x : (N - x) % N) * M + (hy ? y : N - y)]; }
        }
        this.Kt.push(this.tex(N, d));
      }
      this.par = new Float32Array(64); this.kinds = new Int32Array(32); this.from = []; this.hsum = [0, 0, 0];
      ks.forEach((k, i) => { this.par.set([k.m, k.s, k.h, 0], i * 4); this.kinds.set([k.gn, k.c[1]], i * 2); this.hsum[k.c[1]] += k.h; });
      for (let g = 0; g < ks.length; g += 4) this.from.push([0, 1, 2, 3].map((j) => (ks[g + j] ? ks[g + j].c[0] : 0)));
      this.stale = true;
    }
    setField(chs) {
      const gl = this.gl, N = this.N, d = new Float32Array(N * N * 4);
      chs.forEach((a, c) => { for (let i = 0; i < N * N; i++) d[i * 4 + c] = a[i]; });
      gl.bindTexture(gl.TEXTURE_2D, this.A); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, N, N, gl.RGBA, gl.FLOAT, d); this.cancelRead(); this.stale = true;
    }
    split(d) { return Array.from({ length: this.rule.C }, (_, c) => { const a = new Float64Array(this.N * this.N); for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + c]; return a; }); }
    attachA() { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.A, 0); }
    getField() { const gl = this.gl, d = new Float32Array(this.N * this.N * 4); this.attachA(); gl.readPixels(0, 0, this.N, this.N, gl.RGBA, gl.FLOAT, d); return this.split(d); }
    fft(src, dir, dst) {
      const gl = this.gl, { p, u } = this.p.fft; gl.useProgram(p); gl.uniform1i(u.N, this.N); gl.uniform1f(u.dir, dir); let from = src, a = this.t0, b = this.t1; if (from === a) { a = this.t1; b = this.t0; }
      const odd = Math.log2(this.N) & 1, total = 2 * Math.ceil(Math.log2(this.N) / 2); let n = 0;
      for (let axis = 0; axis < 2; axis++) {
        gl.uniform1i(u.axis, axis);
        for (let S = odd ? 2 : 4; S <= this.N; S *= 4) {
          gl.uniform1i(u.S, S); gl.uniform1i(u.rad, S === 2 ? 2 : 4); this.bind(0, from, u.src);
          const to = ++n === total && dst ? dst : a; this.draw(to); from = to; if (to === a) { const t = a; a = b; b = t; }
        }
      }
      return from;
    }
    potentials() {
      const gl = this.gl, spec = this.fft(this.A, -1, this.B);
      this.Kt.forEach((K, g) => { const { p, u } = this.p.mul; gl.useProgram(p); gl.uniform1i(u.N, this.N); gl.uniform4iv(u.from, this.from[g]); this.bind(0, spec, u.src); this.bind(1, K, u.ker); this.draw(this.t0); this.fft(this.t0, 1, this.U[g]); });
    }
    grow(target, growthOnly) {
      const gl = this.gl, { p, u } = this.p.grow; gl.useProgram(p); this.bind(0, this.A, u.A); for (let i = 0; i < 4; i++) this.bind(i + 1, i < this.Kt.length ? this.U[i] : this.zero, u['U' + i]);
      gl.uniform1i(u.n, Math.min(16, this.rule.kernels.length)); gl.uniform1i(u.out_growth, growthOnly ? 1 : 0); gl.uniform1f(u.dt, 1 / this.rule.T); gl.uniform4fv(u.par, this.par); gl.uniform2iv(u.kind, this.kinds); gl.uniform3fv(u.hsum, this.hsum); this.draw(target);
    }
    step(n = 1) { for (let i = 0; i < n; i++) { this.potentials(); this.grow(this.B, false); const t = this.A; this.A = this.B; this.B = t; this.gen++; } this.stale = true; }
    /* mode 0 field, 1 neighbour sum, 2 growth. */
    render(v) {
      const gl = this.gl; let src = this.A;
      if (v.mode) { if (this.stale) { this.potentials(); this.grow(this.G, true); this.stale = false; } src = v.mode === 1 ? this.U[0] : this.G; }
      const { p, u } = this.p.show; gl.useProgram(p); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      this.bind(0, src, u.src); this.bind(1, this.map, u.map); gl.uniform2f(u.centre, v.x, v.y); gl.uniform2f(u.res, this.canvas.width, this.canvas.height); gl.uniform1f(u.span, v.span); gl.uniform1i(u.N, this.N); gl.uniform1i(u.C, v.mode === 1 ? 1 : this.rule.C); gl.uniform1i(u.mode, v.mode || 0); gl.uniform1f(u.gain, v.mode === 1 ? 2 : 1); gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    /* Read the field without stalling the pipeline; cb gets one array per channel. */
    requestField(cb) {
      if (this.pending) return false; const gl = this.gl, buf = gl.createBuffer(), bytes = this.N * this.N * 16; this.attachA();
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buf); gl.bufferData(gl.PIXEL_PACK_BUFFER, bytes, gl.STREAM_READ); gl.readPixels(0, 0, this.N, this.N, gl.RGBA, gl.FLOAT, 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      this.pending = { buf, bytes, cb, gen: this.gen, sync: gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) }; gl.flush(); return true;
    }
    poll() {
      const q = this.pending, gl = this.gl; if (!q) return; const s = gl.clientWaitSync(q.sync, 0, 0); if (s === gl.TIMEOUT_EXPIRED) return;
      const d = new Float32Array(q.bytes / 4); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, q.buf); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, d); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); this.cancelRead(); q.cb(this.split(d), q.gen);
    }
    cancelRead() { const q = this.pending; if (q) { this.gl.deleteBuffer(q.buf); this.gl.deleteSync(q.sync); this.pending = null; } }
    finish() { this.getField(); }
  }

  class CPU {
    constructor(canvas) { this.canvas = canvas; this.ctx = canvas.getContext('2d'); this.kind = 'CPU'; this.N = 0; this.lut = new Uint8Array(1024); }
    resize(N) { this.N = N; this.sim = null; }
    setRule(rule) { this.rule = rule; if (this.sim && this.sim.N === this.N && this.sim.rule.C === rule.C) this.sim.setRule(rule); else this.sim = new core.Sim(this.N, rule); }
    get gen() { return this.sim ? this.sim.gen : 0; } set gen(v) { if (this.sim) this.sim.gen = v; }
    setField(chs) { chs.forEach((a, c) => this.sim.A[c].set(a)); }
    getField() { return this.sim.A.map((a) => a.slice()); }
    setColours(c) { this.lut = c; }
    step(n = 1) { for (let i = 0; i < n; i++) this.sim.step(); }
    render(v) {
      const { width: w, height: h } = this.canvas, N = this.N, img = this.ctx.createImageData(w, h), A = this.sim.total(), k = v.span / Math.min(w, h);
      for (let y = 0, o = 0; y < h; y++) { const Y = ((Math.floor(v.y + (y - h / 2) * k) % N) + N) % N; for (let x = 0; x < w; x++, o += 4) { const X = ((Math.floor(v.x + (x - w / 2) * k) % N) + N) % N, i = Math.min(255, (A[Y * N + X] * 255) | 0) * 4; img.data[o] = this.lut[i]; img.data[o + 1] = this.lut[i + 1]; img.data[o + 2] = this.lut[i + 2]; img.data[o + 3] = 255; } }
      this.ctx.putImageData(img, 0, 0);
    }
    requestField(cb) { cb(this.getField(), this.gen); return true; }
    poll() {} finish() {}
  }
  LC.createEngine = (canvas) => GPU.create(canvas) || new CPU(canvas);
})(typeof self !== 'undefined' ? self : this);
