import type { BreedType } from './breed/index.js'
import { Coin, Food, Stone } from './items/index.js'
import { Layer, type LayerArgs } from './layers/index.js'
import { Notifier } from './Notifier.js'
import type { Snake } from './Snake.js'
import { State } from './utils/index.js'
import { World } from './World.js'


export class Game extends Layer<GameOverReason> {

  private _state: State<GameState>
  private _numUpdates: number
  private _notifier: Notifier
  private _world: World

  private readonly _pxPadding: number
  private readonly _pxSize: number
  private readonly _halfPxSize: number
  private readonly _baseInterval: number
  private readonly _snakeSpeedMult: number

  public constructor(args: GameArgs) {
    super(args)

    this._pxPadding = args.pxPadding
    this._pxSize = args.pxSize
    this._halfPxSize = args.pxSize / 2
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

    this.renderGrid()

    // items
    for (const item of this._world.items) {
      if (item instanceof Coin) {
        this.renderCoin(item)
      }
      else if (item instanceof Food) {
        this.renderFood(item)
      }
      else if (item instanceof Stone) {
        this.renderStone(item)
      }
    }

    // snake
    this.renderSnake(this._world.snake)

    // notifications
    this.renderNotifications(this._notifier)
  }

  private renderGrid(): void {
    const canvas = this._canvas
    const pxSize = this._pxSize
    const width = this._width
    const height = this._height
    canvas.strokeStyle = 'rgb(45, 45, 45)'

    // verticle lines
    for (let i = 1; i < width - 1; i++) {
      canvas.beginPath()
      canvas.moveTo(i * pxSize, 0)
      canvas.lineTo(i * pxSize, height)
      canvas.stroke()
    }

    // horizontal lines
    for (let i = 1; i < height - 1; i++) {
      canvas.beginPath()
      canvas.moveTo(0, i * pxSize)
      canvas.lineTo(width, i * pxSize)
      canvas.stroke();
    }
  }

  private renderCoin(coin: Coin): void {
    const canvas = this._canvas
    const pxSize = this._pxSize

    const radius = pxSize / 4
    const offset = (pxSize - (radius*2)) / 2 // for centering
    canvas.beginPath()
    canvas.ellipse(
      (coin.position.x * pxSize) + radius + offset,
      (coin.position.y * pxSize) + radius + offset,
      radius,
      radius,
      0, 0, 2 * Math.PI
    )
    canvas.fillStyle = 'rgba(255, 217, 0, 1)'
    canvas.fill()
    canvas.closePath()
  }

  private renderFood(food: Food): void {
    const canvas = this._canvas
    const pxSize = this._pxSize

    const foodSize = this._halfPxSize
    const offset = (pxSize - foodSize) / 2
    canvas.fillStyle = `rgba(255, 153, 0, 1)`
    canvas.fillRect(
      food.position.x * pxSize + offset,
      food.position.y * pxSize + offset,
      foodSize,
      foodSize
    )
  }

  private renderStone(stone: Stone): void {
    const canvas = this._canvas
    const pxSize = this._pxSize
    const halfPxSize = this._halfPxSize
    const pxPadding = this._pxPadding

    // don't render if stone doesn't exist
    if (!stone.exists && !stone.justDestroyed) {
      return
    }

    canvas.fillStyle = `rgba(70, 70, 70, ${stone.spawning ? '0.3' : '1'})`
    canvas.fillRect(
      stone.position.x * pxSize + pxPadding,
      stone.position.y * pxSize + pxPadding,
      pxSize - (pxPadding * 2),
      pxSize - (pxPadding * 2),
    )

    if (stone.spawning) {
      canvas.font = '50px Tiny5'
      canvas.fillStyle = `rgba(255, 255, 255, 0.1)`
      canvas.fillText(
        stone.updatesTillSpawn.toString(),
        stone.position.x * pxSize + halfPxSize + 2,
        stone.position.y * pxSize + halfPxSize
      )
    }
  }

  private renderSnake(snake: Snake): void {
    const canvas = this._canvas
    const pxSize = this._pxSize
    const halfPxSize = this._halfPxSize
    const pxPadding = this._pxPadding

    // snake color
    canvas.fillStyle = snake.alive
      ? snake.effects.rockEater
        ? 'rgba(255, 217, 0, 1)'
        : 'green'
      : 'red'

    // render segments
    for (const seg of snake.segments) {
      canvas.fillRect(
        seg.x * pxSize + pxPadding,
        seg.y * pxSize + pxPadding,
        pxSize - (pxPadding * 2),
        pxSize - (pxPadding * 2),
      )
    }

    // render snake effect timer
    if (snake.effects.rockEater && snake.effects.rockEater.remaining !== undefined) {
      const head = snake.head
      canvas.font = '50px Tiny5'
      canvas.fillStyle = `rgba(0, 0, 0, 0.1)`
      canvas.fillText(
        // made more sense when it shows updates left
        (snake.effects.rockEater.remaining - 1).toString(),
        head.x * pxSize + halfPxSize + 2,
        head.y * pxSize + halfPxSize
      )
    }
  }

  private renderNotifications(notifier: Notifier): void {
    const canvas = this._canvas
    const pxSize = this._pxSize
    const halfPxSize = this._halfPxSize

    // render notifications
    canvas.font = '22px Tiny5'
    canvas.shadowBlur = 8
    canvas.lineWidth = 1
    for (const notif of notifier.notifications) {
      const yOffet = notif.updates * 10
      // black shadow
      canvas.strokeText(
        notif.message,
        notif.position.x * pxSize + halfPxSize,
        notif.position.y * pxSize + halfPxSize + yOffet
      )
      // white text
      canvas.fillStyle = `rgba(255, 255, 255, 1)`
      canvas.fillText(
        notif.message,
        notif.position.x * pxSize + halfPxSize,
        notif.position.y * pxSize + halfPxSize + yOffet
      )
    }
    canvas.shadowBlur = 0
    canvas.lineWidth = 0
  }
}


type GameArgs = LayerArgs & {
  snakeBreed: BreedType
  pxSize: number
  pxPadding: number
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