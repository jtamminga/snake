import { Coin, Consumable, Food, Stone, type Item } from '../items/index.js'
import { clamp, easeOutBack, easeOutCubic, lerp } from '../utils/index.js'
import type { GBuffer } from './GBuffer.js'
import type { Light } from './Lighting.js'
import { hash, noise } from './noise.js'
import { palette, shade } from './palette.js'
import type { Particles } from './Particles.js'
import { createSprite, type Sprite, type Texel } from './Sprite.js'


/** how far the head needs to be into its move before it reaches an item */
const EATEN_AT = 0.6
/** how much of a rock already sticks out before it erupts */
const PEEK = 0.42
const ROCK_SIZE = 21
/** seconds it takes for a broken rock to disappear */
const BREAK_DURATION = 0.9


export class ItemPainter {

  private readonly _cell: number
  private readonly _particles: Particles
  private readonly _rocks = [1, 2, 3, 4].map(createRock)
  private readonly _coin = createCoin()
  private readonly _fruit = createFruit()
  private readonly _leaves = createLeaves()
  private _broken: BrokenRock[] = []
  private _states = new WeakMap<Item, ItemState>()
  private _count = 0

  public constructor(cell: number, particles: Particles) {
    this._cell = cell
    this._particles = particles
  }

  public clear(): void {
    this._broken = []
  }

  /**
   * Pieces of broken rocks sliding apart and sinking into the ground.
   * Separate from items since the item itself is gone before this is done.
   */
  public renderBroken(buffer: GBuffer, time: number): void {
    this._broken = this._broken.filter(rock => time - rock.since < BREAK_DURATION)
    for (const { rock, x, y, since } of this._broken) {
      const age = (time - since) / BREAK_DURATION
      const apart = easeOutCubic(age * 1.8) * 6
      const sinking = clamp((age - 0.25) / 0.75) ** 2
      for (const shard of rock.shards) {
        buffer.stamp(shard.sprite, x + shard.x * apart, y + shard.y * apart, {
          lift: -1.5 - sinking * shard.sprite.maxHeight
        })
      }
    }
  }

  public render(buffer: GBuffer, lights: Light[], item: Item, args: ItemPainterArgs): ItemEvent | undefined {
    const { time, step } = args
    let state = this._states.get(item)
    if (!state) {
      state = { since: time, seed: this._count++, erupted: false, gone: undefined, dust: 0 }
      this._states.set(item, state)
    }

    if (item instanceof Stone) {
      return this.renderRock(buffer, lights, item, state, args)
    }

    // items are consumed before the snake visually gets there
    const { x, y } = this.center(item)
    if (item instanceof Consumable && item.consumed && step >= EATEN_AT) {
      if (state.gone !== undefined) {
        return undefined
      }
      state.gone = time
      this._particles.sparks(x, y, item instanceof Coin ? 16 : 12, item instanceof Coin ? palette.coin : palette.fruit)
      return 'eaten'
    }

    if (item instanceof Coin) {
      this.renderCoin(buffer, lights, x, y, state, time)
    }
    else if (item instanceof Food) {
      this.renderFood(buffer, lights, x, y, state, time)
    }
    return undefined
  }

  private center(item: Item): { x: number, y: number } {
    return {
      x: (item.position.x + 0.5) * this._cell,
      y: (item.position.y + 0.5) * this._cell
    }
  }

