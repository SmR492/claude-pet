import { REGIONS, SEAT } from './figures'
import type { Animal, Art, Tag } from './figures'
import { KINDS, masksOf } from './models'
import type { KindKey } from './models'
import { ball, blend, dot, facing, lay, limb, pill, sheet, shown, stroke } from './room'
import type { Actor, Dot, Room } from './room'

/** A frame around an area, in dots. */
export type Box = { x0: number; y0: number; x1: number; y1: number }
/** The front view as it stands on the field: its filled area, its drawn dots, and the cells of its eyes. */
export type Figure = { fill: Uint8Array; ink: Uint8Array; eyes: [number, number][] }

// The Braille bits of a cell, by row and column.
const CELL = [
  [0x01, 0x08],
  [0x02, 0x10],
  [0x04, 0x20],
  [0x40, 0x80],
]

// What a part grows out of, or melts into, where the other side has no such part.
const PARENT: Partial<Record<Tag, Tag>> = {
  'ear<': 'head',
  'ear>': 'head',
  'horn<': 'head',
  'horn>': 'head',
  crest: 'head',
  head: 'body',
  tail: 'body',
  'wing<': 'body',
  'wing>': 'body',
}

// The order in which a filled area thins out, dot by dot.
const BAYER = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
]

const NEAR: Dot[] = [
  [-1, -1],
  [0, -1],
  [1, -1],
  [-1, 0],
  [1, 0],
  [-1, 1],
  [0, 1],
  [1, 1],
]

const kept = (masks: Map<Tag, Uint8Array>) => new Map([...masks].filter(([, mask]) => mask.includes(1)))

// What is remembered per art and room size (the arts are constants of figures.ts, rooms are made anew
// by roomOf, so the size is the key). Everything held here is shared: nothing may write into it.
const sizeOf = (room: Room) => `${room.cols}x${room.rows}`
const FIGURES = new WeakMap<Art, Map<string, Figure>>()
const REGION_SETS = new WeakMap<Art, Map<string, Map<Tag, Uint8Array>>>()
/** How many dots beyond the frame of an area its distances are still swept, where only the nearer ones are read. */
const NEAR_REACH = 4
const FIXED = new WeakSet<Uint8Array>()
const FIXED_DEPTHS = new WeakMap<Uint8Array, Float32Array>()
const FIXED_BOXES = new WeakMap<Uint8Array, Box>()

const remembered = <T>(table: WeakMap<Art, Map<string, T>>, art: Art, key: string, make: () => T): T => {
  const held = table.get(art) ?? table.set(art, new Map()).get(art)!

  return held.get(key) ?? held.set(key, make()).get(key)!
}

/**
 * The front view as it stands on the field: its filled area, its drawn dots, and the cells of its eyes.
 * It is remembered per figure and room size, so the arrays it returns are shared: do not write into them.
 */
export function figureIn(room: Room, art: Art): Figure {
  return remembered(FIGURES, art, sizeOf(room), () => {
    const figure = buildFigure(room, art)

    FIXED.add(figure.fill)

    return figure
  })
}

function buildFigure(room: Room, art: Art): Figure {
  const { wide, high } = room
  const fill = new Uint8Array(wide * high)
  const ink = new Uint8Array(wide * high)
  const eyes: [number, number][] = []
  const left = SEAT * 2
  const top = high - art.fill.length
  const set = (mask: Uint8Array, x: number, y: number) => {
    if (x >= 0 && y >= 0 && x < wide && y < high) {
      mask[y * wide + x] = 1
    }
  }

  art.fill.forEach((row, y) => [...row].forEach((char, x) => char === '#' && set(fill, left + x, top + y)))
  art.rows.forEach((row, cy) =>
    [...row].forEach((char, cx) => {
      const bits = char.charCodeAt(0) - 0x2800

      if (char === 'E') {
        eyes.push([left + cx * 2, top + cy * 4])
      }

      if (bits > 0 && bits <= 0xff) {
        CELL.forEach((pair, dy) => pair.forEach((bit, dx) => (bits & bit) !== 0 && set(ink, left + cx * 2 + dx, top + cy * 4 + dy)))
      }
    }),
  )

  return { fill, ink, eyes }
}

