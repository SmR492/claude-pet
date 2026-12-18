const DOT = [
  [0x01, 0x08],
  [0x02, 0x10],
  [0x04, 0x20],
  [0x40, 0x80],
]

/** The empty Braille pattern: a cell that is painted and shows nothing. */
export const BLANK = '⠀'

/** A row with every space painted, so that what lies under it does not show through. */
export const solid = (row: string): string => row.replaceAll(' ', BLANK)

/** Eight pixels to a cell, two across and four down: rows of '#' and '.' to rows of Braille. */
export function braille(grid: readonly string[]): string[] {
  const rows: string[] = []

  for (let y = 0; y < grid.length; y += 4) {
    let row = ''

    for (let x = 0; x < (grid[y] ?? '').length; x += 2) {
      let bits = 0

      for (let dy = 0; dy < 4; dy++) {
        for (let dx = 0; dx < 2; dx++) {
          if (grid[y + dy]?.[x + dx] === '#') {
            bits |= DOT[dy]?.[dx] ?? 0
          }
        }
      }

      row += bits === 0 ? ' ' : String.fromCharCode(0x2800 + bits)
    }

    rows.push(row)
  }

  return rows
}
