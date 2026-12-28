import type { Item } from '../items/index.js'
import type { Direction, Position } from '../utils/index.js'


/**
 * Everything the renderer needs to know to render a frame
 */
export type Scene = {
  snake: SnakeView
  items: ReadonlyArray<Item>
  /** how far we are into the current update (0 to 1) */
  progress: number
}


export type SnakeView = {
  readonly alive: boolean
  readonly segments: ReadonlyArray<Position>
  readonly previousSegments: ReadonlyArray<Position>
  readonly direction: Direction
  readonly effects: {
    readonly rockEater?: { readonly remaining: number | undefined } | undefined
  }
}
