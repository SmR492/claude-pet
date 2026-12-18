import type { Mood } from '../types'
import type { Animal, Art, Tag } from './figures'
import { boxOf, figureIn, regionsOf } from './melt'
import { clamp, dot } from './room'
import type { Dot, Room } from './room'

// A hand strokes across the head of the front view. The figure gives way in
// its named parts: the head is pressed down and leans to the hand, the ear
// under the hand folds, the tail wags. Each part is bent in its own frame,
// held where it sits on the animal; ears, horns and crest go with the head.

/** One frame of a petting: how hard the hand presses, where it is, and what the clock and the mood add. */
export type Touch = {
  press: number
  /** -1 at the figure's left edge, 1 at its right. */
  hand: number
  beat: number
  spring?: number
  after?: number
  /** The column of a heart born on this frame. */
  born?: number
  isLight?: boolean
  isGlad?: boolean
}
/** A heart on its way up: frames since it was born, and its column. */
export type Heart = { age: number; at: number }

/** A map [a, b, c, d, e, f] of the plane: x' = a x + b y + e, y' = c x + d y + f. */
type Plane = [number, number, number, number, number, number]
/** How one part is bent: moved, stretched from where it is held, leaned and lifted at its far end. */
type Bend = { dx?: number; dy?: number; sx?: number; sy?: number; lean?: number; lift?: number }
type Gives = Partial<Record<Tag, Bend>>
/** What a touch means for the parts, as the animals' tables read it. */
type Feel = {
  press: number
  hand: number
  spring: number
  busy: number
  purr: number
  swing: number
  sway: number
  at: (where: number) => number
  wide: (where: number) => number
}

const SAME: Plane = [1, 0, 0, 1, 0, 0]
const joined = (p: Plane, q: Plane): Plane => [
  p[0] * q[0] + p[1] * q[2],
  p[0] * q[1] + p[1] * q[3],
  p[2] * q[0] + p[3] * q[2],
  p[2] * q[1] + p[3] * q[3],
  p[0] * q[4] + p[1] * q[5] + p[4],
  p[2] * q[4] + p[3] * q[5] + p[5],
]
const undone = ([a, b, c, d, e, f]: Plane): Plane => {
  const det = a * d - b * c

  return [d / det, -b / det, -c / det, a / det, (b * f - d * e) / det, (c * e - a * f) / det]
}

/** Where a point goes under a map of the plane. */
export const sent = ([a, b, c, d, e, f]: Plane, [x, y]: Dot): Dot => [a * x + b * y + e, c * x + d * y + f]

// Where a part is held, as a share of its frame: at the foot, unless named here.
const HELD: Partial<Record<Tag, Dot>> = { tail: [0, 1], 'wing<': [1, 0.5], 'wing>': [0, 0.5] }
const RIDES: Partial<Record<Tag, Tag>> = { 'ear<': 'head', 'ear>': 'head', 'horn<': 'head', 'horn>': 'head', crest: 'head' }

/**
 * A part bent in its frame: moved by dx and dy, stretched by sx and sy from
 * where it is held; `lean` pushes its far end sideways, `lift` raises it.
 */
const bentOf = (box: { x0: number; y0: number; x1: number; y1: number }, [ax, ay]: Dot, { dx = 0, dy = 0, sx = 1, sy = 1, lean = 0, lift = 0 }: Bend): Plane => {
  const [w, h] = [box.x1 - box.x0, box.y1 - box.y0]
  const [hx, hy] = [box.x0 + ax * w, box.y0 + ay * h]
  const dir = ax < 0.5 ? 1 : ax > 0.5 ? -1 : 0
  const turn = ay > 0.5 ? 1 : -1

  return [
    sx,
    (-lean * turn) / h,
    (-lift * dir) / w,
    sy,
    hx - sx * hx + (lean * turn * hy) / h + dx,
    hy - sy * hy + (lift * dir * hx) / w + dy,
  ]
}

