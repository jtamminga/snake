import type { BreedType } from './breed/index.js'
import { Layer, type LayerArgs } from './layers/index.js'
import type { GameRenderer, SnakeView } from './render/index.js'
import { colors, Event, outlinedText, Position } from './utils/index.js'


export class MainMenu extends Layer<BreedType> {

  private _middle: number
  private _renderer: GameRenderer
  private _snake: SnakeView
  private _selection: Event<Selection>
  
  public constructor(args: MainMenuArgs) {
    super(args)
    this._middle = args.width / 2
    this._renderer = args.renderer

    // something to look at
    const segments = [
      [10, 8], [9, 8], [8, 8], [7, 8], [7, 7], [6, 7], [5, 7], [4, 7], [4, 8], [4, 9], [5, 9], [5, 10], [6, 10]
    ].map(([x, y]) => new Position(x!, y!))
    this._snake = {
      alive: true,
      segments,
      previousSegments: segments,
      direction: 'right',
      effects: {}
    }
    this._selection = new Event()
  }

  public get selection(): Event<Selection> {
    return this._selection
  }

  public update(): number {
    if (this._input.lastKey.consume('enter')) {
      this.resolve('rockEater')
    }

    // 30 fps
    return 1000 / 30
  }

  public render(): void {
    const canvas = this._canvas

    this._renderer.render(canvas, { snake: this._snake, items: [], progress: 1 })

    // darken behind the title
    const gradient = canvas.createLinearGradient(0, 0, 0, this._height * 0.6)
    gradient.addColorStop(0, 'rgba(10, 8, 20, 0.85)')
    gradient.addColorStop(1, 'rgba(10, 8, 20, 0)')
    canvas.fillStyle = gradient
    canvas.fillRect(0, 0, this._width, this._height)

    canvas.font = '180px Tiny5'
    outlinedText(canvas, 'snake', this._middle, 170, colors.gold, 8)

    // blinking prompt
    canvas.font = '36px Tiny5'
    canvas.globalAlpha = 0.65 + Math.sin(performance.now() / 350) * 0.35
    outlinedText(canvas, 'press enter', this._middle, 300, colors.text)
    canvas.globalAlpha = 1

    canvas.font = '24px Tiny5'
    outlinedText(canvas, 'arrows  move      s  shop', this._middle, this._height - 34, colors.muted)
  }

}


type MainMenuArgs = LayerArgs & {
  renderer: GameRenderer
}
type Selection = 'play'