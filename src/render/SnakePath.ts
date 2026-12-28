import { Position } from '../utils/index.js'
import type { SnakeView } from './Scene.js'


/**
 * The line the snake's body follows. Distances are in cells, starting at the
 * position the head is moving to.
 *
 * Coordinates are continuous, so when the snake teleports the path keeps going
 * outside of the world (see `wraps`).
 */
export class SnakePath {

  private _points: Position[] = []
  private _vacated: Position[] = []
  private _segments: ReadonlyArray<Position> | undefined

  /** true if part of the snake is on the other side of the world */
  public wraps = false

  public update(snake: SnakeView, columns: number, rows: number, bitItself: boolean): void {

    // remember where the tail has been, since the end of the tail is still there
    if (this._segments !== snake.segments) {
      const { segments, previousSegments } = snake
      if (this._segments && previousSegments.length === segments.length) {
        this._vacated = [previousSegments[previousSegments.length - 1]!, ...this._vacated].slice(0, 2)
      }
      this._segments = segments
    }

    const cells = [...snake.segments, ...this._vacated]
    if (bitItself) {
      cells.unshift(snake.segments[0]!.apply(snake.direction))
    }

    // undo any teleporting
    this.wraps = false
    let offsetX = 0
    let offsetY = 0
    this._points = cells.map((cell, i) => {
      const previous = cells[i - 1]
      if (previous && !previous.adjacentTo(cell)) {
        offsetX += Math.abs(previous.x - cell.x) > 1 ? Math.sign(previous.x - cell.x) * columns : 0
        offsetY += Math.abs(previous.y - cell.y) > 1 ? Math.sign(previous.y - cell.y) * rows : 0
        this.wraps = true
      }
      return new Position(cell.x + offsetX, cell.y + offsetY)
    })

    // always need at least something to follow
    if (this._points.length === 1) {
      const behind = { right: [-1, 0], left: [1, 0], down: [0, -1], up: [0, 1] }[snake.direction]
      const head = this._points[0]!
      this._points.push(new Position(head.x + behind[0]!, head.y + behind[1]!))
    }
  }

  /**
   * @param distance distance along the path
   * @param rounding how rounded corners are (0 to 1)
   */
  public at(distance: number, rounding: number): [number, number] {
    const i = Math.floor(distance)
    const t = distance - i
    const a = this.point(i)
    const b = this.point(i + 1)
    const x = a[0] + (b[0] - a[0]) * t
    const y = a[1] + (b[1] - a[1]) * t
    if (rounding <= 0) {
      return [x, y]
    }

    // curve around the closest point, going through the edges of its cell
    const c = Math.round(distance)
    const u = distance - c + 0.5
    const before = this.point(c - 1)
    const center = this.point(c)
    const after = this.point(c + 1)
    const w0 = (1 - u) * (1 - u) / 2
    const w2 = u * u / 2
    const w1 = 1 - w0 - w2
    const curveX = before[0] * w0 + center[0] * w1 + after[0] * w2
    const curveY = before[1] * w0 + center[1] * w1 + after[1] * w2
    return [x + (curveX - x) * rounding, y + (curveY - y) * rounding]
  }

  private point(i: number): [number, number] {
    const points = this._points
    const last = points.length - 1

    // keep going straight past either end
    if (i < 0) {
      return extend(points[0]!, points[1]!, -i)
    }
    if (i > last) {
      return extend(points[last]!, points[last - 1]!, i - last)
    }
    return [points[i]!.x, points[i]!.y]
  }

}


function extend(end: Position, inner: Position, amount: number): [number, number] {
  return [end.x + (end.x - inner.x) * amount, end.y + (end.y - inner.y) * amount]
}