/** How each part gives way under the hand: `t` has press, hand, spring, and the beats of the clock. */
const GIVES: Record<Animal, (t: Feel) => Gives> = {
  katze: t => ({
    head: { sx: 1 + 0.1 * t.press, lean: 1.4 * t.hand * t.press },
    'ear<': { sy: 1 - 0.55 * t.at(-0.6) + 0.4 * t.spring, lean: -1.5 * t.at(-0.6) },
    'ear>': { sy: 1 - 0.55 * t.at(0.6) + 0.4 * t.spring, lean: 1.5 * t.at(0.6) },
    body: { sx: 1 + 0.09 * t.purr },
    tail: { lift: 1.6 * t.sway * t.busy },
  }),
  hund: t => ({
    head: { sy: 1 - 0.12 * t.press, lean: 1.2 * t.hand * t.press, dy: t.press >= 1 ? 1 : 0 },
    'ear<': { lean: -1.6 * t.at(-0.6) - 1.2 * t.spring, sy: 1 - 0.2 * t.at(-0.6) },
    'ear>': { lean: 1.6 * t.at(0.6) + 1.2 * t.spring, sy: 1 - 0.2 * t.at(0.6) },
    tail: { lift: 2.4 * t.swing * t.busy },
  }),
  maus: t => ({
    head: { sx: 1 + 0.08 * t.press, lean: t.hand * t.press },
    body: { sx: 1 + 0.1 * t.press },
    'ear<': { sy: 1 - 0.45 * t.at(-0.7) - 0.25 * t.busy * (t.swing > 0 ? 1 : 0) + 0.3 * t.spring, lean: -1.2 * t.at(-0.7) },
    'ear>': { sy: 1 - 0.45 * t.at(0.7) - 0.25 * t.busy * (t.swing < 0 ? 1 : 0) + 0.3 * t.spring, lean: 1.2 * t.at(0.7) },
    tail: { lift: 1.5 * t.swing * t.busy },
  }),
  hase: t => ({
    head: { sx: 1 + 0.08 * t.press, lean: t.hand * t.press },
    'ear<': { sy: 1 - 0.6 * t.wide(-0.4) + 0.22 * t.spring, lean: -2.6 * t.wide(-0.4) + 1.2 * t.spring * t.swing },
    'ear>': { sy: 1 - 0.6 * t.wide(0.4) + 0.22 * t.spring, lean: 2.6 * t.wide(0.4) + 1.2 * t.spring * t.swing },
  }),
  adler: t => ({
    head: { dy: t.press >= 1 ? 1 : 0, sy: 1 - 0.1 * t.press, lean: 0.7 * t.hand * t.press },
    'wing<': { sx: 1 + 0.2 * t.press + 0.25 * Math.max(0, t.spring) * (t.swing > 0 ? 1 : 0.2) },
    'wing>': { sx: 1 + 0.2 * t.press + 0.25 * Math.max(0, t.spring) * (t.swing > 0 ? 1 : 0.2) },
  }),
  phoenix: t => ({
    head: { sx: 1 + 0.06 * t.press, lean: t.hand * t.press },
    crest: { sy: 1 + t.press * (0.5 + 0.4 * (t.swing > 0 ? 1 : 0)) + 0.4 * t.spring, lean: 1.5 * t.hand * t.press },
    'wing<': { sx: 1 + 0.14 * t.press },
    'wing>': { sx: 1 + 0.14 * t.press },
    tail: { lift: 1.2 * t.sway * t.busy },
  }),
  drache: t => ({
    head: { sx: 1 + 0.08 * t.press, lean: t.hand * t.press },
    'horn<': { lean: -1.2 * t.at(-0.6) },
    'horn>': { lean: 1.2 * t.at(0.6) },
    'wing<': { lift: 2.2 * t.press + 1.5 * Math.max(0, t.spring) },
    'wing>': { lift: 2.2 * t.press + 1.5 * Math.max(0, t.spring) },
    tail: { lift: 1.4 * t.sway * t.busy },
  }),
}

// The dog's ears hang: they are held at the top and swing out below.
const HANGS: Partial<Record<Animal, Partial<Record<Tag, Dot>>>> = { hund: { 'ear<': [0.5, 0], 'ear>': [0.5, 0] } }

/** The eyes of an eagle while it is stroked; it keeps its dignity. Every other animal's are `^`. */
export const GLAD: Partial<Record<Animal, string>> = { adler: '-' }

