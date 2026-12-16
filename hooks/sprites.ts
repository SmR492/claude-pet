import type { Look, Mood, Spark, Stage } from '../types'

// Every figure is ROWS rows of exactly WIDTH plain ASCII characters.
// In a row, E stands for an eye, M for the mouth and P for the egg's mark.
export const WIDTH = 11
export const ROWS = 4

const BLANK = '           '

type Art = {
  rows: readonly [string, string, string, string]
  /** The one row that moves: a wag, a flap, a bristle. The figure never hops. */
  alt: readonly [number, string]
}

const ART: Record<Look, Record<Exclude<Stage, 'ei'>, Art>> = {
  igel: {
    baby: {
      rows: [
        BLANK,
        String.raw`   ,/\/,   `,
        String.raw`  ( EME )  `,
        String.raw`   'u-u'   `,
      ],
      alt: [1, String.raw`   ,\/\,   `],
    },
    kind: {
      rows: [
        String.raw`  ,/\/\/\, `,
        String.raw` /  E E  \ `,
        String.raw` \   M   / `,
        String.raw`  'u---u'  `,
      ],
      alt: [0, String.raw`  ,\/\/\/, `],
    },
    gross: {
      rows: [
        String.raw` ,/\/\/\/, `,
        '/\\  E E  /\\',
        String.raw`\/   M   \/`,
        String.raw` 'uu---uu' `,
      ],
      alt: [0, String.raw` ,\/\/\/\, `],
    },
  },
  hund: {
    baby: {
      rows: [
        BLANK,
        String.raw`   .---.   `,
        String.raw`  U(EME)U  `,
        String.raw`    d b ~  `,
      ],
      alt: [3, String.raw`    d b~   `],
    },
    kind: {
      rows: [
        String.raw`  .-----.  `,
        String.raw` /| E E |\ `,
        String.raw` V \_M_/ V `,
        String.raw`   d   b  ~`,
      ],
      alt: [3, String.raw`   d   b ~ `],
    },
    gross: {
      rows: [
        String.raw` .-------. `,
        '/|  E E  |\\',
        String.raw`V \__M__/ V`,
        String.raw`  d     b ~`,
      ],
      alt: [3, String.raw`  d     b~ `],
    },
  },
  mauz: {
    baby: {
      rows: [
        BLANK,
        String.raw`   /\_/\   `,
        String.raw`  ( EME )  `,
        String.raw`   '---'~  `,
      ],
      alt: [3, String.raw`   '---'-  `],
    },
    kind: {
      rows: [
        String.raw`   /\_/\   `,
        String.raw`  ( EME )  `,
        String.raw`   )   (   `,
        String.raw`  (_|_|_)~ `,
      ],
      alt: [3, String.raw`  (_|_|_)- `],
    },
    gross: {
      rows: [
        String.raw`  /\___/\  `,
        String.raw` ( E M E ) `,
        String.raw` /)     (\ `,
        String.raw` (__|_|__)~`,
      ],
      alt: [3, String.raw` (__|_|__)-`],
    },
  },
  piep: {
    baby: {
      rows: [
        BLANK,
        String.raw`    ___    `,
        String.raw`   (EME)   `,
        String.raw`    " "    `,
      ],
      alt: [2, String.raw`  -(EME)-  `],
    },
    kind: {
      rows: [
        String.raw`    ___    `,
        String.raw`   (E E)   `,
        String.raw`  /( M )\  `,
        String.raw`    " "    `,
      ],
      alt: [2, String.raw`  -( M )-  `],
    },
    gross: {
      rows: [
        String.raw`    \|/    `,
        String.raw`   (E E)   `,
        String.raw` //( M )\\ `,
        String.raw`   _" "_   `,
      ],
      alt: [2, String.raw` --( M )-- `],
    },
  },
}

const EGG = [
  String.raw`    ___    `,
  String.raw`   /   \   `,
  String.raw`  |  P  |  `,
  String.raw`   \___/   `,
] as const

const EGG_MARK: Record<Look, string> = {
  igel: '*',
  mauz: '^',
  piep: 'v',
  hund: 'o',
}

const EYE: Record<Mood, string> = {
  froh: '^',
  normal: 'o',
  hungrig: 'o',
  traurig: ';',
  muede: '=',
  schlaf: '-',
  krank: 'x',
}

const MOUTH: Record<Look, Record<Mood, string>> = {
  igel: {
    froh: 'v',
    normal: '.',
    hungrig: 'O',
    traurig: 'n',
    muede: '.',
    schlaf: '.',
    krank: '~',
  },
  hund: {
    froh: 'U',
    normal: 'v',
    hungrig: 'O',
    traurig: 'n',
    muede: 'v',
    schlaf: 'v',
    krank: '~',
  },
  mauz: {
    froh: 'w',
    normal: '.',
    hungrig: 'O',
    traurig: 'n',
    muede: '.',
    schlaf: '.',
    krank: '~',
  },
  piep: {
    froh: 'v',
    normal: 'v',
    hungrig: 'V',
    traurig: '^',
    muede: 'v',
    schlaf: 'v',
    krank: '~',
  },
}

/** The widest sign that stands beside the figure's top row. */
export const SIGN_WIDTH = 3

/** The thought rising beside the figure while the model thinks. */
export function bubble(frame: number): string {
  return ['.', '.o', '.oO', '.oO'][frame % 4] ?? ''
}

/**
 * What stands beside the figure's top row by itself: sleep, illness, hunger.
 * Up to SIGN_WIDTH characters, '' for nothing. It changes every other second.
 */
