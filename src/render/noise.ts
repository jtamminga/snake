/**
 * Deterministic random value (0 to 1) for a lattice point
 */
export function hash(x: number, y: number, seed = 0): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 2147483647)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h = Math.imul(h ^ (h >>> 16), 2246822519)
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296
}


/**
 * Smooth noise (0 to 1)
 */
export function noise(x: number, y: number, seed = 0): number {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const fx = x - ix
  const fy = y - iy
  const sx = fx * fx * (3 - 2 * fx)
  const sy = fy * fy * (3 - 2 * fy)
  const top = hash(ix, iy, seed) * (1 - sx) + hash(ix + 1, iy, seed) * sx
  const bottom = hash(ix, iy + 1, seed) * (1 - sx) + hash(ix + 1, iy + 1, seed) * sx
  return top * (1 - sy) + bottom * sy
}


/**
 * Layered noise (roughly 0 to 1), more organic looking than plain noise
 */
export function fbm(x: number, y: number, seed = 0): number {
  return noise(x, y, seed) * 0.55
    + noise(x * 2.1, y * 2.1, seed + 1) * 0.29
    + noise(x * 4.3, y * 4.3, seed + 2) * 0.16
}