/**
 * For each dot, how far it is from the edge of an area: below zero inside, above zero outside.
 * Given `within` (the frame of the area), only the dots within NEAR_REACH of that frame are swept
 * and only they hold a true distance; everywhere else the array holds a large number.
 */
export function depthOf(room: Room, mask: Uint8Array, within?: Box): Float32Array {
  const { wide, high } = room
  const isNear = within !== undefined && Number.isFinite(within.x0) && Number.isFinite(within.x1)
  const [x0, y0] = isNear ? [Math.max(0, Math.floor((within as Box).x0 + 0.5) - NEAR_REACH), Math.max(0, Math.floor((within as Box).y0 + 0.5) - NEAR_REACH)] : [0, 0]
  const [x1, y1] = isNear ? [Math.min(wide - 1, Math.ceil((within as Box).x1 - 0.5) + NEAR_REACH), Math.min(high - 1, Math.ceil((within as Box).y1 - 0.5) + NEAR_REACH)] : [wide - 1, high - 1]
  // Two sweeps over the dots, each taking the nearest of the neighbours already swept; beyond the swept dots lies `beyond`.
  // Plain loops: this runs for every area of every melting picture.
  const reach = (sourceValue: 0 | 1, beyond: number) => {
    const far = new Float32Array(wide * high)
    const edge = beyond + 1
    const corner = beyond + 1.4

    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const i = y * wide + x

        far[i] = (mask[i] === 1 ? 1 : 0) === sourceValue ? 0 : 1e6
      }
    }

    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const i = y * wide + x
        let best = far[i] as number
        let near: number

        // A source stays a source: nothing is nearer than zero.
        if (best === 0) {
          continue
        }

        near = x > x0 ? (far[i - 1] as number) + 1 : edge
        best = near < best ? near : best
        near = y > y0 ? (far[i - wide] as number) + 1 : edge
        best = near < best ? near : best
        near = x > x0 && y > y0 ? (far[i - wide - 1] as number) + 1.4 : corner
        best = near < best ? near : best
        near = x < x1 && y > y0 ? (far[i - wide + 1] as number) + 1.4 : corner
        far[i] = near < best ? near : best
      }
    }

    for (let y = y1; y >= y0; y--) {
      for (let x = x1; x >= x0; x--) {
        const i = y * wide + x
        let best = far[i] as number
        let near: number

        if (best === 0) {
          continue
        }

        near = x < x1 ? (far[i + 1] as number) + 1 : edge
        best = near < best ? near : best
        near = y < y1 ? (far[i + wide] as number) + 1 : edge
        best = near < best ? near : best
        near = x < x1 && y < y1 ? (far[i + wide + 1] as number) + 1.4 : corner
        best = near < best ? near : best
        near = x > x0 && y < y1 ? (far[i + wide - 1] as number) + 1.4 : corner
        far[i] = near < best ? near : best
      }
    }

    return far
  }
  const toArea = reach(1, 1e6)
  const toOutside = reach(0, 0)
  const depth = new Float32Array(wide * high).fill(1e6)

  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const i = y * wide + x

      depth[i] = mask[i] === 1 ? 0.5 - (toOutside[i] as number) : (toArea[i] as number) - 0.5
    }
  }

  return depth
}

/** The depth of an area; remembered for the areas of the front views, which never change. */
function depthFor(room: Room, mask: Uint8Array, box?: Box): Float32Array {
  return FIXED.has(mask) ? FIXED_DEPTHS.get(mask) ?? FIXED_DEPTHS.set(mask, depthOf(room, mask)).get(mask)! : depthOf(room, mask, box)
}

