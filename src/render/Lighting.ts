import { HEIGHT_STEPS, type GBuffer } from './GBuffer.js'


export const MAX_LIGHTS = 16


export type Light = {
  x: number
  y: number
  /** height above ground */
  z: number
  radius: number
  color: readonly [number, number, number]
}


export type FrameEffects = {
  /** seconds */
  time: number
  shakeX: number
  shakeY: number
  /** red flash, 0 to 1 */
  flash: number
}


/**
 * Turns the buffer into a lit image using WebGL
 */
export class Lighting {

  public readonly canvas: HTMLCanvasElement
  private readonly _gl: WebGL2RenderingContext
  private readonly _width: number
  private readonly _height: number
  private _resources: Resources
  private readonly _lightPositions = new Float32Array(MAX_LIGHTS * 4)
  private readonly _lightColors = new Float32Array(MAX_LIGHTS * 3)

  public constructor(width: number, height: number) {
    this._width = width
    this._height = height
    this.canvas = document.createElement('canvas')
    this.canvas.width = width
    this.canvas.height = height

    const gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false })
    if (!gl) {
      throw new Error('This game needs WebGL 2, which is not available in this browser.')
    }
    this._gl = gl
    this._resources = this.createResources()

    // everything on the GPU is gone after losing the context, so start over once it's back
    this.canvas.addEventListener('webglcontextlost', e => e.preventDefault())
    this.canvas.addEventListener('webglcontextrestored', () => {
      this._resources = this.createResources()
    })
  }

  public render(buffer: GBuffer, lights: ReadonlyArray<Light>, effects: FrameEffects): void {
    const gl = this._gl
    if (gl.isContextLost()) {
      return
    }
    const { color, surface, lit, bloomA, bloomB, light, blur, composite } = this._resources
    const width = this._width
    const height = this._height

    // upload buffer
    this.bind(0, color)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, buffer.color)
    this.bind(1, surface)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, buffer.surface)

    // light it
    const count = Math.min(lights.length, MAX_LIGHTS)
    for (let i = 0; i < count; i++) {
      const { x, y, z, radius, color } = lights[i]!
      this._lightPositions.set([x, y, z, radius], i * 4)
      this._lightColors.set(color, i * 3)
    }
    gl.useProgram(light)
    gl.uniform1i(gl.getUniformLocation(light, 'uColor'), 0)
    gl.uniform1i(gl.getUniformLocation(light, 'uSurface'), 1)
    gl.uniform1i(gl.getUniformLocation(light, 'uLightCount'), count)
    gl.uniform4fv(gl.getUniformLocation(light, 'uLightPos'), this._lightPositions)
    gl.uniform3fv(gl.getUniformLocation(light, 'uLightColor'), this._lightColors)
    gl.uniform1f(gl.getUniformLocation(light, 'uTime'), effects.time)
    this.draw(lit)

    // blur whatever glows
    gl.useProgram(blur)
    gl.uniform1i(gl.getUniformLocation(blur, 'uSource'), 0)
    this.bind(0, lit.texture)
    gl.uniform2f(gl.getUniformLocation(blur, 'uStep'), 1 / bloomA.width, 0)
    gl.uniform1i(gl.getUniformLocation(blur, 'uExtract'), 1)
    this.draw(bloomA)
    this.bind(0, bloomA.texture)
    gl.uniform2f(gl.getUniformLocation(blur, 'uStep'), 0, 1 / bloomA.height)
    gl.uniform1i(gl.getUniformLocation(blur, 'uExtract'), 0)
    this.draw(bloomB)

    // put it together
    gl.useProgram(composite)
    this.bind(0, lit.texture)
    this.bind(1, bloomB.texture)
    gl.uniform1i(gl.getUniformLocation(composite, 'uLit'), 0)
    gl.uniform1i(gl.getUniformLocation(composite, 'uBloom'), 1)
    gl.uniform2f(gl.getUniformLocation(composite, 'uShake'), effects.shakeX, effects.shakeY)
    gl.uniform1f(gl.getUniformLocation(composite, 'uFlash'), effects.flash)
    this.draw(undefined)
  }

  private bind(unit: number, texture: WebGLTexture): void {
    this._gl.activeTexture(this._gl.TEXTURE0 + unit)
    this._gl.bindTexture(this._gl.TEXTURE_2D, texture)
  }

  private draw(target: Target | undefined): void {
    const gl = this._gl
    gl.bindFramebuffer(gl.FRAMEBUFFER, target?.framebuffer ?? null)
    gl.viewport(0, 0, target?.width ?? this._width, target?.height ?? this._height)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  private createResources(): Resources {
    const gl = this._gl
    gl.bindVertexArray(gl.createVertexArray())
    const halfWidth = Math.ceil(this._width / 2)
    const halfHeight = Math.ceil(this._height / 2)
    return {
      color: this.createTexture(this._width, this._height, gl.NEAREST),
      surface: this.createTexture(this._width, this._height, gl.NEAREST),
      lit: this.createTarget(this._width, this._height),
      bloomA: this.createTarget(halfWidth, halfHeight),
      bloomB: this.createTarget(halfWidth, halfHeight),
      light: this.createProgram(LIGHT_SHADER),
      blur: this.createProgram(BLUR_SHADER),
      composite: this.createProgram(COMPOSITE_SHADER)
    }
  }

  private createTexture(width: number, height: number, filter: number): WebGLTexture {
    const gl = this._gl
    const texture = gl.createTexture()!
    this.bind(0, texture)
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, width, height)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    return texture
  }

  private createTarget(width: number, height: number): Target {
    const gl = this._gl
    const texture = this.createTexture(width, height, gl.LINEAR)
    const framebuffer = gl.createFramebuffer()!
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0)
    return { texture, framebuffer, width, height }
  }

  private createProgram(fragmentSource: string): WebGLProgram {
    const gl = this._gl
    const program = gl.createProgram()!
    const sources = [[gl.VERTEX_SHADER, VERTEX_SHADER], [gl.FRAGMENT_SHADER, fragmentSource]] as const
    for (const [type, source] of sources) {
      const shader = gl.createShader(type)!
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) {
        throw new Error(`could not compile shader: ${gl.getShaderInfoLog(shader)}`)
      }
      gl.attachShader(program, shader)
    }
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
      throw new Error(`could not link shader: ${gl.getProgramInfoLog(program)}`)
    }
    return program
  }

}


