import { GBuffer } from './GBuffer.js'
import { fbm, hash, noise } from './noise.js'
import { palette, shade, type Rgb } from './palette.js'
import { slopeToNormal } from './Sprite.js'


/**
 * Overgrown ruins, baked once since it never changes (besides the grass)
 */
export class Ground {

  public readonly buffer: GBuffer
  private readonly _cell: number
  private readonly _seed: number
  private readonly _blades: Blade[]

  public constructor(width: number, height: number, cell: number, seed: number) {
    this.buffer = new GBuffer(width, height)
    this._cell = cell
    this._seed = seed
    this._blades = []
    this.bake()
    this.plantGrass()
  }

  /**
   * @param pushX position of something the grass should bend away from
   */
  public renderGrass(target: GBuffer, time: number, pushX: number, pushY: number): void {
    for (const blade of this._blades) {
      const wind = Math.sin(time * 1.6 + blade.x * 0.05 + blade.y * 0.03) * 0.8
        + Math.sin(time * 3.7 + blade.phase) * 0.35

      // bend away from the snake
      const dx = blade.x - pushX
      const dy = blade.y - pushY
      const distance = Math.sqrt(dx * dx + dy * dy)
      const push = Math.max(0, 1 - distance / 16) * 2.5
      const lean = blade.lean + wind + (dx >= 0 ? push : -push)

      for (let i = 0; i < blade.length; i++) {
        const t = i / blade.length
        const color = shade(palette.moss, 0.2 + t * 0.7 + blade.tone)
        target.plot(
          Math.round(blade.x + lean * t * t),
          Math.round(blade.y - i),
          2 + i * 0.25,
          color[0], color[1], color[2],
          lean * 0.12, -0.25, 0, 0
        )
      }
    }
  }