/** What a touch means for the parts: `press` 0 to 1, `hand` from -1 at the left to 1 at the right. */
export const givenOf = (animal: Animal, { press = 0, hand = 0, spring = 0, beat = 0, isLight = false }: Touch): Gives =>
  GIVES[animal]({
    press,
    hand,
    spring,
    busy: press >= 1 && !isLight ? 1 : 0,
    purr: press >= 1 && !isLight && beat % 2 === 1 ? 1 : 0,
    swing: beat % 2 === 0 ? 1 : -1,
    sway: Math.floor(beat / 2) % 2 === 0 ? 1 : -1,
    at: where => press * clamp(1 - Math.abs(hand - where) / 0.9, 0, 1),
    wide: where => press * clamp(1 - Math.abs(hand - where) / 1.5, 0, 1),
  })

/** What of a front view is the same in every frame of a petting; found once per figure and room size. */
type Ground = {
  figure: ReturnType<typeof figureIn>
  regions: Map<Tag, Uint8Array>
  /** Per part: the dots that count as its own (the dots of its area and two around them, inside the figure), as a mask and as a frame. */
  owns: Map<Tag, { mask: Uint8Array; cells: number[]; x0: number; y0: number; x1: number; y1: number }>
  /** Drawn dots that ride on the part they sit on, with that part, in the order of the picture. */
  riders: { x: number; y: number; i: number; tag: Tag }[]
  /** Drawn dots at the edge of the figure's area: they keep their place or follow the edge. */
  edges: { x: number; y: number; i: number }[]
  /** 1 for a dot of the riders, 2 for a dot of the edges, 0 for the rest. */
  kind: Uint8Array
  /** The part at a dot, remembered once asked. */
  tags: Map<number, Tag>
  /** The frame around the figure's area. */
  x0: number
  y0: number
  x1: number
  y1: number
}
const GROUNDS = new WeakMap<Art, Map<string, Ground>>()

/** The part nearest to a dot, looking up to four dots around it; the head or the body if none is near. */
function nearestTag(room: Room, regions: Map<Tag, Uint8Array>, x: number, y: number): Tag {
  const { wide, high } = room
  const isIn = (mask: Uint8Array, px: number, py: number) => px >= 0 && py >= 0 && px < wide && py < high && mask[py * wide + px] === 1

  for (let reach = 0; reach <= 4; reach++) {
    for (const [tag, mask] of regions) {
      for (let dy = -reach; dy <= reach; dy++) {
        for (let dx = -reach; dx <= reach; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) === reach && isIn(mask, x + dx, y + dy)) {
            return tag
          }
        }
      }
    }
  }

  return regions.has('head') ? 'head' : 'body'
}

function groundOf(room: Room, animal: Animal, art: Art): Ground {
  const key = `${animal} ${room.cols}x${room.rows}`
  const held = GROUNDS.get(art) ?? GROUNDS.set(art, new Map()).get(art)!

  if (!held.has(key)) {
    const { wide, high } = room
    const figure = figureIn(room, art)
    const regions = regionsOf(room, animal, art)
    const owns: Ground['owns'] = new Map()
    const riders: Ground['riders'] = []
    const edges: Ground['edges'] = []
    const kind = new Uint8Array(wide * high)
    const isIn = (mask: Uint8Array, x: number, y: number) => x >= 0 && y >= 0 && x < wide && y < high && mask[y * wide + x] === 1
    let [x0, y0, x1, y1] = [wide, high, -1, -1]

    for (const [tag, mask] of regions) {
      const own = { mask: new Uint8Array(wide * high), cells: [] as number[], x0: wide, y0: high, x1: -1, y1: -1 }

      for (let i = 0; i < mask.length; i++) {
        if (mask[i] === 1) {
          for (let dy = -2; dy <= 2; dy++) {
            for (let dx = -2; dx <= 2; dx++) {
              const [x, y] = [(i % wide) + dx, Math.floor(i / wide) + dy]

              if (isIn(figure.fill, x, y)) {
                own.mask[y * wide + x] = 1
              }
            }
          }
        }
      }

      for (let i = 0; i < own.mask.length; i++) {
        if (own.mask[i] === 1) {
          const [x, y] = [i % wide, Math.floor(i / wide)]

          own.cells.push(i)
          ;[own.x0, own.y0, own.x1, own.y1] = [Math.min(own.x0, x), Math.min(own.y0, y), Math.max(own.x1, x), Math.max(own.y1, y)]
        }
      }

      owns.set(tag, own)
    }

    for (let y = 0; y < high; y++) {
      for (let x = 0; x < wide; x++) {
        const i = y * wide + x

        if (figure.fill[i] === 1) {
          ;[x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)]
        }

        if (figure.ink[i] !== 1) {
          continue
        }

        const isInner = figure.fill[i] === 1 && [-1, 0, 1].every(dy => [-1, 0, 1].every(dx => (dx === 0 && dy === 0) || isIn(figure.fill, x + dx, y + dy)))

        if (isInner || figure.fill[i] !== 1) {
          riders.push({ x, y, i, tag: nearestTag(room, regions, x, y) })
          kind[i] = 1
        } else {
          edges.push({ x, y, i })
          kind[i] = 2
        }
      }
    }

    held.set(key, { figure, regions, owns, riders, edges, kind, tags: new Map(), x0, y0, x1, y1 })
  }

  return held.get(key) as Ground
}

