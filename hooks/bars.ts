const FULL = '⠶'
const HALF = '⠦'
const EMPTY = '⠤'

/** A thin bar of dots: two steps to a cell, the track stays visible where it is empty. */
export function bar(value: number, cells = 5): string {
  const units = Math.round((Math.max(0, Math.min(100, value)) / 100) * cells * 2)
  const whole = Math.floor(units / 2)
  const rest = units % 2

  return FULL.repeat(whole) + (rest ? HALF : '') + EMPTY.repeat(cells - whole - rest)
}