  private renderCoin(buffer: GBuffer, lights: Light[], x: number, y: number, state: ItemState, time: number): void {
    const age = time - state.since
    if (!state.erupted) {
      state.erupted = true
      this._particles.smoke(x, y, 11, 42, 5.5)
      this._particles.sparks(x, y, 7, palette.coin)
    }

    const scale = easeOutBack(clamp((age - 0.1) / 0.35))
    const jump = Math.sin(clamp((age - 0.1) / 0.5) * Math.PI) * 5
    const bob = Math.sin(time * 2.4 + state.seed) * 1.2 + jump

    // spins fast when it appears then slows down
    const spin = age * 2.2 + (1 - Math.exp(-age * 3)) * 9
    const facing = Math.max(0.16, Math.abs(Math.cos(spin)))
    const glint = Math.max(0, Math.cos(spin * 2)) ** 24
    buffer.stamp(this._coin, x, y - 1 - bob, {
      scale, stretchX: facing, lift: 4 + bob, glow: glint * 0.5,
      tint: [255, 250, 220], tintAmount: glint * 0.55
    })
    lights.push({
      x, y: y + 2, z: 15, radius: 48 * clamp(scale),
      color: [0.95 + glint * 0.4, 0.66 + glint * 0.3, 0.22]
    })
  }

  private renderFood(buffer: GBuffer, lights: Light[], x: number, y: number, state: ItemState, time: number): void {
    const age = time - state.since

    // leaves first, then the fruit
    const leaves = easeOutBack(clamp(age / 0.4))
    const fruit = easeOutBack(clamp((age - 0.22) / 0.6))
    const pulse = Math.sin(time * 3 + state.seed)
    const sway = Math.sin(time * 1.7 + state.seed) * 0.7
    buffer.stamp(this._leaves, x, y + 1, { scale: leaves })
    buffer.stamp(this._fruit, x + sway, y - 0.5, {
      scale: fruit * (1 + pulse * 0.045), lift: 2, glow: (0.12 + pulse * 0.08) * clamp(fruit)
    })
    lights.push({
      x, y: y + 1, z: 17, radius: (54 + pulse * 4) * clamp(fruit),
      color: [1.05 + pulse * 0.1, 0.36, 0.18]
    })
  }

  private renderRock(buffer: GBuffer, lights: Light[], stone: Stone, state: ItemState, args: ItemPainterArgs): ItemEvent | undefined {
    const { time, delta, step, progress } = args
    const cell = this._cell
    const rock = this._rocks[state.seed % this._rocks.length]!
    const sprite = rock.sprite
    let { x, y } = this.center(stone)
    let event: ItemEvent | undefined

    // eaten by snake
    if (stone.consumed) {
      if (state.gone !== undefined) {
        return undefined
      }

      // still whole until the snake visually gets there
      if (step < EATEN_AT) {
        buffer.stamp(sprite, x, y)
        return undefined
      }
      state.gone = time
      this._broken.push({ rock, x, y, since: time })
      this._particles.debris(x, y, 12, palette.rock, 0.7)
      this._particles.smoke(x, y, 5, 40, 3)
      return 'shattered'
    }

    // still in the ground
    if (stone.spawning) {
      const duration = stone.spawningDuration
      const risen = duration - stone.updatesTillSpawn + progress
      const peeking = clamp(risen / (duration - 1))
      const eruption = clamp((risen - (duration - 1)) / 0.55)
      const amount = lerp(peeking * PEEK, 1, easeOutBack(eruption))
      if (eruption > 0 && !state.erupted) {
        state.erupted = true
        this._particles.debris(x, y, 20, palette.dirt)
        this._particles.smoke(x, y, 6, 30, 4)
        event = 'erupted'
      }

      // bits of dirt while it is pushing through
      state.dust += delta
      if (eruption === 0 && state.dust > 0.22) {
        state.dust = 0
        this._particles.debris(x, y, 2, palette.dirt, 0.45)
      }

      this.breakGround(buffer, x, y, state.seed, 0.35 + peeking * 0.65, amount)

      // light coming through the cracks as a warning
      const heat = (0.35 + peeking * 0.65) * (1 - eruption) * (0.85 + Math.sin(time * 9) * 0.15)
      lights.push({ x, y, z: 14, radius: 24 + peeking * 16, color: [1.1 * heat, 0.5 * heat, 0.16 * heat] })
      const shake = eruption > 0 ? 0 : Math.round(Math.sin(time * 45 + state.seed) * 0.6 * peeking)
      buffer.stamp(sprite, x + shake, y, { lift: (amount - 1) * sprite.maxHeight })
      return event
    }

    // something was in the way, sink back
    if (!stone.exists) {
      state.gone ??= time
      const sinking = clamp((time - state.gone) / 0.4)
      if (stone.position.equals(stone.prePosition)) {
        this.breakGround(buffer, x, y, state.seed, 1 - sinking, 1 - sinking)
        buffer.stamp(sprite, x, y, { lift: -easeOutCubic(sinking) * sprite.maxHeight, alpha: 1.2 - sinking })
        return undefined
      }
    }

    // sliding after being pushed
    const from = stone.prePosition
    if (!from.equals(stone.position)) {
      x = (lerp(from.x, stone.position.x, step) + 0.5) * cell
      y = (lerp(from.y, stone.position.y, step) + 0.5) * cell
      state.dust += delta
      if (step < 0.95 && state.dust > 0.03) {
        state.dust = 0
        this._particles.smoke(
          x - (stone.position.x - from.x) * 8,
          y - (stone.position.y - from.y) * 8,
          2, 14, 3
        )
      }
    }
    buffer.stamp(sprite, x, y)
    return event
  }

