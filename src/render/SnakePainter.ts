import { clamp, easeOutCubic, lerp } from '../utils/index.js'
import type { GBuffer } from './GBuffer.js'
import type { Light } from './Lighting.js'
import { mix, palette, shade, type Rgb } from './palette.js'
import type { SnakeView } from './Scene.js'
import { SnakePath } from './SnakePath.js'
import { slopeToNormal } from './Sprite.js'


const BODY_RADIUS = 7.2
const TAIL_RADIUS = 1.3
/** how far the tail reaches into the last cell */
const TAIL_REACH = 0.4
/** cells per second a swallowed item moves down the body */
const SWALLOW_SPEED = 7
const DEATH_DURATION = 1.1
/** distance between slices of the body, and how far a slice reaches (in art pixels) */
const SLICE_SPACING = 1.5
const SLICE_REACH = 2.4
/** how tall the head is, the body is about 7 */
const HEAD_HEIGHT = 5
/** where the body starts (in cells), any closer and it would stick out of the mouth */
const NECK_START = 0.2


/**
 * Renders a single snake, keeps track of anything needed to animate it
 */
export class SnakePainter {

  private readonly _cell: number
  private readonly _path = new SnakePath()
  private _bulges: number[] = []
  private _gold = 0

  /** position of head in art pixels */
  public headX = 0
  public headY = 0

  public constructor(cell: number) {
    this._cell = cell
  }

  public swallow(time: number): void {
    this._bulges.push(time)
  }

