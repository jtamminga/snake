import type { BreedUpgrade } from './breed/index.js'
import { Layer, type LayerArgs } from './layers/index.js'
import type { Snake } from './Snake.js'
import { type UpgradeData } from './upgrades/index.js'
import { colors, getLines, outlinedText } from './utils/index.js'


export class ShopMenu extends Layer<boolean> {

  private _snake: Snake
  private _middle: number
  private _items: ReadonlyArray<UpgradeData<BreedUpgrade>>
  private _itemIndex: number
  
  public constructor(args: ShopMenuArgs) {
    super(args, false)
    this._snake = args.snake
    this._middle = args.width / 2
    this._itemIndex = 0
    this._items = this._snake.breed.upgrades
  }

  public update(): number {
    const input = this._input

    if (input.lastKey.consume('up')) {
      if (this._itemIndex > 0) {
        this._itemIndex -= 1
      } 
    }
    else if (input.lastKey.consume('down')) {
      if (this._itemIndex < this._items.length - 1) {
        this._itemIndex += 1
      }
    }
    else if (input.lastKey.consume('enter')) {
      const item = this._items[this._itemIndex]
      if (item && item.available && item.cost <= this._snake.gold) {
        this._snake.upgrade(item.id)
      }
    }
    else if (input.lastKey.consume('esc')) {
      this.resolve(true)
    }

    // 30 fps
    return 1000 / 30
  }

  public render(): void {
    const canvas = this._canvas

    canvas.fillStyle = 'rgba(8, 7, 16, 0.6)'
    canvas.fillRect(0, 0, this._width, this._height)

    // panel
    const width = this._width * 0.72
    const height = this._height - 80
    const left = this._middle - width / 2
    canvas.fillStyle = 'rgba(20, 17, 32, 0.93)'
    canvas.fillRect(left, 40, width, height)
    canvas.lineWidth = 3
    canvas.strokeStyle = colors.goldDark
    canvas.strokeRect(left + 7.5, 47.5, width - 15, height - 15)

    canvas.font = '96px Tiny5'
    outlinedText(canvas, 'shop', this._middle, 115, colors.gold, 6)
    canvas.font = '32px Tiny5'
    outlinedText(canvas, `${this._snake.gold} gold`, this._middle, 185, colors.text)

    // render upgrades
    for (let i = 0; i < this._items.length; i++) {
      const item = this._items[i]!
      const isActive = this._itemIndex === i
      const y = i * 62 + 260

      // highlight selected
      if (isActive) {
        canvas.fillStyle = 'rgba(250, 184, 52, 0.14)'
        canvas.fillRect(left + 30, y - 28, width - 60, 56)
        canvas.fillStyle = colors.gold
        canvas.fillRect(left + 30, y - 28, 6, 56)
      }

      canvas.font = '42px Tiny5'
      canvas.fillStyle = item.available
        ? item.cost > this._snake.gold
          ? colors.danger
          : colors.text
        : colors.muted
      canvas.textAlign = 'left'
      canvas.fillText(item.name, left + 56, y)
      canvas.textAlign = 'right'
      canvas.fillText(item.available ? `${item.cost}g` : 'owned', left + width - 56, y)
      canvas.textAlign = 'center'
    }

    // render description
    const selectedItem = this._items[this._itemIndex]!
    canvas.font = '28px Tiny5'
    canvas.fillStyle = colors.text
    const lines = getLines(canvas, selectedItem.description, width - 120)
    for (let i = 0; i < lines.length; i++) {
      canvas.fillText(lines[i]!, this._middle, (i * 32) + 530)
    }

    canvas.font = '22px Tiny5'
    canvas.fillStyle = colors.muted
    canvas.fillText('enter  buy      esc  close', this._middle, this._height - 72)
  }

}


type ShopMenuArgs = LayerArgs & {
  snake: Snake
}