type Target = {
  texture: WebGLTexture
  framebuffer: WebGLFramebuffer
  width: number
  height: number
}
type Resources = {
  color: WebGLTexture
  surface: WebGLTexture
  lit: Target
  bloomA: Target
  bloomB: Target
  light: WebGLProgram
  blur: WebGLProgram
  composite: WebGLProgram
}


// =======
// shaders
// =======


// one triangle that covers the whole screen
const VERTEX_SHADER = `#version 300 es
void main() {
  gl_Position = vec4(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0, 0.0, 1.0);
}`


const LIGHT_SHADER = `#version 300 es
precision highp float;

uniform sampler2D uColor;
uniform sampler2D uSurface;
uniform vec4 uLightPos[${MAX_LIGHTS}];
uniform vec3 uLightColor[${MAX_LIGHTS}];
uniform int uLightCount;
uniform float uTime;
out vec4 outColor;

// overall mood, tweak these to make everything darker or brighter
const vec3 AMBIENT = vec3(0.26, 0.28, 0.41);
const vec3 MOON_COLOR = vec3(0.50, 0.66, 0.88);
const vec3 MOON_DIR = vec3(-0.52, -0.60, 0.61);
// how high the moon is when casting shadows, lower means longer shadows
// (separate from MOON_DIR so the ground doesn't get darker as well)
const float MOON_SLOPE = 0.36;
const float LIGHT_BANDS = 9.0;

float heightAt(vec2 p) {
  ivec2 size = textureSize(uSurface, 0);
  return texelFetch(uSurface, clamp(ivec2(p), ivec2(0), size - 1), 0).z * ${(255 / HEIGHT_STEPS).toFixed(4)};
}

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1, 0)), f.x),
    mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x),
    f.y
  );
}

// moonlight coming through slowly moving leaves
float canopy(vec2 p) {
  vec2 sway = vec2(sin(uTime * 0.35), cos(uTime * 0.27)) * 3.0;
  float n = noise((p + sway) * 0.022) * 0.65 + noise((p - sway * 1.6) * 0.06) * 0.35;
  return mix(0.6, 1.2, floor(smoothstep(0.36, 0.64, n) * 4.0 + 0.5) / 4.0);
}

float moonShadow(vec2 p, float h) {
  vec2 dir = normalize(MOON_DIR.xy);
  for (int i = 1; i <= 36; i++) {
    float dist = float(i) * 1.25;
    if (heightAt(p + dir * dist) > h + 0.9 + dist * MOON_SLOPE) return 0.05;
  }
  return 1.0;
}

float lightShadow(vec2 p, float h, vec3 light) {
  vec2 toLight = light.xy - p;
  float steps = clamp(length(toLight) / 1.8, 2.0, 24.0);
  for (float i = 1.0; i < steps; i++) {
    float t = i / steps;
    if (heightAt(p + toLight * t) > mix(h + 0.9, light.z, t)) return 0.15;
  }
  return 1.0;
}

// darken the ground right next to taller things
float occlusion(vec2 p, float h) {
  float total = 0.0;
  for (int i = 0; i < 8; i++) {
    float angle = float(i) * 0.7854;
    float diff = heightAt(p + vec2(cos(angle), sin(angle)) * 2.2) - h;
    total += clamp(diff * 0.22, 0.0, 1.0);
  }
  return 1.0 - total * 0.085;
}

void main() {
  vec2 p = floor(gl_FragCoord.xy) + 0.5;
  vec4 base = texelFetch(uColor, ivec2(p), 0);
  vec4 surface = texelFetch(uSurface, ivec2(p), 0);
  float h = surface.z * ${(255 / HEIGHT_STEPS).toFixed(4)};
  float gloss = surface.w;
  vec3 normal = vec3((surface.xy * 255.0 - 128.0) / 127.0, 0.0);
  normal.z = sqrt(max(0.02, 1.0 - dot(normal.xy, normal.xy)));

  // moon
  // leaves only shade the ground, rocks & snake always need to be easy to see
  float shade = mix(canopy(p), 1.05, smoothstep(4.0, 7.0, h));
  float moonFacing = max(dot(normal, MOON_DIR), 0.0);
  float moon = moonFacing > 0.0 ? moonShadow(p, h) * shade : 0.0;
  vec3 light = AMBIENT * (0.7 + 0.3 * normal.z) + MOON_COLOR * moonFacing * moon;
  vec3 moonHalf = normalize(MOON_DIR + vec3(0, 0, 1));
  vec3 shine = MOON_COLOR * pow(max(dot(normal, moonHalf), 0.0), 18.0) * moon * gloss;

  // everything else
  for (int i = 0; i < uLightCount; i++) {
    vec3 toLight = vec3(uLightPos[i].xy - p, uLightPos[i].z - h);
    float falloff = 1.0 - length(toLight.xy) / uLightPos[i].w;
    if (falloff <= 0.0) continue;
    vec3 dir = normalize(toLight);
    float strength = falloff * falloff * lightShadow(p, h, uLightPos[i].xyz);
    light += uLightColor[i] * max(dot(normal, dir) * 0.85 + 0.15, 0.0) * strength;
    vec3 halfway = normalize(dir + vec3(0, 0, 1));
    shine += uLightColor[i] * pow(max(dot(normal, halfway), 0.0), 18.0) * strength * gloss;
  }
  light *= occlusion(p, h);

  // bands of light instead of smooth gradients
  float level = max(light.r, max(light.g, light.b));
  float checker = mod(p.x + p.y, 2.0) * 0.36 - 0.18;
  float banded = max(floor(level * LIGHT_BANDS + 0.5 + checker) / LIGHT_BANDS, 0.08);
  light *= banded / max(level, 0.001);

  vec3 color = base.rgb * light + shine * 0.7;
  color = max(color, base.rgb * base.a * 1.15);
  outColor = vec4(color, base.a);
}`