export function sign(mood: Mood, frame: number): string {
  const isSecond = frame % 4 >= 2

  if (mood === 'schlaf') {
    return isSecond ? 'zZ' : 'z'
  }

  if (mood === 'krank') {
    return '+'
  }

  if (mood === 'hungrig') {
    return isSecond ? '!' : ''
  }

  return ''
}

/**
 * The figure for a look, an age, a mood and a frame of the animation:
 * ROWS strings of WIDTH characters. It keeps still but for one beat in four,
 * when a tail wags, wings flap or the egg rocks, and for a blink.
 */
export function sprite(
  look: Look,
  stage: Stage,
  mood: Mood,
  frame: number,
): string[] {
  const isBeat = frame % 4 === 3

  if (stage === 'ei') {
    const egg = EGG.map(row => row.replace('P', EGG_MARK[look]))

    return isBeat ? egg.map(row => ` ${row.slice(0, -1)}`) : egg
  }

  const art = ART[look][stage]
  const isStill = mood === 'schlaf' || mood === 'krank' || mood === 'muede'
  const rows =
    isBeat && !isStill
      ? art.rows.map((row, i) => (i === art.alt[0] ? art.alt[1] : row))
      : [...art.rows]

  const isLively = mood === 'froh' || mood === 'normal' || mood === 'hungrig'
  const eye = frame % 8 === 5 && isLively ? '-' : EYE[mood]
  const mouth = MOUTH[look][mood]

  return rows.map(row => row.replaceAll('E', eye).replaceAll('M', mouth))
}

/** The figure with the sign beside it: how wide the whole picture is. */
export const SCENE_WIDTH = WIDTH + 1 + SIGN_WIDTH

/**
 * What is behind the figure: a sun, the same sun gone low, a moon among
 * stars, or a cloud that rains.
 */
export type Backdrop = 'day' | 'dusk' | 'night' | 'rain'

/** Writes `char` at `at` where the row still shows `over`. */
const put = (row: string, at: number, char: string, over = ' '): string =>
  row[at] === over ? `${row.slice(0, at)}${char}${row.slice(at + 1)}` : row

/**
 * The picture the figure stands in: the sign beside its first row, the ground
 * running up to its feet from both sides, and to its right the backdrop. By
 * day a sun and a tuft of grass, at dusk the sun gone low, at night a moon
 * among stars, and a raining cloud for a creature that is poorly. As many
 * rows as the figure, each of SCENE_WIDTH characters; only the stars and the
 * rain move, every four seconds.
 */
export function scenery(
  figure: readonly string[],
  beside: string,
  backdrop: Backdrop,
  frame: number,
): string[] {
  const rows = figure.map((row, i) =>
    (i === 0 ? `${row} ${beside}` : row).padEnd(SCENE_WIDTH).slice(0, SCENE_WIDTH),
  )
  const last = rows.length - 1
  const feet = (rows[last] ?? '').trimEnd()
  const from = feet.search(/\S/)
  const ground =
    from < 0
      ? '_'.repeat(SCENE_WIDTH)
      : `${'_'.repeat(from)}${feet.slice(from)}`.padEnd(SCENE_WIDTH, '_')
  const edge = SCENE_WIDTH - 1
  const isLate = frame % 8 >= 4
  const sky = rows[1] ?? ''
  const air = rows[2] ?? ''

  if (backdrop === 'night') {
    rows[0] = put(rows[0] ?? '', 0, isLate ? '*' : '.')
    rows[1] = put(sky, edge, ')')
    rows[2] = put(air, edge - 2, isLate ? '.' : '*')
    rows[last] = ground
  } else if (backdrop === 'dusk') {
    rows[2] = put(air, edge, 'o')
    rows[last] = ground
  } else if (backdrop === 'rain') {
    rows[1] = put(put(sky, edge - 1, '~'), edge, '~')
    rows[2] = put(air, isLate ? edge : edge - 1, "'")
    rows[last] = ground
  } else {
    rows[1] = put(sky, edge, 'o')
    rows[last] = put(ground, edge - 1, 'w', '_')
  }

  return rows
}

/** How many rows above the figure the rising particles take. */
export const FX_ROWS = 3

/** Each particle: the column it starts in, the step it starts at, its glyph. */
const RISING: Record<Spark, readonly (readonly [number, number, string])[]> = {
  hearts: [
    [3, 0, '♥'],
    [8, 1, '♥'],
    [5, 2, '.'],
    [11, 3, '♥'],
    [1, 4, '*'],
  ],
  stars: [
    [2, 0, '*'],
    [9, 1, '+'],
    [6, 2, '.'],
    [12, 3, '*'],
    [4, 4, "'"],
  ],
}

/** A particle climbs a row every other step and is gone above the top one. */
const LIFE = FX_ROWS * 2

/** After this many steps the last particle has gone. */
export const FX_STEPS = 4 + LIFE

/**
 * The particles rising above the figure at `step` of their flight: FX_ROWS
 * rows of SCENE_WIDTH characters, the lowest last, blank where nothing flies.
 */
export function effect(kind: Spark, step: number): string[] {
  const rows = Array.from({ length: FX_ROWS }, () => ' '.repeat(SCENE_WIDTH))

  for (const [column, start, glyph] of RISING[kind]) {
    const age = step - start

    if (age < 0 || age >= LIFE) {
      continue
    }

    const climbed = Math.floor(age / 2)
    const y = FX_ROWS - 1 - climbed
    rows[y] = put(rows[y] ?? '', column + (climbed % 2), glyph)
  }

  return rows
}