/** The front view, bent as `gives` says, drawn on the canvas. Unbent, it is dot for dot the figure. */
export function stroked(room: Room, canvas: Uint8Array, animal: Animal, art: Art, gives: Gives) {
  const { wide, high } = room
  const ground = groundOf(room, animal, art)
  const { figure, regions, owns, riders, edges, kind } = ground
  const isIn = (mask: Uint8Array, x: number, y: number) => x >= 0 && y >= 0 && x < wide && y < high && mask[y * wide + x] === 1
  const maps = new Map<Tag, Plane>()
  const mapOf = (tag: Tag): Plane => {
    if (!maps.has(tag)) {
      const mask = regions.get(tag)
      const bend = gives[tag]
      const own = mask && bend ? bentOf(boxOf(room, mask), HANGS[animal]?.[tag] ?? HELD[tag] ?? [0.5, 1], bend) : SAME
      const parent = RIDES[tag]
      const rides = parent && regions.has(parent) ? mapOf(parent) : SAME

      maps.set(tag, joined(rides, own))
    }

    return maps.get(tag) as Plane
  }
  const tagAt = (x: number, y: number): Tag => {
    const at = y * wide + x
    const inRoom = x >= 0 && y >= 0 && x < wide && y < high

    if (inRoom && ground.tags.has(at)) {
      return ground.tags.get(at) as Tag
    }

    const tag = nearestTag(room, regions, x, y)

    return inRoom ? ground.tags.set(at, tag).get(at)! : tag
  }
  const now = new Uint8Array(wide * high)
  const set: number[] = []

  // Each part takes two dots of its neighbours along, so that no crack opens where they join.
  for (const [tag, own] of owns) {
    const plane = mapOf(tag)

    if (plane === SAME || (plane[0] === 1 && plane[1] === 0 && plane[2] === 0 && plane[3] === 1 && plane[4] === 0 && plane[5] === 0)) {
      // Not bent: it stays where it is.
      for (const i of own.cells) {
        if (now[i] !== 1) {
          now[i] = 1
          set.push(i)
        }
      }

      continue
    }

    // Only the dots that the frame of the part is carried to can be sent back into it.
    const back = undone(plane)
    const corners = [
      sent(plane, [own.x0 - 0.51, own.y0 - 0.51]),
      sent(plane, [own.x1 + 0.51, own.y0 - 0.51]),
      sent(plane, [own.x0 - 0.51, own.y1 + 0.51]),
      sent(plane, [own.x1 + 0.51, own.y1 + 0.51]),
    ]
    const xs = corners.map(corner => corner[0])
    const ys = corners.map(corner => corner[1])
    const [fromX, toX] = [Math.max(0, Math.floor(Math.min(...xs)) - 1), Math.min(wide - 1, Math.ceil(Math.max(...xs)) + 1)]
    const [fromY, toY] = [Math.max(0, Math.floor(Math.min(...ys)) - 1), Math.min(high - 1, Math.ceil(Math.max(...ys)) + 1)]

    for (let y = fromY; y <= toY; y++) {
      for (let x = fromX; x <= toX; x++) {
        const sx = Math.round(back[0] * x + back[1] * y + back[4])
        const sy = Math.round(back[2] * x + back[3] * y + back[5])
        const i = y * wide + x

        if (now[i] !== 1 && sx >= 0 && sy >= 0 && sx < wide && sy < high && own.mask[sy * wide + sx] === 1) {
          now[i] = 1
          set.push(i)
        }
      }
    }
  }

  // Where the picture differs from the figure, and one dot around that: there it is not untouched.
  const differs = new Uint8Array(wide * high)
  const [fromY, toY] = [Math.max(0, ground.y0 - 1), Math.min(high - 1, ground.y1 + 1)]
  const [fromX, toX] = [Math.max(0, ground.x0 - 1), Math.min(wide - 1, ground.x1 + 1)]

  for (let y = fromY; y <= toY; y++) {
    for (let x = fromX; x <= toX; x++) {
      differs[y * wide + x] = now[y * wide + x] !== figure.fill[y * wide + x] ? 1 : 0
    }
  }

  // Dots of the picture beyond that frame differ as well; they widen what is not untouched.
  for (const i of set) {
    const [x, y] = [i % wide, Math.floor(i / wide)]

    if (x < fromX || x > toX || y < fromY || y > toY) {
      differs[i] = 1
    }
  }

  const isUntouched = (x: number, y: number) => {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (isIn(differs, x + dx, y + dy)) {
          return false
        }
      }
    }

    return true
  }
  const isEdge = (x: number, y: number) => !(isIn(now, x - 1, y) && isIn(now, x + 1, y) && isIn(now, x, y - 1) && isIn(now, x, y + 1))

  for (const i of set) {
    canvas[i] = 0
  }

  for (const { x, y, i } of edges) {
    if (isUntouched(x, y)) {
      // Untouched: as the figure is drawn.
      canvas[i] = 1
    } else if (now[i] === 1 && isEdge(x, y)) {
      canvas[i] = 1
    }
  }

  for (const i of set) {
    const [x, y] = [i % wide, Math.floor(i / wide)]

    if (kind[i] === 0 && !isUntouched(x, y) && isEdge(x, y)) {
      canvas[i] = 1
    }
  }

  // A line inside the figure rides on its part; what sticks out (whiskers, sparks) goes with the part it sits on.
  for (const { x, y, tag } of riders) {
    const [px, py] = sent(mapOf(tag), [x, y])

    dot(room, canvas, px, py)
  }

  return { mapOf, tagAt }
}

