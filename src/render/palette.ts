export type Rgb = readonly [number, number, number]
export type Ramp = ReadonlyArray<Rgb>


/**
 * Limited color ramps, ordered from dark to light.
 * These are unlit colors, lighting makes them a lot darker.
 */
export const palette = {
  dirt: [[52, 38, 42], [70, 50, 48], [90, 65, 54], [112, 83, 63]],
  slab: [[46, 50, 64], [58, 64, 78], [70, 78, 90], [84, 92, 100]],
  moss: [[36, 62, 48], [50, 84, 52], [72, 108, 56], [104, 138, 64]],
  root: [[38, 27, 32], [54, 38, 38], [72, 52, 46]],
  rock: [[112, 98, 98], [158, 142, 130], [204, 188, 164], [242, 230, 204]],
  snake: [[20, 62, 50], [34, 112, 62], [82, 172, 70], [196, 226, 116]],
  gold: [[122, 50, 18], [206, 104, 22], [250, 184, 52], [255, 240, 160]],
  dead: [[50, 38, 48], [78, 58, 66], [112, 84, 86], [150, 122, 114]],
  coin: [[150, 74, 20], [222, 140, 32], [255, 206, 70], [255, 246, 180]],
  fruit: [[130, 18, 40], [206, 40, 40], [250, 104, 44], [255, 206, 120]],
  ember: [[180, 50, 16], [250, 120, 30], [255, 196, 84]],
  leaf: [[30, 78, 48], [58, 128, 58], [122, 182, 74]],
  smoke: [[92, 90, 112], [138, 134, 150], [190, 184, 188]]
} satisfies Record<string, Ramp>


/**
 * Pick a color from the ramp, no blending so everything keeps the pixel art look
 */
export function shade(ramp: Ramp, value: number): Rgb {
  const index = Math.floor(value * ramp.length)
  return ramp[Math.max(0, Math.min(ramp.length - 1, index))]!
}


export function mix(a: Rgb, b: Rgb, amount: number): Rgb {
  return [
    a[0] + (b[0] - a[0]) * amount,
    a[1] + (b[1] - a[1]) * amount,
    a[2] + (b[2] - a[2]) * amount
  ]
}
