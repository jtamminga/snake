import { dithered, type GBuffer } from './GBuffer.js'
import type { Light } from './Lighting.js'
import { palette, shade, type Ramp } from './palette.js'


const MAX_PARTICLES = 400
const FIREFLIES = 9


export class Particles {

  private _particles: Particle[] = []

  public clear(): void {
    this._particles = []
  }

  /**
   * Puffs of smoke spreading out over the ground
   */
  public smoke(x: number, y: number, amount: number, speed: number, size: number): void {
    for (let i = 0; i < amount; i++) {
      const angle = (i / amount) * Math.PI * 2 + Math.random() * 0.6
      const velocity = speed * (0.5 + Math.random() * 0.7)
      this.add({
        kind: 'smoke', x, y, z: 4,
        vx: Math.cos(angle) * velocity,
        vy: Math.sin(angle) * velocity - 4,
        vz: 8, gravity: 0, drag: 4,
        size: size * (0.7 + Math.random() * 0.5),
        life: 0.45 + Math.random() * 0.4,
        ramp: palette.smoke, tone: Math.random(), glow: 0
      })
    }
  }

  /**
   * Solid bits flying up and falling back down
   */
  public debris(x: number, y: number, amount: number, ramp: Ramp, force = 1): void {
    for (let i = 0; i < amount; i++) {
      const angle = Math.random() * Math.PI * 2
      const velocity = (12 + Math.random() * 38) * force
      this.add({
        kind: 'debris', x: x + Math.cos(angle) * 4, y: y + Math.sin(angle) * 4, z: 5,
        vx: Math.cos(angle) * velocity,
        vy: Math.sin(angle) * velocity,
        vz: (35 + Math.random() * 50) * force, gravity: 190, drag: 0.8,
        size: Math.random() > 0.65 ? 2 : 1,
        life: 0.6 + Math.random() * 0.5,
        ramp, tone: Math.random(), glow: 0
      })
    }
  }

  /**
   * Bright bits that give off light
   */
  public sparks(x: number, y: number, amount: number, ramp: Ramp): void {
    for (let i = 0; i < amount; i++) {
      const angle = Math.random() * Math.PI * 2
      const velocity = 20 + Math.random() * 55
      this.add({
        kind: 'debris', x, y, z: 10,
        vx: Math.cos(angle) * velocity,
        vy: Math.sin(angle) * velocity,
        vz: 10 + Math.random() * 30, gravity: 60, drag: 3,
        size: 1,
        life: 0.3 + Math.random() * 0.45,
        ramp, tone: 0.5 + Math.random() * 0.5, glow: 1
      })
    }
  }

  public update(delta: number): void {
    for (const p of this._particles) {
      const drag = Math.exp(-p.drag * delta)
      p.age += delta
      p.vx *= drag
      p.vy *= drag
      p.vz -= p.gravity * delta
      p.x += p.vx * delta
      p.y += p.vy * delta
      p.z += p.vz * delta

      // bounce off the ground
      if (p.z < 2.5 && p.vz < 0) {
        p.z = 2.5
        p.vz *= -0.35
        p.vx *= 0.5
        p.vy *= 0.5
      }
    }
    this._particles = this._particles.filter(p => p.age < p.life)
  }

  public render(buffer: GBuffer): void {
    for (const p of this._particles) {
      const remaining = 1 - p.age / p.life
      if (p.kind === 'smoke') {
        renderPuff(buffer, p, remaining)
        continue
      }
      const [r, g, b] = shade(p.ramp, p.glow > 0 ? p.tone * 0.5 + remaining * 0.5 : p.tone)
      const size = remaining < 0.3 ? 1 : p.size
      // height is shown by moving it up the screen a little
      const x = Math.round(p.x)
      const y = Math.round(p.y - p.z * 0.4)
      for (let i = 0; i < size * size; i++) {
        buffer.plot(x + i % size, y + Math.floor(i / size), p.z + 3, r, g, b, 0, -0.3, p.glow * remaining, 0, false)
      }
    }
  }

  private add(particle: Omit<Particle, 'age'>): void {
    if (this._particles.length < MAX_PARTICLES) {
      this._particles.push({ ...particle, age: 0 })
    }
  }

}


/**
 * Fireflies slowly wandering around
 */
export function renderFireflies(buffer: GBuffer, lights: Light[], time: number): void {
  for (let i = 0; i < FIREFLIES; i++) {
    const brightness = Math.max(0, Math.sin(time * (0.7 + i * 0.07) + i * 2.4))
    if (brightness < 0.05) {
      continue
    }
    const x = buffer.width * (0.5 + 0.48 * Math.sin(time * 0.05 * (1 + i * 0.13) + i * 1.9))
      + Math.sin(time * 0.9 + i) * 6
    const y = buffer.height * (0.5 + 0.48 * Math.sin(time * 0.043 * (1 + i * 0.17) + i * 3.7))
      + Math.cos(time * 1.1 + i) * 5
    buffer.plot(Math.floor(x), Math.floor(y), 22, 200, 255, 120, 0, 0, brightness, 0, false)
    lights.push({ x, y, z: 12, radius: 26, color: [0.30 * brightness, 0.48 * brightness, 0.16 * brightness] })
  }
}


function renderPuff(buffer: GBuffer, p: Particle, remaining: number): void {
  // grows quickly then slowly eaten away
  const radius = p.size * Math.min(1, 0.4 + (1 - remaining) * 3) * (0.35 + remaining * 0.65)
  const cy = p.y - p.z * 0.3
  for (let y = Math.floor(cy - radius); y <= cy + radius; y++) {
    for (let x = Math.floor(p.x - radius); x <= p.x + radius; x++) {
      const nx = (x + 0.5 - p.x) / radius
      const ny = (y + 0.5 - cy) / radius
      const distance = nx * nx + ny * ny
      if (distance > 1 || dithered(x, y, remaining * 2.2)) {
        continue
      }
      const nz = Math.sqrt(1 - distance)
      const [r, g, b] = shade(p.ramp, p.tone * 0.4 + nz * 0.5)
      buffer.plot(x, y, 13 + p.z * 0.3 + nz * radius, r, g, b, nx * 0.9, ny * 0.9, 0, 0, false)
    }
  }
}


type Particle = {
  kind: 'smoke' | 'debris'
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  gravity: number
  drag: number
  size: number
  life: number
  age: number
  ramp: Ramp
  tone: number
  glow: number
}