/** Frames with what every frame carries: the beat of the clock, how lightly it is touched, whether its eyes are glad. */
const whole = (frames: Omit<Touch, 'beat'>[], mood: Mood, from = 0): Touch[] =>
  frames.map((frame, n) => ({ ...frame, beat: from + n, isLight: mood === 'schlaf' || mood === 'muede', isGlad: mood !== 'schlaf' && frame.isGlad !== false }))

/** What follows when the hand lets go: the head springs up past its place and settles; it stays glad a little. */
function letGo(mood: Mood, hand = 0): Omit<Touch, 'beat'>[] {
  if (mood === 'schlaf') {
    return [{ press: 0.2, hand }, { press: 0, hand }]
  }

  return [
    { press: 0.5, hand },
    ...[1, 1, 0.5, -0.35, 0].map((spring, after) => ({ press: 0, hand, spring, after })),
    ...Array.from({ length: 6 }, (_, n) => ({ press: 0, hand, after: 5 + n })),
    { press: 0, hand, isGlad: false },
  ]
}

/** One petting, frame by frame: the hand comes down, strokes across and back, lets go; the head springs up. */
export function strokeOf(mood: Mood): Touch[] {
  const isAsleep = mood === 'schlaf'
  const isTired = mood === 'muede'
  const passes = isAsleep ? 1 : isTired ? 2 : 3
  const each = isTired ? 8 : 5
  const frames: Omit<Touch, 'beat'>[] = [{ press: 0.5, hand: -0.8 }]

  for (let n = 1; n <= passes * each; n++) {
    const isDue = isTired ? n === passes * each : !isAsleep && n >= each && (n - each) % 3 === 0

    frames.push({
      press: isAsleep ? 0.45 : 1,
      hand: -0.8 * Math.cos((Math.PI * n) / each),
      born: isDue ? [3, 8, 5, 10, 1, 7][Math.floor((n - each) / 3) % 6] : undefined,
    })
  }

  return whole([...frames, ...letGo(mood, (frames[frames.length - 1] as { hand: number }).hand)], mood)
}

/** The frames after a hand that stroked on its own lets go at `hand`. */
export const letGoOf = (mood: Mood, hand: number, beat: number): Touch[] => whole(letGo(mood, hand), mood, beat)