  /**
   * Cracks and loose dirt around a rock that is coming out of the ground
   */
  private breakGround(buffer: GBuffer, cx: number, cy: number, seed: number, cracks: number, mound: number): void {
    const reach = 11
    const crackLength = 3 + cracks * 8
    const ring = 3 + mound * 5.5
    for (let y = -reach; y <= reach; y++) {
      for (let x = -reach; x <= reach; x++) {
        const distance = Math.hypot(x, y)
        const px = Math.floor(cx + x)
        const py = Math.floor(cy + y)

        // loose dirt
        const bump = Math.exp(-(((distance - ring) / 1.9) ** 2)) * clamp(cracks * 1.4)
          * (0.4 + noise(px * 0.5, py * 0.5, seed) * 1.1)
        if (bump > 0.42) {
          const [r, g, b] = shade(palette.dirt, hash(px, py, seed) * 0.6 + bump * 0.35)
          const lean = distance > 0 ? (distance - ring) / distance * 0.25 : 0
          buffer.plot(px, py, 2.4 + bump * 2, r, g, b, x * lean, y * lean, 0, 0)
          continue
        }

        // cracks
        if (distance < crackLength) {
          const angle = Math.atan2(y, x) + noise(distance * 0.45, seed, 5) * 0.9
          const ray = Math.abs(((angle / (Math.PI * 2) * 7 + 14) % 1) - 0.5) * distance
          if (ray < 0.6) {
            const [r, g, b] = shade(palette.ember, 1 - distance / crackLength)
            buffer.plot(px, py, 4, r, g, b, 0, 0, 0.75 * (1 - mound), 0, false)
          }
        }
      }
    }
  }

}


// =======
// sprites
// =======


/**
 * Made by cutting pieces off of a block, which is what gives it the flat faces
 */