/** The parts of a model as it stands on the field, each as an area of its own. */
export function partsOf(room: Room, one: Actor): Map<Tag, Uint8Array> {
  const place = { ...one.place, ...facing(one.place.yaw, one.place.pitch, one.place.roll) }
  const masks = new Map<Tag, Uint8Array>()
  const maskOf = (tag: Tag) => masks.get(tag) ?? masks.set(tag, new Uint8Array(room.wide * room.high)).get(tag)!

  for (const part of KINDS[one.key as KindKey].build(one.pose)) {
    const tagOf = (piece: { tag?: string }) => (piece.tag ?? part.tag ?? 'body') as Tag

    part.balls?.forEach(piece => ball(room, maskOf(tagOf(piece)), place, piece[0], piece[1]))
    part.limbs?.forEach(piece => limb(room, maskOf(tagOf(piece)), place, piece))
    part.sheets?.forEach(piece => sheet(room, maskOf(tagOf(piece)), place, piece, 0.7))

    if (part.lineTag) {
      part.lines?.forEach(([from, to]) => pill(room, maskOf(part.lineTag as Tag), shown(place, from), shown(place, to), 0.6, 0.6))
    }
  }

  return kept(masks)
}

/**
 * The parts of a front view as it stands on the field. They are remembered per figure and room
 * size, so the map and its areas are shared: do not write into them.
 */
export function regionsOf(room: Room, animal: Animal, art: Art): Map<Tag, Uint8Array> {
  return remembered(REGION_SETS, art, `${animal} ${sizeOf(room)}`, () => {
    const masks = buildRegions(room, animal, art)

    masks.forEach(mask => FIXED.add(mask))

    return masks
  })
}

function buildRegions(room: Room, animal: Animal, art: Art): Map<Tag, Uint8Array> {
  const { wide, high } = room
  const left = SEAT * 2
  const top = high - art.fill.length
  const boxes = REGIONS[animal] ?? []
  const masks = new Map<Tag, Uint8Array>()
  const maskOf = (tag: Tag) => masks.get(tag) ?? masks.set(tag, new Uint8Array(wide * high)).get(tag)!

  art.fill.forEach((row, y) =>
    [...row].forEach((char, x) => {
      const [fx, fy] = [left + x, top + y]

      if (char === '#' && fx >= 0 && fy >= 0 && fx < wide && fy < high) {
        const tag = boxes.reduce<Tag>((found, [name, x0, y0, x1, y1]) => (x >= x0 && x <= x1 && y >= y0 && y <= y1 ? name : found), 'body')

        maskOf(tag)[fy * wide + fx] = 1
      }
    }),
  )

  return kept(masks)
}

/** The frame around an area, half a dot beyond its outermost dots. Remembered for the areas of the front views. */
export const boxOf = (room: Room, mask: Uint8Array): Box => {
  const held = FIXED.has(mask) ? FIXED_BOXES.get(mask) : undefined

  if (held) {
    return held
  }

  // The rows come from the first and the last dot; the columns from the first and last dot of each row between.
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity]
  const [first, last] = [mask.indexOf(1), mask.lastIndexOf(1)]

  if (first >= 0) {
    ;[y0, y1] = [Math.floor(first / room.wide), Math.floor(last / room.wide)]

    for (let y = y0; y <= y1; y++) {
      const [start, end] = [y * room.wide, (y + 1) * room.wide]
      const left = mask.indexOf(1, start)

      if (left >= 0 && left < end) {
        x0 = Math.min(x0, left - start)
        x1 = Math.max(x1, mask.lastIndexOf(1, end - 1) - start)
      }
    }
  }

  const box = { x0: x0 - 0.5, y0: y0 - 0.5, x1: x1 + 0.5, y1: y1 + 0.5 }

  return FIXED.has(mask) ? FIXED_BOXES.set(mask, box).get(mask)! : box
}

