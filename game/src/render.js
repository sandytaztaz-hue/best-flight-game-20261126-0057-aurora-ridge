/* render.js — hand-written raw WebGL1 renderer for AURORA RIDGE, plus a 2D
   fallback that keeps the page alive (zero errors) when WebGL is unavailable.
   Any failure in GL setup (no context, bad shader, bad program) degrades to
   the 2D view instead of throwing. Nothing in this file throws. */
'use strict';

var Renderer = (function () {
  var VS = [
    'attribute vec3 aPos; attribute vec3 aNor; attribute vec3 aCol;',
    'uniform mat4 uProj; uniform mat4 uView; uniform mat4 uModel; uniform mat3 uNorMat;',
    'varying vec3 vCol; varying vec3 vNor; varying vec3 vWorld; varying float vDist;',
    'void main(){',
    '  vec4 wp = uModel * vec4(aPos, 1.0);',
    '  vWorld = wp.xyz;',
    '  vNor = uNorMat * aNor;',
    '  vCol = aCol;',
    '  vec4 vp = uView * wp;',
    '  vDist = -vp.z;',
    '  gl_Position = uProj * vp;',
    '}',
  ].join('\n');
  var FS = [
    'precision mediump float;',
    'varying vec3 vCol; varying vec3 vNor; varying vec3 vWorld; varying float vDist;',
    'uniform vec3 uSun; uniform vec3 uFogCol; uniform float uFogNear; uniform float uFogFar;',
    'uniform float uShade; uniform float uAlpha; uniform float uTime; uniform float uPulse;',
    'uniform vec3 uTint; uniform vec3 uCam;',
    'void main(){',
    '  vec3 col = vCol * uTint;',
    '  if (uShade < 0.5) {',
    /* lit */
    '    vec3 n = normalize(vNor);',
    '    float diff = max(dot(n, uSun), 0.0);',
    '    col = vCol * uTint * (0.42 + 0.75 * diff);',
    '    col += vec3(1.0, 0.55, 0.25) * pow(max(dot(n, uSun), 0.0), 6.0) * 0.18;',
    '  } else if (uShade > 1.5 && uShade < 2.5) {',
    /* water: sun glitter + ripple + warm dawn sheen + sky mirror at grazing angles */
    '    vec3 n = normalize(vNor + vec3(sin(vWorld.x * 0.35 + uTime * 1.4) * 0.06, 0.0, cos(vWorld.z * 0.3 + uTime * 1.1) * 0.06));',
    '    float diff = max(dot(n, uSun), 0.0);',
    '    vec3 hv = normalize(uSun + vec3(0.0, 0.35, 0.0));',
    '    float spec = pow(max(dot(n, hv), 0.0), 12.0);',
    '    col = vCol * (0.6 + 0.55 * diff) + vec3(1.0, 0.8, 0.5) * spec * 0.9;',
    '    col += vec3(1.0, 0.6, 0.3) * pow(diff, 3.0) * 0.3;',
    '    vec3 vdir = normalize(uCam - vWorld);',
    '    float fres = pow(1.0 - max(dot(vdir, n), 0.0), 3.0);',
    '    col = mix(col, vec3(1.0, 0.62, 0.34), fres * 0.55);',
    '  } else if (uShade > 2.5) {',
    /* sky: vertex colour as-is */
    '    gl_FragColor = vec4(vCol * uPulse, uAlpha);',
    '    return;',
    '  }',
    '  if (uShade < 2.5) {',
    '    float f = clamp((vDist - uFogNear) / (uFogFar - uFogNear), 0.0, 1.0);',
    '    col = mix(col, uFogCol, f * 0.85);',
    '  }',
    '  gl_FragColor = vec4(col * uPulse, uAlpha);',
    '}',
  ].join('\n');

  var FOG_COL = [0.62, 0.55, 0.62];

  function makeBuf(gl, data, target) {
    var b = gl.createBuffer();
    gl.bindBuffer(target, b);
    gl.bufferData(target, data, gl.STATIC_DRAW);
    return b;
  }

  function Renderer() {
    this.mode = 'none';
    this.gl = null;
    this.meshes = {};
    this.billboard = null;
    this.proj = mat4Identity();
    this.view = mat4Identity();
  }

  Renderer.prototype.init = function (glCanvas, fbCanvas) {
    this.fb = fbCanvas;
    this.fctx = null;
    try {
      var gl = glCanvas.getContext('webgl', { antialias: true, alpha: false }) ||
               glCanvas.getContext('experimental-webgl', { antialias: true, alpha: false });
      if (!gl) { this.startFallback(); return false; }
      /* All meshes use 32-bit indices (terrain has >65k vertices): WebGL1
         needs OES_element_index_uint for UNSIGNED_INT draws. Without it every
         draw silently fails and the frame stays the clear colour. */
      if (!gl.getExtension('OES_element_index_uint')) { this.startFallback(); return false; }
      var vs = this.compile(gl, gl.VERTEX_SHADER, VS);
      var fs = this.compile(gl, gl.FRAGMENT_SHADER, FS);
      if (!vs || !fs) { this.startFallback(); return false; }
      var prog = gl.createProgram();
      gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { this.startFallback(); return false; }
      gl.useProgram(prog);
      this.gl = gl; this.prog = prog;
      this.loc = {
        aPos: gl.getAttribLocation(prog, 'aPos'),
        aNor: gl.getAttribLocation(prog, 'aNor'),
        aCol: gl.getAttribLocation(prog, 'aCol'),
        uProj: gl.getUniformLocation(prog, 'uProj'),
        uView: gl.getUniformLocation(prog, 'uView'),
        uModel: gl.getUniformLocation(prog, 'uModel'),
        uNorMat: gl.getUniformLocation(prog, 'uNorMat'),
        uSun: gl.getUniformLocation(prog, 'uSun'),
        uFogCol: gl.getUniformLocation(prog, 'uFogCol'),
        uFogNear: gl.getUniformLocation(prog, 'uFogNear'),
        uFogFar: gl.getUniformLocation(prog, 'uFogFar'),
        uShade: gl.getUniformLocation(prog, 'uShade'),
        uAlpha: gl.getUniformLocation(prog, 'uAlpha'),
        uTime: gl.getUniformLocation(prog, 'uTime'),
        uPulse: gl.getUniformLocation(prog, 'uPulse'),
        uTint: gl.getUniformLocation(prog, 'uTint'),
        uCam: gl.getUniformLocation(prog, 'uCam'),
      };
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.clearColor(0.32, 0.3, 0.48, 1);
      this.mode = 'gl';
      return true;
    } catch (e) {
      this.startFallback();
      return false;
    }
  };

  Renderer.prototype.compile = function (gl, type, src) {
    var sh = gl.createShader(type);
    if (!sh) return null;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) return null;
    return sh;
  };

  Renderer.prototype.startFallback = function () {
    this.mode = '2d';
    this.gl = null;
    try {
      this.fctx = this.fb.getContext('2d');
      this.fb.hidden = false;
    } catch (e) { this.fctx = null; }
  };

  Renderer.prototype.addMesh = function (name, data) {
    if (this.mode !== 'gl' || !data) return;
    var gl = this.gl;
    try {
      this.meshes[name] = {
        pos: makeBuf(gl, data.positions, gl.ARRAY_BUFFER),
        nor: makeBuf(gl, data.normals, gl.ARRAY_BUFFER),
        col: makeBuf(gl, data.colors, gl.ARRAY_BUFFER),
        idx: makeBuf(gl, data.indices, gl.ELEMENT_ARRAY_BUFFER),
        count: data.indices.length,
      };
    } catch (e) { /* a bad mesh must not kill the frame; skip it */ }
  };

  Renderer.prototype.buildAll = function () {
    if (this.mode !== 'gl') return;
    try {
      this.addMesh('terrain', WORLD.buildTerrain());
      this.addMesh('water', WORLD.buildWater());
      this.addMesh('river', WORLD.buildRiver());
      this.addMesh('trees', WORLD.buildTrees());
      var town = WORLD.buildTown();
      this.addMesh('town', town.solid);
      this.addMesh('townGlow', town.glow);
      this.addMesh('runway', WORLD.buildRunway());
      this.addMesh('runwayLights', WORLD.buildRunwayLights());
      this.addMesh('ring', WORLD.buildRingMesh(13, 0.9));
      this.addMesh('sky', WORLD.buildSky());
      var bb = WORLD.buildBillboards();
      this.billboards = bb;
      this.addMesh('spires', WORLD.buildSpires());
      var jet = JET.buildJet();
      this.addMesh('jet', jet.solid);
      this.addMesh('jetGlow', jet.glow);
      /* 1x1 quad for the sun disc and for camera-facing billboards */
      var q = new Mesh();
      q.zquad(0, 0, 0, 1, 1, 1, 1, 1);
      this.addMesh('sunquad', q.toArrays());
      this.addMesh('bill', q.toArrays());
    } catch (e) {
      this.startFallback();
    }
  };

  Renderer.prototype.setUniforms = function (shade, alpha, pulse, time, tint) {
    var gl = this.gl;
    gl.uniform1f(this.loc.uShade, shade);
    gl.uniform1f(this.loc.uAlpha, alpha);
    gl.uniform1f(this.loc.uPulse, pulse);
    gl.uniform1f(this.loc.uTime, time);
    gl.uniform3f(this.loc.uTint, tint ? tint[0] : 1, tint ? tint[1] : 1, tint ? tint[2] : 1);
  };

  Renderer.prototype.draw = function (name, model) {
    var gl = this.gl, m = this.meshes[name];
    if (!m) return;
    gl.uniformMatrix4fv(this.loc.uModel, false, model);
    gl.uniformMatrix3fv(this.loc.uNorMat, false, mat3FromMat4(model));
    gl.bindBuffer(gl.ARRAY_BUFFER, m.pos);
    gl.enableVertexAttribArray(this.loc.aPos);
    gl.vertexAttribPointer(this.loc.aPos, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, m.nor);
    gl.enableVertexAttribArray(this.loc.aNor);
    gl.vertexAttribPointer(this.loc.aNor, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, m.col);
    gl.enableVertexAttribArray(this.loc.aCol);
    gl.vertexAttribPointer(this.loc.aCol, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.idx);
    gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_INT, 0);
  };

  /* Billboard model matrix from the view matrix: faces the camera. */
  Renderer.prototype.billboardModel = function (pos, w, h) {
    var v = this.view;
    var rx = v[0], ry = v[4], rz = v[8];
    var ux = v[1], uy = v[5], uz = v[9];
    var m = new Float32Array(16);
    m[0] = rx * w; m[1] = ry * w; m[2] = rz * w; m[3] = 0;
    m[4] = ux * h; m[5] = uy * h; m[6] = uz * h; m[7] = 0;
    m[8] = 0; m[9] = 0; m[10] = 1; m[11] = 0;
    m[12] = pos[0]; m[13] = pos[1]; m[14] = pos[2]; m[15] = 1;
    return m;
  };

  Renderer.prototype.render = function (S) {
    if (this.mode === '2d') { this.render2d(S); return; }
    if (this.mode !== 'gl' || !this.gl) return;
    var gl = this.gl;
    try {
      gl.viewport(0, 0, 1280, 720);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      this.proj = mat4Perspective(1.05, 1280 / 720, 0.5, 4000);
      this.view = mat4LookAt(S.eye, S.center, S.up);
      gl.uniformMatrix4fv(this.loc.uProj, false, this.proj);
      gl.uniformMatrix4fv(this.loc.uView, false, this.view);
      gl.uniform3fv(this.loc.uSun, WORLD.SUN_DIR);
      gl.uniform3fv(this.loc.uCam, S.eye);
      gl.uniform3fv(this.loc.uFogCol, FOG_COL);
      gl.uniform1f(this.loc.uFogNear, 320);
      gl.uniform1f(this.loc.uFogFar, 1500);
      var I = mat4Identity();

      /* sky dome (no depth, no fog) */
      gl.disable(gl.DEPTH_TEST);
      this.setUniforms(3, 1, 1, S.time);
      var skyM = mat4Translate(S.eye[0], 0, S.eye[2]);
      this.draw('sky', skyM);
      gl.enable(gl.DEPTH_TEST);

      /* sun disc, additive-ish bright quad */
      gl.depthMask(false);
      this.setUniforms(1, 1, 1, S.time, [1, 0.85, 0.55]);
      var sd = WORLD.SUN_DIR, sl = Math.hypot(sd[0], sd[1], sd[2]);
      var sunPos = [S.eye[0] + (sd[0] / sl) * 1600, 150, S.eye[2] + (sd[2] / sl) * 1600];
      this.draw('sunquad', this.billboardModel(sunPos, 260, 260));
      gl.depthMask(true);

      /* opaque world */
      this.setUniforms(0, 1, 1, S.time);
      this.draw('terrain', I);
      this.setUniforms(2, 0.94, 1, S.time);
      this.draw('water', I);
      this.draw('river', I);
      this.setUniforms(0, 1, 1, S.time);
      this.draw('trees', I);
      this.draw('town', I);
      this.draw('runway', I);
      this.draw('spires', I);

      /* jet (hidden in cockpit view — the camera sits inside the fuselage) */
      var jetM = mat4Multiply(mat4Translate(S.jetPos[0], S.jetPos[1], S.jetPos[2]), mat4FromEuler(S.jetYaw, S.jetPitch, S.jetRoll));
      if (!S.hideJet) this.draw('jet', jetM);

      /* transparent haze / shafts / clouds: camera-facing billboards */
      gl.depthMask(false);
      var drift = Math.sin(S.time * 0.05) * 24;
      for (var bi = 0; bi < this.billboards.haze.length; bi++) {
        var hz = this.billboards.haze[bi];
        this.setUniforms(1, 0.1, 1, S.time, hz.col);
        this.draw('bill', this.billboardModel([hz.pos[0] + drift, hz.pos[1], hz.pos[2]], hz.w, hz.h));
      }
      for (var si = 0; si < this.billboards.shafts.length; si++) {
        var sh = this.billboards.shafts[si];
        this.setUniforms(1, 0.07, 1, S.time, sh.col);
        this.draw('bill', this.billboardModel(sh.pos, sh.w, sh.h));
      }
      for (var ci = 0; ci < this.billboards.clouds.length; ci++) {
        var cl = this.billboards.clouds[ci];
        this.setUniforms(1, 0.25, 1, S.time, cl.col);
        this.draw('bill', this.billboardModel([cl.pos[0] + drift * 0.5, cl.pos[1], cl.pos[2]], cl.w, cl.h));
      }
      gl.depthMask(true);

      /* additive glow: rings, lights, windows, engines */
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.depthMask(false);
      var pulse = 0.85 + 0.3 * Math.sin(S.time * 3.2);
      for (var i = 0; i < S.rings.length; i++) {
        var r = S.rings[i];
        var yaw = Math.atan2(r.dir[0], r.dir[2]);
        var rm = mat4Multiply(mat4Translate(r.pos[0], r.pos[1], r.pos[2]), mat4RotateY(yaw));
        if (r.state === 'next') this.setUniforms(1, 0.95, pulse, S.time);
        else if (r.state === 'done') this.setUniforms(1, 0.35, 1, S.time);
        else this.setUniforms(1, 0.7, 1, S.time);
        this.draw('ring', rm);
      }
      this.setUniforms(1, 0.95, 1, S.time);
      this.draw('runwayLights', I);
      this.draw('townGlow', I);
      var ab = 1 + (S.afterburner ? 0.7 : 0);
      this.setUniforms(1, 1, ab, S.time);
      if (!S.hideJet) this.draw('jetGlow', jetM);
      gl.depthMask(true);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    } catch (e) {
      /* A frame that throws must never kill the page: fall back to 2D. */
      this.startFallback();
      this.render2d(S);
    }
  };

  /* ---- 2D fallback: dawn valley painted from the same height function ---- */
  Renderer.prototype.render2d = function (S) {
    var c = this.fctx;
    if (!c) return;
    try {
      var W = 1280, H = 720;
      /* sky */
      var sky = c.createLinearGradient(0, 0, 0, 460);
      sky.addColorStop(0, '#1c2450'); sky.addColorStop(0.45, '#6a4a72');
      sky.addColorStop(0.72, '#e08a4a'); sky.addColorStop(1, '#ffd9a0');
      c.fillStyle = sky; c.fillRect(0, 0, W, 460);
      /* sun */
      var sg = c.createRadialGradient(980, 300, 8, 980, 300, 190);
      sg.addColorStop(0, 'rgba(255,236,180,0.98)'); sg.addColorStop(0.25, 'rgba(255,190,90,0.75)');
      sg.addColorStop(1, 'rgba(255,170,70,0)');
      c.fillStyle = sg; c.fillRect(760, 80, 440, 440);
      c.fillStyle = '#fff3cf';
      c.beginPath(); c.arc(980, 300, 34, 0, Math.PI * 2); c.fill();
      /* far peaks */
      ridge(c, -950, 470, 0.55, '#7d6a8e', 0.85);
      /* near ridges with pines */
      ridge(c, -620, 500, 0.8, '#4a5a44', 0.95);
      ridge(c, -300, 540, 1.0, '#2c4630', 1.0);
      /* lake */
      var lk = c.createLinearGradient(0, 500, 0, 720);
      lk.addColorStop(0, '#7d9cc4'); lk.addColorStop(0.25, '#4a7396'); lk.addColorStop(1, '#274a68');
      c.fillStyle = lk; c.fillRect(0, 520, W, 200);
      c.strokeStyle = 'rgba(255,220,150,0.5)'; c.lineWidth = 2;
      for (var i = 0; i < 7; i++) {
        var yy = 545 + i * 22;
        c.beginPath();
        c.moveTo(430 + Math.sin(S.time * 0.7 + i) * 30, yy);
        c.lineTo(880 + Math.sin(S.time * 0.5 + i * 2) * 40, yy);
        c.stroke();
      }
      /* runway + town lights, right side */
      c.fillStyle = '#23262c';
      c.beginPath(); c.moveTo(1010, 720); c.lineTo(1060, 540); c.lineTo(1090, 540); c.lineTo(1150, 720); c.closePath(); c.fill();
      c.fillStyle = '#ffe9a8';
      for (var k = 0; k < 8; k++) {
        c.fillRect(1018 + k * 14, 690 - k * 18, 5, 5);
        c.fillRect(1078 + k * 8, 690 - k * 18, 5, 5);
      }
      for (var t = 0; t < 12; t++) {
        c.fillStyle = 'rgba(255,200,110,0.9)';
        c.fillRect(1120 + (t % 4) * 22, 640 + Math.floor(t / 4) * 24, 7, 7);
      }
      /* next ring */
      var rx = 640 + Math.sin(S.time * 0.4) * 8, ry = 300;
      c.strokeStyle = 'rgba(255,210,60,0.95)'; c.lineWidth = 10;
      c.beginPath(); c.arc(rx, ry, 74, 0, Math.PI * 2); c.stroke();
      c.strokeStyle = 'rgba(255,240,170,0.9)'; c.lineWidth = 3;
      c.beginPath(); c.arc(rx, ry, 74, 0, Math.PI * 2); c.stroke();
      /* jet silhouette, banking */
      drawJet2d(c, 640, 330, S.jetRoll || 0);
      /* haze bands */
      c.fillStyle = 'rgba(235,225,235,0.14)';
      c.fillRect(0, 430, W, 26); c.fillRect(0, 500, W, 20);
      /* vignette */
      var vg = c.createRadialGradient(640, 360, 300, 640, 360, 760);
      vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(8,10,24,0.35)');
      c.fillStyle = vg; c.fillRect(0, 0, W, H);
    } catch (e) { /* the fallback itself must never throw */ }
  };

  function ridge(c, z, baseY, amp, col, alpha) {
    c.globalAlpha = alpha; c.fillStyle = col;
    c.beginPath(); c.moveTo(0, 720);
    for (var x = 0; x <= 1280; x += 16) {
      var wx = (x - 640) * 1.1;
      var h = WORLD.terrainHeight(wx, z);
      c.lineTo(x, baseY - h * amp);
    }
    c.lineTo(1280, 720); c.closePath(); c.fill();
    c.globalAlpha = 1;
    /* pine dots on the near ridge */
    if (amp >= 1) {
      c.fillStyle = '#1d3320';
      for (var i = 0; i < 90; i++) {
        var px = (i * 137) % 1280, wx2 = (px - 640) * 1.1;
        var h2 = WORLD.terrainHeight(wx2, z);
        var py = baseY - h2 * amp;
        c.beginPath();
        c.moveTo(px, py - 14); c.lineTo(px - 6, py + 2); c.lineTo(px + 6, py + 2);
        c.closePath(); c.fill();
      }
    }
  }

  function drawJet2d(c, x, y, roll) {
    c.save(); c.translate(x, y); c.rotate(roll * 0.4);
    c.fillStyle = '#dfe6ee';
    c.beginPath(); /* fuselage */
    c.moveTo(-52, 0); c.lineTo(-30, -7); c.lineTo(30, -6); c.lineTo(52, 0);
    c.lineTo(30, 7); c.lineTo(-30, 8); c.closePath(); c.fill();
    c.fillStyle = '#c8a06a'; /* wings */
    c.beginPath(); c.moveTo(-6, -4); c.lineTo(-58, -30); c.lineTo(-46, -34); c.lineTo(4, -6); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(-6, 5); c.lineTo(-58, 30); c.lineTo(-46, 34); c.lineTo(4, 7); c.closePath(); c.fill();
    c.fillStyle = '#22303f'; /* canopy */
    c.beginPath(); c.ellipse(-18, -2, 12, 5, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#ff9a3c'; /* engines */
    c.beginPath(); c.arc(50, -3, 4, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.arc(50, 3, 4, 0, Math.PI * 2); c.fill();
    c.restore();
  }

  return Renderer;
})();