function createRock(seed: number): Rock {
  const cuts = Array.from({ length: 9 }, (_, i) => {
    const angle = (i + hash(i, 0, seed + 60) * 0.8) / 9 * Math.PI * 2
    return {
      x: Math.cos(angle),
      y: Math.sin(angle),
      distance: 9 + hash(i, 1, seed + 60) * 0.9,
      slope: i % 3 === 0 ? 0.95 : 1.7
    }
  })
  const tiltX = (hash(1, 2, seed + 60) - 0.5) * 0.35
  const tiltY = (hash(1, 3, seed + 60) - 0.5) * 0.35
  const texelAt = (x: number, y: number): Texel | undefined => {
    let height = 9 + x * tiltX + y * tiltY
    for (const cut of cuts) {
      height = Math.min(height, (cut.distance - x * cut.x - y * cut.y) * cut.slope)
    }
    if (height <= 0) {
      return undefined
    }

    // cracks & moss
    const crack = Math.abs(noise(x * 0.17 + 40, y * 0.17 + 40, seed + 61) - 0.5) < 0.014
    const moss = noise(x * 0.22 + 20, y * 0.22 + 20, seed + 62) > 0.8 && height > 5
    if (moss) {
      return { height: height + 0.5, color: shade(palette.moss, hash(x * 2, y * 2, seed) * 0.6 + 0.35) }
    }
    const value = noise(x * 0.35 + 9, y * 0.35 + 9, seed + 63) * 0.55 + height * 0.04
    return {
      height: crack ? height - 1.2 : height,
      color: crack ? palette.rock[0]! : shade(palette.rock, value),
      gloss: 0.15
    }
  }

  // split it up for when it breaks, each pixel belongs to the closest piece
  const centers = Array.from({ length: 6 }, (_, i) => {
    const angle = (i + hash(i, 4, seed + 60) * 0.7) / 6 * Math.PI * 2
    return { x: Math.cos(angle), y: Math.sin(angle) }
  })
  const closest = (x: number, y: number) => centers.reduce((best, center) =>
    x * center.x + y * center.y > x * best.x + y * best.y ? center : best)
  return {
    sprite: createSprite(ROCK_SIZE, texelAt),
    shards: centers.map(center => ({
      ...center,
      sprite: createSprite(ROCK_SIZE, (x, y) => closest(x, y) === center ? texelAt(x, y) : undefined)
    }))
  }
}


function createCoin(): Sprite {
  return createSprite(15, (x, y) => {
    const distance = Math.hypot(x, y)
    if (distance > 6.6) {
      return undefined
    }
    const rim = distance > 4.7
    const symbol = Math.abs(x) + Math.abs(y) * 0.7 < 2.4
    return {
      height: rim ? 3.2 : symbol ? 3 : 2,
      color: palette.coin[rim ? 2 : symbol ? 3 : 1]!,
      emissive: rim || symbol ? 0.34 : 0.18,
      gloss: 1
    }
  })
}


function createFruit(): Sprite {
  return createSprite(15, (x, y) => {
    const distance = Math.hypot(x, y * 1.04)
    if (distance > 6) {
      return undefined
    }
    const height = 1 + Math.sqrt(36 - distance * distance) * 1.1
    // stem
    if (Math.abs(x - 0.5) < 0.6 && y < -0.5 && y > -4) {
      return { height: height + 2, color: palette.leaf[0]! }
    }
    const shine = Math.hypot(x + 2, y + 2.2)
    const value = shine < 1.3 ? 0.99 : 0.72 - distance * 0.085
    return { height, color: shade(palette.fruit, value), emissive: shine < 1.3 ? 0.6 : 0.22, gloss: 0.9 }
  })
}


function createLeaves(): Sprite {
  return createSprite(21, (x, y) => {
    const distance = Math.hypot(x, y)
    const angle = Math.atan2(y, x) + 0.3
    const petal = Math.abs(Math.cos(angle * 2.5))
    const reach = 3 + petal * 6.4
    if (distance > reach) {
      return undefined
    }
    const vein = petal > 0.985
    return {
      height: 2.6 + petal * 1.6 - distance * 0.08,
      color: shade(palette.leaf, vein ? 0.9 : 0.15 + petal * 0.45),
      gloss: 0.2
    }
  })
}


type Rock = {
  sprite: Sprite
  /** pieces of the rock, and the direction they go when it breaks */
  shards: ReadonlyArray<{ sprite: Sprite, x: number, y: number }>
}
type BrokenRock = {
  rock: Rock
  x: number
  y: number
  since: number
}
type ItemState = {
  /** when we first saw the item, in seconds */
  since: number
  seed: number
  erupted: boolean
  /** when item was gone */
  gone: number | undefined
  dust: number
}
export type ItemEvent = 'eaten' | 'shattered' | 'erupted'
export type ItemPainterArgs = {
  time: number
  delta: number
  /** how much of the current move is done (0 to 1) */
  step: number
  /** how far we are into the current update (0 to 1) */
  progress: number
}