/** Where a place in one frame lies in another frame. */
export const moved = ([x, y]: Dot, from: Box, to: Box): Dot => [
  to.x0 + ((x - from.x0) / (from.x1 - from.x0)) * (to.x1 - to.x0),
  to.y0 + ((y - from.y0) / (from.y1 - from.y0)) * (to.y1 - to.y0),
]

/**
 * One area on its way to another. Both are stretched into a frame between
 * their two frames, so that they lie on each other; there the edge is drawn
 * where the distances to their two edges balance.
 */
export function mixed(room: Room, from: Uint8Array, to: Uint8Array, part: number): { area: Uint8Array; box: Box; goal: Box } {
  const { wide, high } = room
  const [a, b] = [boxOf(room, from), boxOf(room, to)]
  const [da, db] = [depthFor(room, from, a), depthFor(room, to, b)]
  const box = { x0: blend(a.x0, b.x0, part), y0: blend(a.y0, b.y0, part), x1: blend(a.x1, b.x1, part), y1: blend(a.y1, b.y1, part) }
  const area = new Uint8Array(wide * high)
  // Stretched, an area's distances stretch with it.
  const grownA = Math.sqrt(((box.x1 - box.x0) / (a.x1 - a.x0)) * ((box.y1 - box.y0) / (a.y1 - a.y0)))
  const grownB = Math.sqrt(((box.x1 - box.x0) / (b.x1 - b.x0)) * ((box.y1 - box.y0) / (b.y1 - b.y0)))
  // The distance of the area at the dot [ax, ay] of the mixed frame, read between the four dots around where it lies in the area's own frame.
  const read = (depth: Float32Array, src: Box, grown: number, ax: number, ay: number) => {
    const sx = src.x0 + ((ax - box.x0) / (box.x1 - box.x0)) * (src.x1 - src.x0)
    const sy = src.y0 + ((ay - box.y0) / (box.y1 - box.y0)) * (src.y1 - src.y0)
    const x = Math.max(0, Math.min(wide - 1, sx))
    const y = Math.max(0, Math.min(high - 1, sy))
    const left = Math.min(wide - 2, Math.floor(x))
    const top = Math.min(high - 2, Math.floor(y))
    const at = top * wide + left
    const d0 = depth[at] as number
    const d2 = depth[at + wide] as number
    const upper = d0 + ((depth[at + 1] as number) - d0) * (x - left)
    const lower = d2 + ((depth[at + wide + 1] as number) - d2) * (x - left)

    return (upper + (lower - upper) * (y - top)) * grown
  }

  for (let y = Math.max(0, Math.ceil(box.y0)); y <= Math.min(high - 1, Math.floor(box.y1)); y++) {
    for (let x = Math.max(0, Math.ceil(box.x0)); x <= Math.min(wide - 1, Math.floor(box.x1)); x++) {
      if ((1 - part) * read(da, a, grownA, x, y) + part * read(db, b, grownB, x, y) <= 0) {
        area[y * wide + x] = 1
      }
    }
  }

  return { area, box, goal: b }
}

// The neighbours of a dot, as two lists. The loops below use them in place of closures: they run for every dot of every melting picture.
const NEAR_X = NEAR.map(([dx]) => dx)
const NEAR_Y = NEAR.map(([, dy]) => dy)

/** Whether any of the eight neighbours of a dot is set (dots beyond the field are not). */
function isTouched(mask: Uint8Array, wide: number, high: number, x: number, y: number): boolean {
  for (let n = 0; n < 8; n++) {
    const nx = x + (NEAR_X[n] as number)
    const ny = y + (NEAR_Y[n] as number)

    if (nx >= 0 && ny >= 0 && nx < wide && ny < high && mask[ny * wide + nx] === 1) {
      return true
    }
  }

  return false
}

