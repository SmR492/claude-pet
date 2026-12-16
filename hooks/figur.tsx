import type { ClientModule } from 'claude-code'

type Props = {
  /** The picture, row by row. */
  rows: string[]
  /** Rows of rising particles above the picture; none while nothing rises. */
  above: string[]
}

/**
 * The creature where a click can reach it. Its upper rows stand above the
 * prompt, over the transcript, and it never draws into words there: a cell
 * with text beneath it (the recap, a reply) stays empty, so the text wins.
 * A click on the picture tells the hooks module.
 */
const Figur: ClientModule<Props> = (props, surface) => {
  const { Box, Text } = surface.elements
  // When the mod reloads, the surface may run this once with the props an
  // older version drew with, and a throw here leaves the figure dead until
  // the next reload: so a prop that is missing counts as empty.
  const rows = Array.isArray(props.rows) ? props.rows : []
  const above = Array.isArray(props.above) ? props.above : []
  const lift = above.length
  const isFree = (x: number, y: number): boolean =>
    !surface.beneath.some(
      shape =>
        x >= shape.x &&
        x < shape.x + shape.columns &&
        y >= shape.y &&
        y < shape.y + shape.rows,
    )
  const clear = (row: unknown, y: number): string =>
    Array.from(String(row), (char, x) => (isFree(x, y) ? char : ' ')).join('')

  surface.onPointer(event => {
    if (event.type === 'down' && event.y >= lift) {
      surface.post({ play: true })
    }
  })

  return (
    <Box mono flexDirection="column">
      {above.map((row, y) => (
        <Text color="permission" wrap="truncate-end">
          {clear(row, y)}
        </Text>
      ))}
      {rows.map((row, y) => (
        <Text wrap="truncate-end">{clear(row, y + lift)}</Text>
      ))}
    </Box>
  )
}

export default Figur