  public render(buffer: GBuffer, lights: Light[], args: SnakePainterArgs): void {
    const { snake, time, delta, step, deathTime, target } = args
    const cell = this._cell
    const columns = buffer.width / cell
    const rows = buffer.height / cell
    const alive = snake.alive
    const segments = snake.segments
    const previous = snake.previousSegments
    const bitItself = !alive && segments === previous
    this._path.update(snake, columns, rows, bitItself)

    // when dying the head hits whatever is in the way and bounces back
    const reached = alive ? step : lungeAmount(deathTime)
    const death = alive ? 0 : clamp((deathTime - 0.1) / DEATH_DURATION)
    const hurt = alive ? 0 : clamp(1 - deathTime / 0.18)

    // fade in and out of being gold, flickering when it is about to end
    const remaining = snake.effects.rockEater?.remaining
    const ending = alive && remaining !== undefined && remaining <= 2 && Math.sin(time * 26) > 0.2
    this._gold = lerp(this._gold, snake.effects.rockEater && !ending ? 1 : 0, 1 - Math.exp(-delta * 14))

    // distances are measured from the head unless noted otherwise
    const headAt = 1 - reached
    const length = lerp(previous.length, segments.length, reached) - 1 + TAIL_REACH
    const taper = Math.min(2.4, length * 0.75)
    this._bulges = this._bulges.filter(start => (time - start) * SWALLOW_SPEED < length + 1)

    const colors = this.colors(death, hurt)
    const glow = this._gold * 0.3 * (1 - death) + hurt * 0.6
    const spacing = SLICE_SPACING / cell

    for (let d = length; d >= NECK_START; d -= spacing) {
      const at = headAt + d
      const rounding = clamp(d)
      const [x, y] = this._path.at(at, rounding)
      const [aheadX, aheadY] = this._path.at(at - 0.08, rounding)
      const size = Math.hypot(aheadX - x, aheadY - y) || 1
      const tx = (aheadX - x) / size
      const ty = (aheadY - y) / size

      // tail gets thinner
      const tail = clamp((length - d) / taper)
      let radius = lerp(TAIL_RADIUS, BODY_RADIUS, Math.sqrt(tail) * 0.5 + tail * 0.5)
      // neck
      radius *= 1 - 0.16 * Math.exp(-((d - 0.42) ** 2) / 0.03)
      // breathing & swallowing (only behind the head, otherwise it sticks out above it)
      const calm = 1 - death
      radius *= 1 + Math.sin(time * 2.6 - d * 1.1) * 0.05 * calm
      for (const start of this._bulges) {
        radius += Math.exp(-((d - (time - start) * SWALLOW_SPEED) ** 2) / 0.12) * 2.2 * clamp((d - 0.4) / 0.4)
      }

      // slither a little
      const sway = Math.sin(d * 2.3 + time * 2.4) * 1.15 * clamp(d - 0.2) * calm
      this.renderSlice(
        buffer,
        (x + 0.5) * cell - ty * sway,
        (y + 0.5) * cell + tx * sway,
        tx, ty, radius, d * cell, colors, glow
      )
    }

    // head
    const [headX, headY] = this._path.at(headAt, 0)
    const [neckX, neckY] = this._path.at(headAt + 0.4, 0.4)
    const angle = Math.atan2(headY - neckY, headX - neckX)
      + (alive ? Math.sin(time * 1.3) * 0.06 : Math.sin(deathTime * 9) * 0.25 * (1 - death))
    let x = (headX + 0.5) * cell
    let y = (headY + 0.5) * cell
    for (const [wrapX, wrapY] of this.copies(buffer, x, y)) {
      this.renderHead(buffer, wrapX, wrapY, angle, args, colors, glow, death)
    }
    if (this._path.wraps) {
      x = (x + buffer.width) % buffer.width
      y = (y + buffer.height) % buffer.height
    }
    this.headX = x
    this.headY = y

    // light around the head, mostly there so the snake is always easy to find
    const fade = 1 - death
    lights.push({
      x: x + Math.cos(angle) * 3,
      y: y + Math.sin(angle) * 3,
      z: 19,
      radius: lerp(66, 92, this._gold),
      color: hurt > 0
        ? [1.6, 0.5, 0.4]
        : [
          lerp(0.62, 1.35, this._gold) * fade,
          lerp(0.70, 0.88, this._gold) * fade,
          lerp(0.50, 0.30, this._gold) * fade
        ]
    })
    if (this._gold > 0.05 && length > 2) {
      const [midX, midY] = this._path.at(headAt + length * 0.6, 1)
      lights.push({
        x: (midX + 0.5) * cell, y: (midY + 0.5) * cell, z: 18, radius: 60,
        color: [0.9 * this._gold * fade, 0.5 * this._gold * fade, 0.15 * this._gold * fade]
      })
    }
    if (death < 1 && target) {
      this._look = Math.atan2(target.y - y, target.x - x)
    }
  }

  private _look = 0

  private colors(death: number, hurt: number): Rgb[] {
    return palette.snake.map((color, i) => {
      const alive = mix(color, palette.gold[i]!, this._gold)
      return mix(mix(alive, palette.dead[i]!, death), [255, 220, 200], hurt)
    })
  }

  /**
   * While teleporting the snake is on both sides at the same time
   */
  private copies(buffer: GBuffer, x: number, y: number): Array<[number, number]> {
    if (!this._path.wraps) {
      return [[x, y]]
    }
    const { width, height } = buffer
    const wrappedX = ((x % width) + width) % width
    const wrappedY = ((y % height) + height) % height
    const reach = this._cell * 0.6
    const result: Array<[number, number]> = [[wrappedX, wrappedY]]
    if (wrappedX < reach) result.push([wrappedX + width, wrappedY])
    if (wrappedX > width - reach) result.push([wrappedX - width, wrappedY])
    if (wrappedY < reach) result.push([wrappedX, wrappedY + height])
    if (wrappedY > height - reach) result.push([wrappedX, wrappedY - height])
    return result
  }

  private renderSlice(
    buffer: GBuffer, cx: number, cy: number, tx: number, ty: number,
    radius: number, along: number, colors: ReadonlyArray<Rgb>, glow: number
  ): void {
    if (!this._path.wraps) {
      renderSlice(buffer, cx, cy, tx, ty, radius, along, colors, glow)
      return
    }
    for (const [x, y] of this.copies(buffer, cx, cy)) {
      renderSlice(buffer, x, y, tx, ty, radius, along, colors, glow)
    }
  }