/** Whether all eight neighbours of a dot are set; `beyond` is the answer for a neighbour outside the field. */
function isSurrounded(mask: Uint8Array, wide: number, high: number, x: number, y: number, beyond: boolean): boolean {
  for (let n = 0; n < 8; n++) {
    const nx = x + (NEAR_X[n] as number)
    const ny = y + (NEAR_Y[n] as number)

    if (nx < 0 || ny < 0 || nx >= wide || ny >= high ? !beyond : mask[ny * wide + nx] !== 1) {
      return false
    }
  }

  return true
}

/** The drawn dots of a front view that ride on its parts, found once per figure and room size. */
type Riders = {
  /** Dots of ink outside the figure's area, as indexes. */
  outside: number[]
  /** Dots of ink well inside it, with the distance to the nearest eye and the part they sit on. */
  inner: { x: number; y: number; far: number; tag: Tag | undefined }[]
  farthest: number
}
const RIDERS = new WeakMap<Art, Map<string, Riders>>()

function ridersOf(room: Room, animal: Animal, art: Art): Riders {
  return remembered(RIDERS, art, `${animal} ${sizeOf(room)}`, () => {
    const { wide, high } = room
    const figure = figureIn(room, art)
    const regions = [...regionsOf(room, animal, art)]
    const eyes = figure.eyes.map(([x, y]): Dot => [x + 0.5, y + 1.5])
    const outside: number[] = []
    const inner: Riders['inner'] = []

    for (let y = 0; y < high; y++) {
      for (let x = 0; x < wide; x++) {
        const i = y * wide + x

        if (figure.ink[i] !== 1) {
          continue
        }

        if (figure.fill[i] !== 1) {
          outside.push(i)
        } else if (isSurrounded(figure.fill, wide, high, x, y, false)) {
          const far = Math.min(99, ...eyes.map(([ex, ey]) => Math.hypot(x - ex, (y - ey) * 1.2)))

          inner.push({ x, y, far, tag: regions.find(([, mask]) => mask[i] === 1)?.[0] })
        }
      }
    }

    return { outside, inner, farthest: Math.max(1, ...inner.map(one => one.far)) }
  })
}

/**
 * The animal part of the way between its model and the front view: 0 is the
 * model, 1 the figure. Every part of the model goes to its own counterpart in
 * the figure: head to head, ear to ear, tail to tail. A part the other side
 * lacks grows out of, or melts into, the part it sits on. The figure's eyes
 * and inner lines ride on their parts: the eyes open first, the lines spread
 * from them, and the model's dark parts thin out meanwhile.
 */