  private bake(): void {
    const { width, height, depth } = this.buffer
    const seed = this._seed
    const colors: Rgb[] = new Array(width * height)

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x
        const texel = this.slabAt(x, y) ?? this.dirtAt(x, y)
        depth[i] = texel.height
        colors[i] = texel.color
      }
    }
    for (let i = 0; i < 5; i++) {
      this.growRoot(i, colors)
    }

    // clear depth since plotting checks it
    const heights = depth.slice()
    depth.fill(-1)
    const heightAt = (x: number, y: number) =>
      heights[Math.max(0, Math.min(height - 1, y)) * width + Math.max(0, Math.min(width - 1, x))]!
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const [nx, ny] = slopeToNormal(
          (heightAt(x - 1, y) - heightAt(x + 1, y)) * 0.6,
          (heightAt(x, y - 1) - heightAt(x, y + 1)) * 0.6
        )

        // slightly alternate cells so the grid stays readable
        const checker = (Math.floor(x / this._cell) + Math.floor(y / this._cell)) % 2 === 0
        const tone = (checker ? 1.0 : 0.88) * (0.9 + noise(x * 0.03, y * 0.03, seed + 90) * 0.2)
        const [r, g, b] = colors[y * width + x]!
        this.buffer.plot(x, y, heightAt(x, y), r * tone, g * tone, b * tone, nx, ny, 0, 0)
      }
    }
  }

  private isSlab(column: number, row: number): boolean {
    return fbm(column * 0.33, row * 0.33, this._seed + 10) + hash(column, row, this._seed + 11) * 0.22 > 0.63
  }

  private slabAt(x: number, y: number): GroundTexel | undefined {
    const cell = this._cell
    const seed = this._seed
    const column = Math.floor(x / cell)
    const row = Math.floor(y / cell)
    if (!this.isSlab(column, row)) {
      return undefined
    }

    // worn down edges
    const localX = x - column * cell + 0.5
    const localY = y - row * cell + 0.5
    const edge = Math.min(localX, localY, cell - localX, cell - localY)
    if (edge < 0.6 + noise(x * 0.25, y * 0.25, seed + 12) * 2) {
      return undefined
    }

    // broken off corner
    const corner = Math.floor(hash(column, row, seed + 13) * 4)
    const cornerX = corner % 2 === 0 ? localX : cell - localX
    const cornerY = corner < 2 ? localY : cell - localY
    if (cornerX + cornerY + noise(x * 0.4, y * 0.4, seed + 14) * 4 < hash(column, row, seed + 15) * 15) {
      return undefined
    }

    // moss
    const moss = fbm(x * 0.05, y * 0.05, seed + 16)
    if (moss + hash(x, y, seed + 17) * 0.1 > 0.63) {
      return { height: 2.3 + noise(x * 0.5, y * 0.5, seed) * 0.6, color: shade(palette.moss, noise(x * 0.3, y * 0.3, seed + 18)) }
    }

    // crack
    const crack = Math.abs(fbm(x * 0.055, y * 0.055, seed + 19) - 0.5)
    if (crack < 0.011) {
      return { height: 0.8, color: palette.slab[0]! }
    }

    const tilt = (localX - cell / 2) * (hash(column, row, seed + 20) - 0.5) * 0.05
      + (localY - cell / 2) * (hash(column, row, seed + 21) - 0.5) * 0.05
    const value = fbm(x * 0.13, y * 0.13, seed + 22) + (hash(column, row, seed + 23) - 0.5) * 0.3
    return {
      height: 1.7 + tilt + noise(x * 0.3, y * 0.3, seed + 24) * 0.35,
      color: shade(palette.slab, value)
    }
  }

  private dirtAt(x: number, y: number): GroundTexel {
    const seed = this._seed

    // pebbles
    const pebbleX = Math.floor(x / 5)
    const pebbleY = Math.floor(y / 5)
    if (hash(pebbleX, pebbleY, seed + 30) > 0.93) {
      const dx = x - pebbleX * 5 - 2
      const dy = y - pebbleY * 5 - 2
      const size = 1 + hash(pebbleX, pebbleY, seed + 31)
      if (dx * dx + dy * dy <= size * size) {
        return { height: 1.6, color: palette.slab[dy < 0 ? 2 : 1]! }
      }
    }

    // patches of grass
    const grass = fbm(x * 0.035, y * 0.035, seed + 32) + hash(x, y, seed + 33) * 0.08
    if (grass > 0.56) {
      const value = fbm(x * 0.2, y * 0.2, seed + 34) * 0.9
      return { height: 0.6 + value, color: shade(palette.moss, value) }
    }

    const value = fbm(x * 0.12, y * 0.12, seed + 35)
    return { height: value * 1.2, color: shade(palette.dirt, value * 1.15 - 0.08) }
  }

  private growRoot(index: number, colors: Rgb[]): void {
    const { width, height, depth } = this.buffer
    const random = (n: number) => hash(index, n, this._seed + 40)

    // start at an edge and grow towards the middle
    const vertical = random(0) > 0.5
    let x = vertical ? random(1) * width : (random(2) > 0.5 ? 0 : width)
    let y = vertical ? (random(2) > 0.5 ? 0 : height) : random(1) * height
    let angle = Math.atan2(height / 2 - y, width / 2 - x) + (random(3) - 0.5)
    const length = 45 + random(4) * 70

    for (let step = 0; step < length; step++) {
      angle += (noise(step * 0.12, index * 7, this._seed + 41) - 0.5) * 0.22
      x += Math.cos(angle)
      y += Math.sin(angle)
      const radius = 1.7 * (1 - step / length) + 0.4
      for (let py = Math.floor(y - radius); py <= y + radius; py++) {
        for (let px = Math.floor(x - radius); px <= x + radius; px++) {
          const distance = Math.hypot(px + 0.5 - x, py + 0.5 - y)
          if (px < 0 || py < 0 || px >= width || py >= height || distance > radius) {
            continue
          }
          const i = py * width + px
          const top = 1.4 + Math.sqrt(radius * radius - distance * distance) * 0.8
          if (top > depth[i]!) {
            depth[i] = top
            colors[i] = shade(palette.root, hash(px, py, this._seed + 42) * 0.5 + (1 - distance / radius) * 0.5)
          }
        }
      }
    }
  }

  private plantGrass(): void {
    const { width, height } = this.buffer
    for (let i = 0; i < 520; i++) {
      const x = Math.floor(hash(i, 1, this._seed + 50) * width)
      const y = Math.floor(hash(i, 2, this._seed + 50) * height)
      const grass = fbm(x * 0.035, y * 0.035, this._seed + 32)
      if (grass < 0.53 || this.isSlab(Math.floor(x / this._cell), Math.floor(y / this._cell))) {
        continue
      }
      for (let j = 0; j < 4; j++) {
        this._blades.push({
          x: x + j * 1.5 - 2,
          y: y + Math.round(hash(i, j, this._seed + 51) * 2),
          length: 3 + Math.floor(hash(i, j, this._seed + 52) * 4),
          lean: (j - 1.5) * 1.1,
          phase: hash(i, j, this._seed + 53) * 6,
          tone: hash(i, j, this._seed + 54) * 0.2
        })
      }
    }
  }

}


type GroundTexel = {
  height: number
  color: Rgb
}
type Blade = {
  x: number
  y: number
  length: number
  lean: number
  phase: number
  tone: number
}