const BLUR_SHADER = `#version 300 es
precision highp float;

uniform sampler2D uSource;
uniform vec2 uStep;
uniform bool uExtract;
out vec4 outColor;

void main() {
  vec2 uv = gl_FragCoord.xy * (vec2(1) / vec2(textureSize(uSource, 0)));
  if (uExtract) uv *= 2.0;
  vec3 sum = vec3(0);
  float total = 0.0;
  for (int i = -7; i <= 7; i++) {
    float weight = exp(-float(i * i) / 16.0);
    vec4 value = texture(uSource, uv + uStep * float(i));
    if (uExtract) {
      float bright = max(value.r, max(value.g, value.b));
      value.rgb *= clamp(value.a * 1.2 + smoothstep(0.72, 1.0, bright) * 0.5, 0.0, 1.0);
    }
    sum += value.rgb * weight;
    total += weight;
  }
  outColor = vec4(sum / total, 1.0);
}`


const COMPOSITE_SHADER = `#version 300 es
precision highp float;

uniform sampler2D uLit;
uniform sampler2D uBloom;
uniform vec2 uShake;
uniform float uFlash;
out vec4 outColor;

void main() {
  vec2 size = vec2(textureSize(uLit, 0));

  // buffers start at the top, but the screen starts at the bottom
  vec2 p = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y) + uShake;
  vec3 color = texelFetch(uLit, clamp(ivec2(p), ivec2(0), ivec2(size) - 1), 0).rgb;
  color += texture(uBloom, p / size).rgb * 1.05;

  // teal shadows & warm highlights
  float lum = dot(color, vec3(0.3, 0.59, 0.11));
  color = mix(vec3(lum), color, 1.18);
  color += mix(vec3(-0.012, 0.004, 0.022), vec3(0.03, 0.012, -0.02), smoothstep(0.1, 0.7, lum));

  // vignette
  vec2 fromCenter = p / size - 0.5;
  color *= 1.0 - smoothstep(0.32, 0.85, length(fromCenter)) * 0.6;

  color = mix(color, vec3(0.75, 0.06, 0.08), uFlash);
  outColor = vec4(color, 1.0);
}`
