import { Consumable, Food, Stone } from '../items/index.js'
import { clamp, easeOutCubic } from '../utils/index.js'
import { GBuffer } from './GBuffer.js'
import { Ground } from './Ground.js'
import { ItemPainter } from './ItemPainter.js'
import { Lighting, type Light } from './Lighting.js'
import { Particles, renderFireflies } from './Particles.js'
import type { Scene } from './Scene.js'
import { SnakePainter } from './SnakePainter.js'


/** width & height of a cell in art pixels */
const CELL = 20

/** how much of an update the snake spends moving, the rest of the time it waits (1 is constant movement) */
const MOVE_PORTION = 0.42


/**
 * Renders the world. Only create one of these since each one has its own WebGL context.
 */
export class GameRenderer {

  private readonly _columns: number
  private readonly _rows: number
  private readonly _buffer: GBuffer
  private readonly _lighting: Lighting
  private readonly _particles: Particles
  private readonly _items: ItemPainter
  private readonly _reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
  private _ground: Ground
  private _snake: SnakePainter

  // state of the current scene
  private _currentSnake: Scene['snake'] | undefined
  private _time = 0
  private _lastFrame = performance.now()
  private _diedAt: number | undefined
  private _shake = 0

  public constructor(columns: number, rows: number) {
    this._columns = columns
    this._rows = rows
    const width = columns * CELL
    const height = rows * CELL
    this._buffer = new GBuffer(width, height)
    this._lighting = new Lighting(width, height)
    this._particles = new Particles()
    this._items = new ItemPainter(CELL, this._particles)
    this._ground = this.createGround()
    this._snake = new SnakePainter(CELL)
  }

  /** position of the head in cells, as currently shown on screen */
  public get head(): { x: number, y: number } {
    return { x: this._snake.headX / CELL, y: this._snake.headY / CELL }
  }

  public render(canvas: CanvasRenderingContext2D, scene: Scene): void {
    const { snake, items } = scene

    // keep our own time since animations continue even if the game doesn't
    const now = performance.now()
    const delta = Math.min((now - this._lastFrame) / 1000, 0.05)
    this._lastFrame = now
    this._time += delta
    const time = this._time

    // different snake means a different game
    if (snake !== this._currentSnake) {
      if (this._currentSnake) {
        this._ground = this.createGround()
      }
      this._currentSnake = snake
      this._snake = new SnakePainter(CELL)
      this._particles.clear()
      this._items.clear()
      this._diedAt = undefined
      this._shake = 0
    }
    if (!snake.alive && this._diedAt === undefined) {
      this._diedAt = time
      this._shake = 3.5
    }

    // the game stops updating after the snake died, but the last move still has to finish
    const deathTime = this._diedAt === undefined ? 0 : time - this._diedAt
    const progress = snake.alive ? scene.progress : clamp(deathTime / 0.25)
    const step = easeOutCubic(clamp(progress / MOVE_PORTION))

    // ground
    const buffer = this._buffer
    const lights: Light[] = []
    buffer.copyFrom(this._ground.buffer)
    this._ground.renderGrass(buffer, time, this._snake.headX, this._snake.headY)

    // items
    for (const item of items) {
      const event = this._items.render(buffer, lights, item, { time, delta, step, progress })
      if (event === 'eaten' || event === 'shattered') {
        this._snake.swallow(time)
      }
      if (event === 'erupted' || event === 'shattered') {
        this._shake = Math.max(this._shake, event === 'erupted' ? 1.3 : 0.8)
      }
    }

    this._items.renderBroken(buffer, time)

    // snake
    const food = items.find(item => item instanceof Food && item.exists)
    this._snake.render(buffer, lights, {
      snake, time, delta, step, deathTime,
      jaw: this.jaw(scene, step),
      target: food && { x: (food.position.x + 0.5) * CELL, y: (food.position.y + 0.5) * CELL }
    })

    // particles
    this._particles.update(delta)
    this._particles.render(buffer)
    renderFireflies(buffer, lights, time)

    // lighting
    this._shake *= Math.exp(-delta * 11)
    const shake = this._reducedMotion.matches || this._shake < 0.3 ? 0 : this._shake
    this._lighting.render(buffer, lights, {
      time,
      shakeX: Math.round(Math.sin(time * 71) * shake),
      shakeY: Math.round(Math.cos(time * 83) * shake),
      flash: this._diedAt === undefined || this._reducedMotion.matches ? 0 : Math.max(0, 0.4 - deathTime * 1.6)
    })

    // make it big without smoothing it
    canvas.imageSmoothingEnabled = false
    canvas.drawImage(this._lighting.canvas, 0, 0, canvas.canvas.width, canvas.canvas.height)
  }

  /**
   * Open the mouth when about to eat, and close it after
   */
  private jaw({ snake, items }: Scene, step: number): number {
    if (!snake.alive) {
      return 0.7
    }
    const head = snake.segments[0]!
    const next = head.apply(snake.direction)
    let jaw = 0
    for (const item of items) {
      if (!(item instanceof Consumable) || (item instanceof Stone && !snake.effects.rockEater)) {
        continue
      }
      if (item.consumed && item.position.equals(head)) {
        return 1 - clamp((step - 0.6) / 0.4)
      }
      if (item.exists && item.spawned && item.position.equals(next)) {
        jaw = step
      }
    }
    return jaw
  }

  private createGround(): Ground {
    return new Ground(this._columns * CELL, this._rows * CELL, CELL, Math.floor(Math.random() * 10000))
  }

}
