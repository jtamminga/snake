import type { BreedType } from './breed/index.js'
import { Layer, type LayerArgs } from './layers/index.js'
import { Notifier } from './Notifier.js'
import type { Snake } from './Snake.js'
import type { GameRenderer } from './render/index.js'
import { clamp, colors, outlinedText, State } from './utils/index.js'
import { World } from './World.js'


export class Game extends Layer<GameOverReason> {

  private _state: State<GameState>
  private _numUpdates: number
  private _notifier: Notifier
  private _world: World
  private _renderer: GameRenderer

  private readonly _pxSize: number
  private readonly _baseInterval: number
  private readonly _snakeSpeedMult: number

  public constructor(args: GameArgs) {
    super(args)

    this._renderer = args.renderer
    this._pxSize = args.pxSize
    this._baseInterval = args.baseUpdateInterval
    this._snakeSpeedMult = args.snakeSpeedMult

    this._state = new State('playing')
    this._numUpdates = 0
    this._notifier = new Notifier()
    this._world = new World({
      snakeBreed: args.snakeBreed,
      notifier: this._notifier,
      width: args.worldWidth,
      height: args.worldHeight
    })
  }

  public get state(): State<GameState> {
    return this._state
  }

  public get world(): World {
    return this._world
  }

  public get stats(): Stats {
    return {
      moves: this._numUpdates,
      snakeLength: this._world.snake.length,
      gold: this._world.snake.gold
    }
  }

  public update(): number {
    const {snake} = this._world

    this._notifier.update()
    this._world.update(this._input.direction)

    if (!snake.alive) {
      this._state.update('over')
      this.resolve('lost')
    }
    else if (snake.length === this._world.area) {
      this._state.update('won')
      this.resolve('won')
    }

    this._numUpdates += 1

    return this._baseInterval - (snake.speed * this._snakeSpeedMult)
  }

  public render(): void {
    const snake = this._world.snake
    this._renderer.render(this._canvas, {
      snake,
      items: this._world.items,
      progress: this._progress
    })

    if (snake.alive) {
      this.renderEffectTimer(snake)
    }
    this.renderNotifications(this._notifier)
  }

  /**
   * Show how many updates are left of the snake's power up
   */
  private renderEffectTimer(snake: Snake): void {
    const remaining = snake.effects.rockEater?.remaining
    if (remaining === undefined) {
      return
    }

    // keep it inside the world
    const head = this._renderer.head
    const y = head.y < 1.2 ? head.y + 0.95 : head.y - 0.8
    this._canvas.font = '32px Tiny5'
    outlinedText(
      this._canvas,
      // made more sense when it shows updates left
      (remaining - 1).toString(),
      head.x * this._pxSize,
      y * this._pxSize,
      colors.gold
    )
  }

  private renderNotifications(notifier: Notifier): void {
    const canvas = this._canvas
    const pxSize = this._pxSize

    canvas.font = '24px Tiny5'
    for (const notif of notifier.notifications) {

      // float up and fade out
      const age = notif.updates + this._progress
      canvas.globalAlpha = clamp((notif.duration - age) * 1.5)
      outlinedText(
        canvas,
        notif.message,
        clamp((notif.position.x + 0.5) * pxSize, 70, this._width - 70),
        Math.max(20, (notif.position.y - 0.85) * pxSize - age * 14),
        colors.text
      )
    }
    canvas.globalAlpha = 1
  }
}


type GameArgs = LayerArgs & {
  snakeBreed: BreedType
  pxSize: number
  renderer: GameRenderer
  worldWidth: number
  worldHeight: number
  baseUpdateInterval: number
  snakeSpeedMult: number
}
type GameState =
  | 'playing'
  | 'paused'
  | 'over'
  | 'won'
export type Stats = {
  moves: number
  snakeLength: number
  gold: number
}
type GameOverReason = 'won' | 'lost'