import { Layer, type LayerArgs } from './layers/index.js'
import { clamp, colors, easeOutCubic, outlinedText } from './utils/index.js'


/** give the snake some time to die first (milliseconds) */
const FADE_DELAY = 450
const FADE_DURATION = 900


export class GameOverMenu extends Layer<boolean> {

  private _middle: number
  private _openedAt: number

  public constructor(args: GameOverMenuArgs) {
    super(args, false)
    this._middle = args.width / 2
    this._openedAt = performance.now()
  }

  public update(): number {
    if (this._input.lastKey.consume('enter')) {
      this.resolve(true)
    }

    return 1000 / 60
  }

  public render(): void {
    const canvas = this._canvas

    const middleY = this._height / 2
    const fade = easeOutCubic((performance.now() - this._openedAt - FADE_DELAY) / FADE_DURATION)

    // red around the edges, dark in the middle
    const gradient = canvas.createRadialGradient(
      this._middle, middleY, 0,
      this._middle, middleY, this._middle * 1.2
    )
    gradient.addColorStop(0, 'rgba(14, 6, 16, 0.55)')
    gradient.addColorStop(1, 'rgba(96, 8, 24, 0.85)')
    canvas.globalAlpha = clamp(fade)
    canvas.fillStyle = gradient
    canvas.fillRect(0, 0, this._width, this._height)

    canvas.font = '140px Tiny5'
    outlinedText(canvas, 'game over', this._middle, middleY - 40 - (1 - fade) * 30, colors.danger, 8)
    canvas.font = '32px Tiny5'
    outlinedText(canvas, 'press enter', this._middle, middleY + 70, colors.text)
    canvas.globalAlpha = 1
  } 

}


type GameOverMenuArgs = LayerArgs & {}