  private renderHead(
    buffer: GBuffer, cx: number, cy: number, angle: number,
    args: SnakePainterArgs, colors: ReadonlyArray<Rgb>, glow: number, death: number
  ): void {
    const { time, jaw } = args
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    const reach = 13

    // blink every now and then
    const blinking = death > 0.5 || (time * 0.31) % 1 < 0.035 || (time * 0.23) % 1 < 0.03

    // eyes follow food
    const look = this._look - angle
    const lookForward = Math.cos(look) * 0.7
    const lookSide = Math.sin(look) * 0.7

    for (let y = Math.floor(cy - reach); y <= cy + reach; y++) {
      for (let x = Math.floor(cx - reach); x <= cx + reach; x++) {
        const dx = x + 0.5 - cx
        const dy = y + 0.5 - cy
        const forward = dx * cos + dy * sin
        const side = dy * cos - dx * sin
        const height = headHeight(forward, side, jaw)
        if (height <= 0) {
          continue
        }

        // skin
        const slopeForward = (headHeight(forward - 1, side, jaw) - headHeight(forward + 1, side, jaw)) / 2
        const slopeSide = (headHeight(forward, side - 1, jaw) - headHeight(forward, side + 1, jaw)) / 2
        const [nf, ns] = slopeToNormal(slopeForward * 0.8, slopeSide * 0.8)
        const edge = Math.abs(side) / headWidth(forward, jaw)
        const marking = Math.abs(Math.abs(side) - 1.6 - Math.max(0, -forward) * 0.25) < 0.75 && forward < 2.5
        let color = colors[marking ? 0 : edge > 0.86 ? 3 : edge < 0.62 && forward > -4 ? 2 : 1]!
        let emissive = glow
        let gloss = 0.45

        // inside of mouth
        if (inMouth(forward, side, jaw)) {
          color = forward > 7 && Math.abs(side) > 1 ? [240, 232, 205] : [120, 20, 36]
          gloss = 0.7
        }
        // nostrils
        else if (forward > 6.2 && forward < 7.3 && Math.abs(Math.abs(side) - 1.5) < 0.6) {
          color = colors[0]!
        }

        // eyes
        const eyeForward = forward - 2.4
        const eyeSide = Math.abs(side) - 4.5
        if (eyeForward * eyeForward + eyeSide * eyeSide < 4) {
          if (blinking) {
            color = colors[0]!
          } else {
            const pupilForward = eyeForward - lookForward
            const pupilSide = side - Math.sign(side) * 4.5 - lookSide
            const pupil = Math.abs(pupilForward) < 0.85 && Math.abs(pupilSide) < 0.85
            color = pupil ? [24, 12, 20] : [255, 226, 92]
            emissive = pupil ? 0 : 0.85 * (1 - death)
          }
        }

        buffer.plot(
          x, y, 3 + height,
          color[0], color[1], color[2],
          nf * cos - ns * sin, nf * sin + ns * cos,
          emissive, gloss
        )
      }
    }

    // tongue
    const flick = (time * 0.42) % 1
    if (death === 0 && jaw < 0.1 && flick < 0.16) {
      const out = Math.sin(flick / 0.16 * Math.PI) * 5.5
      const wiggle = Math.sin(time * 38) * 0.9
      for (let i = 0; i < out; i++) {
        const fork = i > 3.2 ? [-1, 1] : [0]
        for (const f of fork) {
          const forward = 9.4 + i
          const side = wiggle * i * 0.25 + f * (i - 2.8) * 0.8
          buffer.plot(
            Math.floor(cx + forward * cos - side * sin),
            Math.floor(cy + forward * sin + side * cos),
            6, 226, 50, 74, 0, 0, 0.35, 0.5
          )
        }
      }
    }
  }

}


