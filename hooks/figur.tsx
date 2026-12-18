import type { ClientModule, ClientPointerEvent, ClientSurface } from 'claude-code'

import { FIGURE_ROWS } from './figures'
import { FRAME_MS, born, dragged, fieldPropsOf, pressed, released, rowsOf, ticked } from './life'
import type { FieldProps, Life } from './life'

// The field beside the prompt, drawn on the drawing thread. Its own clock
// moves the pet's life on a frame at a time, and the pointer strokes it. The
// hooks module only says what is (the animal, its mood, the size, the sign,
// the counters) and hears back once for each stroke.

/** The props of the latest call, which the clock and the pointer go by; null while they are none. */
let latest: FieldProps | null = null
/** What the pet is doing, from frame to frame. */
let life: Life | null = null
/** Whether the last tick was asked for less motion. */
let wasStill = false
/** The rows on show, and how often they changed: the instance's state is that count. */
let shown: string[] = []
let changes = 0

const isBraille = (char: string) => char >= '⠀' && char <= '⣿'

/** Shows `rows`, and draws again only when they differ from those on show. */
function show(surface: ClientSurface<number>, rows: string[]): void {
  if (rows.length === shown.length && rows.every((row, i) => row === shown[i])) {
    return
  }

  shown = rows
  changes += 1
  surface.setState(changes)
}

/** One tick of the clock: a frame later, unless the window is away. */
function frame(surface: ClientSurface<number>): void {
  const props = latest

  if (props === null || life === null || !surface.isWindowFocused) {
    return
  }

  wasStill = surface.isMotionReduced
  life = ticked(life, props, !wasStill)
  show(surface, rowsOf(life, props))
}

/** What the pointer did over the field: a press strokes, a held move rubs, letting go ends it. */
function point(surface: ClientSurface<number>, event: ClientPointerEvent): void {
  const props = latest

  if (props === null || life === null || typeof event !== 'object' || event === null) {
    return
  }

  const { type, x, y } = event

  if (type === 'down' && Number.isFinite(x) && Number.isFinite(y)) {
    const out = pressed(life, props, x, y)
    life = out.life

    if (out.isStroke) {
      surface.post({ stroke: true })
    }
  } else if (type === 'move' && event.button !== undefined) {
    life = dragged(life, props, x)
  } else if (type === 'up') {
    life = released(life, props)
  }
}

/** A row in runs of plain and lit characters: hearts anywhere, stars in the rows above the figure. */
function runsOf(row: string, isSky: boolean): { text: string; isLit: boolean }[] {
  const runs: { text: string; isLit: boolean }[] = []

  for (const char of row) {
    const isLit = char === '♥' || (isSky && char !== ' ' && !isBraille(char))
    const last = runs[runs.length - 1]

    if (last && last.isLit === isLit) {
      last.text += char
    } else {
      runs.push({ text: char, isLit })
    }
  }

  return runs
}

/**
 * The pet in its field, where a click can reach it. The field floats above
 * the prompt, over the transcript, and never draws into words there: a cell
 * with text beneath it (the recap, a reply) stays empty, so the text wins.
 * Props that are no FieldProps (an older version's, after a reload) draw nothing.
 */
const Figur: ClientModule<FieldProps, number> = (value, surface) => {
  const { Box, Text } = surface.elements
  const props = fieldPropsOf(value)
  latest = props

  if (props === null) {
    return <Box />
  }

  const isStill = surface.isMotionReduced

  if (life === null || surface.state === undefined) {
    // A new field: its life begins, and ticks once before a pointer event can come.
    wasStill = isStill
    life = ticked(born(props), props, !isStill)
    shown = rowsOf(life, props)
    surface.every(FRAME_MS, () => frame(surface))
    surface.onPointer(event => point(surface, event))
    surface.setState(changes)
  } else if (isStill !== wasStill) {
    // Less motion asked for or no longer: a tick now, so that the next press is taken as it should be.
    wasStill = isStill
    life = ticked(life, props, !isStill)
    shown = rowsOf(life, props)
  } else if (shown.length !== props.rows || [...(shown[0] ?? '')].length !== props.cols) {
    // Another size: the field is drawn at once in it.
    shown = rowsOf(life, props)
  }

  const beneath = Array.isArray(surface.beneath) ? surface.beneath : []
  const isFree = (x: number, y: number): boolean =>
    !beneath.some(
      shape => x >= shape.x && x < shape.x + shape.columns && y >= shape.y && y < shape.y + shape.rows,
    )
  const clear = (row: string, y: number): string =>
    Array.from(row, (char, x) => (isFree(x, y) ? char : ' ')).join('')
  const sky = props.rows - FIGURE_ROWS

  return (
    <Box mono flexDirection="column">
      {shown.map((row, y) => {
        const runs = runsOf(clear(row, y), y < sky)

        return (
          <Text wrap="truncate-end">
            {runs.length === 1 && !runs[0]?.isLit
              ? (runs[0]?.text ?? '')
              : runs.map(run => (run.isLit ? <Text color="permission">{run.text}</Text> : run.text))}
          </Text>
        )
      })}
    </Box>
  )
}

export default Figur
