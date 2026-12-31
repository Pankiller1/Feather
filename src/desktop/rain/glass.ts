import type { RainLyricStyle } from '@/stores/settings';
import { hexToRgb } from '@/services/playback/coverPalette';
import { paintScatterLettering, paintLineLettering, type RainText } from './lettering';
import type { RainField } from './water';
import glassFragment from './glass.frag?raw';

const pointVertex = `#version 300 es
layout(location=0) in vec4 point;
uniform vec2 size;
uniform float density;
out vec2 shape;
void main() {
  gl_Position = vec4((point.xy / size - .5) * vec2(2., -2.), 0., 1.);
  // Positive values stretch a falling drop, negative values carry trail life.
  float stretch = 1. + max(point.w, 0.);
  gl_PointSize = max(2., 2. * point.z * stretch * density);
  shape = vec2(point.z, point.w);
}`;

const pointFragment = `#version 300 es
precision highp float;
in vec2 shape;
out vec4 color;
void main() {
  vec2 p = gl_PointCoord * 2. - 1.;
  if (shape.y < 0.) {
    color = vec4(0., (1. - smoothstep(.35, 1., length(p))) * -shape.y, 0., 1.);
  } else {
    p.x *= (1. + shape.y) * (1. - p.y * shape.y * .56);
    float h = max(0., 1. - dot(p, p));
    color = vec4(h * min(1., shape.x * .15 + .17), 0., 0., 1.);
  }
}`;

const screenVertex = `#version 300 es
out vec2 uv;
void main() {
  vec2 pos = vec2(gl_VertexID == 1 ? 2. : 0., gl_VertexID == 2 ? 2. : 0.);
  uv = vec2(pos.x, 1. - pos.y);
  gl_Position = vec4(pos * 2. - 1., 0., 1.);
}`;

/** Two passes: stamp the water surface, then sample the city and lettering through it. */
export function createGlass(gl: WebGL2RenderingContext, city: HTMLImageElement) {
  const cleanup: (() => void)[] = [];
  function dispose() {
    for (const release of cleanup) release();
    cleanup.length = 0;
  }
  function program(vertex: string, fragment: string) {
    const result = gl.createProgram()!;
    cleanup.push(() => gl.deleteProgram(result));
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(result, shader);
      gl.deleteShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) || 'Rain shader');
    }
    gl.linkProgram(result);
    if (!gl.getProgramParameter(result, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(result) || 'Rain program');
    return result;
  }

  function texture(unit: number, source?: HTMLImageElement | HTMLCanvasElement) {
    const tex = gl.createTexture();
    cleanup.push(() => gl.deleteTexture(tex));
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (source) upload(source);
    return tex;
  }

  function upload(source: HTMLImageElement | HTMLCanvasElement) {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  }

  try {
    const points = program(pointVertex, pointFragment);
    const screen = program(screenVertex, glassFragment);
    const uniform = (name: string) => gl.getUniformLocation(screen, name);
    const style = uniform('style');
    const maskSize = uniform('maskSize');
    const pen = uniform('pen');
    const trace = uniform('trace');
    const clock = uniform('clock');
    const opacity = uniform('opacity');
    const lyricScale = uniform('lyricScale');
    const tint = uniform('tint');
    const bounds = uniform('bounds');
    const age = uniform('age');
    const lineMask = document.createElement('canvas');
    const maskContext = lineMask.getContext('2d', { alpha: false })!;
    const buffer = gl.createBuffer();
    const surface = gl.createFramebuffer();
    cleanup.push(() => gl.deleteBuffer(buffer), () => gl.deleteFramebuffer(surface));
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
    gl.blendEquation(gl.MAX);
    gl.useProgram(screen);
    gl.uniform1i(uniform('city'), 0);
    gl.uniform1i(uniform('water'), 1);
    gl.uniform1i(uniform('letters'), 2);
    texture(0, city);
    const water = texture(1);
    const letterTexture = texture(2, lineMask);
    let data = new Float32Array(0);
    let field: RainField;
    let current: RainText | null = null;
    let currentStyle: RainLyricStyle | undefined;
    let centered: ReturnType<typeof paintLineLettering> | undefined;
    let scattered: ReturnType<typeof paintScatterLettering> | undefined;

    function resize(w: number, h: number, next: RainField) {
      field = next;
      const density = w / field.width;
      gl.canvas.width = w;
      gl.canvas.height = h;
      gl.viewport(0, 0, w, h);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, water);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, surface);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, water, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
        throw new Error('Rain surface unavailable');
      }
      gl.useProgram(points);
      gl.uniform2f(gl.getUniformLocation(points, 'size'), field.width, field.height);
      gl.uniform1f(gl.getUniformLocation(points, 'density'), density);
      gl.useProgram(screen);
      const ratio = (w / h) / (city.naturalWidth / city.naturalHeight);
      gl.uniform2f(uniform('cover'), Math.min(1, ratio), Math.min(1, 1 / ratio));
      gl.uniform1f(uniform('density'), density);
      current = null;
      centered = scattered = undefined;
    }

    function draw(text: RainText | null, ms: number, frame: { opacity: number; scale: number } | null, accent: string, layout: RainLyricStyle) {
      const length = (field.drops.length + field.trails.length) * 4;
      if (data.length < length) data = new Float32Array(length + 4096);
      let i = 0;
      for (const d of field.drops) {
        data[i++] = d.x;
        data[i++] = d.y;
        data[i++] = d.radius;
        data[i++] = Math.min(.8, d.speed * .003);
      }
      for (const t of field.trails) {
        data[i++] = t.x;
        data[i++] = t.y;
        data[i++] = t.radius;
        data[i++] = -t.life;
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, surface);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(points);
      gl.enable(gl.BLEND);
      gl.enableVertexAttribArray(0);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STREAM_DRAW, 0, length);
      gl.drawArrays(gl.POINTS, 0, length / 4);
      gl.disableVertexAttribArray(0);
      gl.disable(gl.BLEND);

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.useProgram(screen);
      let changed = false;
      if (text !== current || layout !== currentStyle) {
        currentStyle = layout;
        current = text;
        centered = scattered = undefined;
        if (text && layout === 'line') {
          centered = paintLineLettering(lineMask, gl.canvas.width, gl.canvas.height, text);
          gl.uniform2f(maskSize, centered.width, centered.height);
          changed = true;
        } else if (text) {
          scattered = paintScatterLettering(maskContext, gl.canvas.width, gl.canvas.height, text);
        }
      }
      if (centered) {
        gl.uniform3fv(pen, centered.pen(ms));
        gl.uniform1f(trace, centered.trace(ms));
      } else if (scattered) {
        const layer = scattered(ms);
        gl.uniform4fv(bounds, layer.bounds);
        gl.uniform1f(age, layer.age);
        gl.uniform1f(trace, layer.trace);
        changed = layer.changed;
      }
      if (changed) {
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, letterTexture);
        upload(lineMask);
      }
      gl.uniform1f(style, layout === 'line' ? 1 : 0);
      gl.uniform1f(lyricScale, frame?.scale ?? 1);
      gl.uniform1f(clock, field.elapsed);
      const { r, g, b } = hexToRgb(accent);
      gl.uniform3f(tint, r / 255, g / 255, b / 255);
      gl.uniform1f(opacity, frame?.opacity ?? 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    return { resize, draw, dispose };
  } catch (error) {
    dispose();
    throw error;
  }
}