/**
 * Render a thin slice of the body. A long snake has thousands of these, so this
 * needs to be fast (no allocations, and skip anything a closer slice will cover)
 */
function renderSlice(
  buffer: GBuffer, cx: number, cy: number, tx: number, ty: number,
  radius: number, along: number, colors: ReadonlyArray<Rgb>, glow: number
): void {
  const { width, height, depth } = buffer
  const y0 = Math.max(0, Math.floor(cy - radius))
  const y1 = Math.min(height - 1, cy + radius)
  const x0 = Math.max(0, Math.floor(cx - radius))
  const x1 = Math.min(width - 1, cx + radius)
  for (let y = y0; y <= y1; y++) {
    const dy = y + 0.5 - cy
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx
      const offset = dx * tx + dy * ty
      if (offset > SLICE_REACH || offset < -SLICE_REACH) {
        continue
      }
      const inside = radius * radius - dx * dx - dy * dy
      if (inside <= 0) {
        continue
      }
      const z = 2.5 + Math.sqrt(inside) * 0.95
      if (z <= depth[y * width + x]!) {
        continue
      }
      const color = colors[skinTone(along - offset, (dy * tx - dx * ty) / radius)]!
      buffer.plot(
        x, y, z,
        color[0], color[1], color[2],
        dx / radius * 0.96, dy / radius * 0.96,
        glow, 0.35
      )
    }
  }
}


/**
 * Which color of the ramp to use for a spot on the body
 * @param along distance from head in art pixels
 * @param across -1 is the left side and 1 is the right side
 */
function skinTone(along: number, across: number): number {
  const side = Math.abs(across)
  if (side > 0.84) {
    return 3
  }

  // diamonds along the back
  const diamond = Math.abs((along / 10 + 100) % 1 - 0.5) * 2
  const edge = side / 0.66 + diamond
  if (edge < 0.72) {
    return 0
  }
  if (edge < 1.02) {
    return 3
  }

  // scales
  const row = Math.floor(along / 2)
  return (row + Math.floor(side * 6)) % 2 === 0 ? 1 : 2
}


function headWidth(forward: number, jaw: number): number {
  let width = 7.9
  if (forward < -1) {
    width *= Math.sqrt(Math.max(0, 1 - ((forward + 1) / 7.5) ** 2))
  } else {
    width -= (forward + 1) * 0.4
  }
  if (forward > 6) {
    width *= Math.sqrt(Math.max(0, 1 - ((forward - 6) / 3.8) ** 2))
  }
  return width + (forward > 1 && width > 0 ? jaw * 1.8 : 0)
}


function headHeight(forward: number, side: number, jaw: number): number {
  const width = headWidth(forward, jaw)
  const edge = side / width
  if (width <= 0.3 || Math.abs(edge) >= 1) {
    return 0
  }
  const brow = Math.exp(-((Math.abs(side) - 4.2) ** 2 + (forward - 1.2) ** 2) / 5) * 0.9
  const height = 1.5 + HEAD_HEIGHT * Math.sqrt(1 - edge * edge) * (1 - Math.max(0, forward) * 0.045) + brow
  return inMouth(forward, side, jaw) ? height * 0.45 : height
}


function inMouth(forward: number, side: number, jaw: number): boolean {
  return jaw > 0.05 && forward > 3 && Math.abs(side) < (forward - 2) * 0.62 * jaw
}


function lungeAmount(deathTime: number): number {
  return deathTime < 0.09
    ? easeOutCubic(deathTime / 0.09) * 0.42
    : lerp(0.42, 0.16, easeOutCubic((deathTime - 0.09) / 0.3))
}


export type SnakePainterArgs = {
  snake: SnakeView
  /** seconds */
  time: number
  delta: number
  /** how much of the current move is done (0 to 1) */
  step: number
  /** seconds since death */
  deathTime: number
  /** how far the mouth is open (0 to 1) */
  jaw: number
  /** something to look at in art pixels */
  target: { x: number, y: number } | undefined
}