export function melted(room: Room, canvas: Uint8Array, one: Actor, art: Art, part: number) {
  const { wide, high } = room
  const kind = KINDS[one.key as KindKey]
  const { whole, dark, lines } = masksOf(room, one)
  const figure = figureIn(room, art)
  const model = partsOf(room, one)
  const regions = regionsOf(room, one.key as Animal, art)
  const pick = (masks: Map<Tag, Uint8Array>, tag: Tag): Uint8Array | undefined => {
    const parent = PARENT[tag]

    return masks.get(tag) ?? (parent ? pick(masks, parent) : masks.get('body'))
  }
  const got = new Map<Tag, ReturnType<typeof mixed>>()
  const now = new Uint8Array(wide * high)
  const isIn = (mask: Uint8Array, x: number, y: number) => x >= 0 && y >= 0 && x < wide && y < high && mask[y * wide + x] === 1

  for (const tag of new Set([...model.keys(), ...regions.keys()])) {
    const [from, to] = [pick(model, tag), pick(regions, tag)]

    if (from && to) {
      const mix = mixed(room, from, to, part)

      got.set(tag, mix)

      for (let i = 0; i < now.length; i++) {
        if (mix.area[i] === 1) {
          now[i] = 1
        }
      }
    }
  }

  // Cracks between the parts close, where the animal as a whole would cover them.
  // Only the rows from one above the first dot to one below the last can hold a neighbour of a dot.
  const [from, to] = [depthOf(room, whole), depthFor(room, figure.fill)]
  const grown = new Uint8Array(wide * high)
  const [first, last] = [Math.max(0, now.indexOf(1) - wide - 1), Math.min(now.length, now.lastIndexOf(1) + wide + 2)]

  for (let i = first; i < last; i++) {
    grown[i] = now[i] === 1 || isTouched(now, wide, high, i % wide, Math.floor(i / wide)) ? 1 : 0
  }

  for (let i = first; i < last; i++) {
    if (grown[i] === 1 && isSurrounded(grown, wide, high, i % wide, Math.floor(i / wide), true) && (1 - part) * (from[i] as number) + part * (to[i] as number) <= 0) {
      now[i] = 1
    }
  }

  // Near the end nothing rises above the figure any more: one dot there would stand alone in the line above.
  if (part > 0.75) {
    now.fill(0, 0, Math.floor(figure.fill.indexOf(1) / wide) * wide)
  }

  // A single dot on its own is no part of anything.
  for (let i = Math.max(0, now.indexOf(1)); i < now.length; i++) {
    if (now[i] === 1 && !isTouched(now, wide, high, i % wide, Math.floor(i / wide))) {
      now[i] = 0
    }
  }

  lay(room, canvas, now, false)

  // The figure may reach the upper edge of the field; there its top line is drawn as well.
  for (let x = 0; x < wide; x++) {
    if (now[x] === 1) {
      canvas[x] = 1
    }
  }

  ;(kind.over ?? []).forEach(tag => got.has(tag as Tag) && lay(room, canvas, got.get(tag as Tag)!.area, false))

  // A dark head thins out; lines of the model go early.
  const head = got.get('head')

  if (dark.includes(1) && head) {
    const left = (1 - part / 0.45) * 16

    for (let i = 0; i < head.area.length; i++) {
      if (head.area[i] === 1 && (BAYER[Math.floor(i / wide) % 4] as number[])[(i % wide) % 4]! < left) {
        canvas[i] = 1
      }
    }
  }

  if (part < 0.35 && !model.has('crest')) {
    lines.forEach(([a, b]) => stroke(room, canvas, a, b))
  }

  // Where a dot of the figure is by now: it rides on the part it belongs to.
  const tagAt = (x: number, y: number) => [...regions].find(([, mask]) => mask[y * wide + x] === 1)?.[0]
  const riding = (x: number, y: number, tag: Tag | undefined): Dot => {
    const mix = tag ? got.get(tag) : undefined

    return mix ? moved([x, y], mix.goal, mix.box) : [x, y]
  }
  const isDeep = (x: number, y: number) => isIn(now, Math.round(x), Math.round(y)) && isSurrounded(now, wide, high, Math.round(x), Math.round(y), false)
  const eyes = figure.eyes.map(([x, y]): Dot => [x + 0.5, y + 1.5])
  const { outside, inner, farthest } = ridersOf(room, one.key as Animal, art)

  // What sticks out of the figure comes last.
  if (part > 0.75) {
    outside.forEach(i => (canvas[i] = 1))
  }

  for (const { x, y, far, tag } of inner) {
    if (part >= 0.2 + 0.5 * (far / farthest)) {
      const [px, py] = riding(x, y, tag)

      if (isIn(now, Math.round(px), Math.round(py))) {
        dot(room, canvas, px, py)
      }
    }
  }

  // The eyes: two dots by two each, with a little room around them.
  for (const [x, y] of eyes) {
    const [px, py] = riding(x, y, tagAt(Math.floor(x), Math.floor(y)) ?? 'head').map(value => Math.round(value - 0.5)) as Dot

    if (!isDeep(px, py) && !isDeep(px + 1, py + 1)) {
      continue
    }

    for (let dy = -1; dy <= 2; dy++) {
      for (let dx = -1; dx <= 2; dx++) {
        if (isDeep(px + dx, py + dy)) {
          canvas[(py + dy) * wide + px + dx] = dx >= 0 && dx <= 1 && dy >= 0 && dy <= 1 ? 1 : 0
        }
      }
    }
  }
}
