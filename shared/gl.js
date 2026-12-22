// WebGL2 setup shared by every design variant.
// WebGL2 runs on every current desktop and mobile browser, so the simulations use it instead of WebGPU:
//   particle state  -> transform feedback (core WebGL2, exact float32)
//   grid state      -> ping-pong between half-float render targets
//   density / trails -> additive blending into a half-float target

export function initGL(canvas, opts = {}) {
  const gl = canvas.getContext('webgl2', {
    antialias: false, alpha: false, depth: false, stencil: false,
    powerPreference: 'high-performance', ...opts,
  });
  if (!gl) throw new Error('WebGL2 is not available in this browser.');
  const f32 = !!gl.getExtension('EXT_color_buffer_float');
  const f16 = f32 || !!gl.getExtension('EXT_color_buffer_half_float');
  const f32linear = !!gl.getExtension('OES_texture_float_linear');
  window.__glErrors = [];
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); console.warn('[gl] context lost'); });
  canvas.addEventListener('webglcontextrestored', () => location.reload());
  return { gl, caps: { f32, f16, f32linear } };
}

function compile(gl, type, src, label) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const msg = `[glsl ${label}] ${gl.getShaderInfoLog(s)}`;
    (window.__glErrors ||= []).push(msg);
    console.error(msg);
  }
  return s;
}

// Returns { prog, u } where u.<name> is the uniform location (cached).
// feedback: names of vertex outputs to capture with transform feedback (separate buffers).
export function program(gl, vsSrc, fsSrc, { feedback, label = 'program' } = {}) {
  const prog = gl.createProgram();
  gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, vsSrc, label + ' vs'));
  gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, fsSrc, label + ' fs'));
  if (feedback) gl.transformFeedbackVaryings(prog, feedback, gl.SEPARATE_ATTRIBS);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const msg = `[glsl ${label}] link: ${gl.getProgramInfoLog(prog)}`;
    (window.__glErrors ||= []).push(msg);
    console.error(msg);
  }
  const cache = {};
  const u = new Proxy({}, { get: (_, name) => (cache[name] ??= gl.getUniformLocation(prog, name)) });
  return { prog, u };
}

// Fullscreen triangle from gl_VertexID. Draw with gl.drawArrays(gl.TRIANGLES, 0, 3).
export const FULLSCREEN_VS = `#version 300 es
void main() {
  gl_Position = vec4(float((gl_VertexID & 1) * 4 - 1), float((gl_VertexID >> 1) * 4 - 1), 0.0, 1.0);
}`;

// Render target. type: 'f16' (filterable, blendable), 'f32' (use NEAREST unless caps.f32linear), 'u8'.
export function target(gl, w, h, { type = 'f16', filter = gl.LINEAR, wrap = gl.CLAMP_TO_EDGE } = {}) {
  const [internal, format, dataType] = {
    f16: [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT],
    f32: [gl.RGBA32F, gl.RGBA, gl.FLOAT],
    u8: [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE],
  }[type];
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, dataType, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  if (status !== gl.FRAMEBUFFER_COMPLETE) {
    const msg = `[gl] framebuffer incomplete (${type}, 0x${status.toString(16)})`;
    (window.__glErrors ||= []).push(msg);
    console.error(msg);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { tex, fbo, w, h, dispose() { gl.deleteTexture(tex); gl.deleteFramebuffer(fbo); } };
}

// Match the canvas backing store to its CSS size. Returns true when it changed.
export function sizeCanvas(canvas, maxDpr = 2) {
  const dpr = Math.min(devicePixelRatio || 1, maxDpr);
  const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
  const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
  if (canvas.width === w && canvas.height === h) return false;
  canvas.width = w;
  canvas.height = h;
  return true;
}

// One-line notice when WebGL2 is missing. The page stays readable without the simulation.
export function glFallback(err, theme = 'dark') {
  console.warn(err);
  const fg = theme === 'dark' ? '236,234,228' : '20,20,22';
  const n = document.createElement('div');
  n.textContent = 'WebGL2 is off in this browser. The simulation is not running.';
  n.style.cssText = `position:fixed;left:16px;bottom:16px;z-index:50;font:12px/1.4 ui-monospace,Menlo,monospace;color:rgba(${fg},.7)`;
  document.body.appendChild(n);
}
