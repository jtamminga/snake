export function getLines(canvas: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  var words = text.split(' ')
  var lines = []
  var currentLine = words[0]!

  for (var i = 1; i < words.length; i++) {
    var word = words[i]!
    var width = canvas.measureText(currentLine + " " + word).width
    if (width < maxWidth) {
      currentLine += ' ' + word
    } else {
      lines.push(currentLine)
      currentLine = word
    }
  }
  lines.push(currentLine)
  return lines
}


export function lerp(
  a: number,
  b: number,
  progress: number,
  t: (progress: number) => number = i => i
): number {
  return a + ((b - a) * t(progress))
}


export function clamp(value: number, min = 0, max = 1): number {
  return Math.max(min, Math.min(max, value))
}


export function easeOutCubic(progress: number): number {
  return 1 - Math.pow(1 - clamp(progress), 3)
}


/**
 * Goes a little too far then comes back
 */
export function easeOutBack(progress: number): number {
  const t = clamp(progress) - 1
  return 1 + 2.7 * t * t * t + 1.7 * t * t
}


/**
 * Colors used by text & menus
 */
export const colors = {
  text: '#efe6d2',
  muted: '#7d7690',
  gold: '#fab834',
  goldDark: '#8a5a1e',
  danger: '#e8404a'
}


/**
 * Text that's readable on top of anything
 */
export function outlinedText(
  canvas: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  color: string,
  outline = 5
): void {
  canvas.lineJoin = 'round'
  canvas.lineWidth = outline * 2
  canvas.strokeStyle = '#0e0a18'
  canvas.strokeText(text, x, y)
  canvas.fillStyle = color
  canvas.fillText(text, x, y)
}
