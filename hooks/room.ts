// The room behind the field: a box seen a little from above, with depth. A
// point of it is [x, y, z] in model units; the picture is a mask of dots, one
// byte a dot, `wide` dots across and `high` down.

/** A point, or three radii: [x, y, z]. */
export type Vec = [number, number, number]
/** A dot of the picture: [x, y]. */
export type Dot = [number, number]
/** A part of a model that may carry the name of a region of the front view. */
export type Tagged<T> = T & { tag?: string }
/** An ellipsoid: its center and its three radii. */
export type Ball = Tagged<[center: Vec, radii: Vec]>
/** A line with a width: from, to, the girth at the start and at the end (the same if left out). */
export type Limb = Tagged<[from: Vec, to: Vec, thick: number, thin?: number]>
/** A flat sheet: its corners in order. */
export type Sheet = Tagged<Vec[]>
/** A line from one point to another, drawn as single dots. */
export type Line = [from: Vec, to: Vec]
/** What a model is made of; each list may be left out. */
export type Part = {
  tag?: string
  balls?: Ball[]
  limbs?: Limb[]
  sheets?: Sheet[]
  lines?: Line[]
  lineTag?: string
  dark?: Ball[]
}

/** How a model is turned in the room: the heading, the nose up or down, the bank. */
export type Turn = { yaw: number; pitch: number; roll: number }
/** How an animal holds itself. Which fields matter depends on the model; a field left out counts as 0. */
export type Pose = {
  sit?: number
  lean?: number
  eat?: number
  tuck?: number
  dip?: number
  gait?: number
  air?: number
  inner?: number
  outer?: number
  fold?: number
  legs?: number
  flare?: number
  level?: number
  pitch?: number
  /** For a thing that is eaten: how much of it is left, 1 to 0. */
  left?: number
}
/** The room behind a field of `cols` by `rows` characters, measured in dots. */
export type Room = {
  cols: number
  rows: number
  wide: number
  high: number
  half: number
  reach: number
  rise: number
  deep: number
}
/** Where a model stands on the field: the dot of its origin, its scale, and how it is turned. */
export type Place = { x: number; y: number; s: number } & Turn
/** The way a turned model looks at the viewer: the turn of a point and the three axes after it. */
export type Facing = { turn: (point: Vec) => Vec; axes: [Vec, Vec, Vec] }
/** A place with its facing. */
export type Placed = Place & Facing
/** One animal or thing at one moment, in the room. */
export type Actor = {
  key: string
  /** [left -1 to right 1, floor 0 to ceiling 1, front 0 to back 1] */
  spot: Vec
  turn: Turn
  /** How far along its track it is, in dots. */
  far: number
  place: Place
  pose: Pose
  deep: number
  /** [across, down, radius] of the shadow on the floor, when it is off the ground. */
  shadow: Vec | undefined
  tail: Dot | undefined
  /** How far the picture has melted into the front view, 0 to 1; set only on the frames of leaving and arriving. */
  melt?: number
}

const TILT = 0.36
const COS = Math.cos(TILT)
const SIN = Math.sin(TILT)

/** The middle of a front view, in cells from its left edge. */
export const MIDDLE = 4.25
/** The heading of a model that faces the viewer. */
export const FRONT = Math.PI / 2
/** A model that stands square. */
export const STILL: Turn = { yaw: 0, pitch: 0, roll: 0 }
/** The phase of each leg in a trot. */
export const TROT = [0, Math.PI, Math.PI, 0]
/** The phase of each leg in a gallop. */
export const GALLOP = [0, 0.5, 2.4, 2.9]

/** `value`, held between `low` and `high`. */
export const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value))
/** `part` of the way from `from` to `to`. */
export const blend = (from: number, to: number, part: number) => from + (to - from) * part
/** The sum of two points. */
export const plus = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
/** A point moved along x. */
export const shifted = (point: Vec, dx: number): Vec => [point[0] + dx, point[1], point[2]]
/** `part` of the way from one point to another. */
export const between = <T extends readonly number[]>(a: T, b: T, part: number): T =>
  a.map((value, axis) => blend(value, b[axis] ?? 0, part)) as unknown as T
/** The shortest turn from one heading to another. */
export const around = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from))
/** `part` of the way from one heading to another, the short way round. */
export const swung = (from: number, to: number, part: number) => from + around(from, to) * part
/** Gives a part of a model the name of a region of the front view. */
export const as = <T extends object>(tag: string, piece: T): T & { tag: string } => Object.assign(piece, { tag })
/** The name of a part on one side: `<` for the left, `>` for the right. */
export const sided = (name: string, side: number) => name + (side > 0 ? '<' : '>')
/** Limbs end to end through points, each with the girth at its two ends. */
export const chain = (points: Vec[], girth: number[]): Limb[] =>
  points.slice(1).map((point, i) => [points[i] as Vec, point, girth[i] as number, girth[i + 1] as number])

/** Tips a point of the head about a pivot, in the plane of nose and back. */
export const nod = ([x, y, z]: Vec, [px, py]: Dot, angle: number): Vec => {
  const [c, s] = [Math.cos(angle), Math.sin(angle)]

  return [px + (x - px) * c - (y - py) * s, py + (x - px) * s + (y - py) * c, z]
}

/** The room behind a field of `cols` by `rows` characters, measured in dots. */
export function roomOf(cols: number, rows: number): Room {
  const wide = cols * 2
  const high = rows * 4

  return {
    cols,
    rows,
    wide,
    high,
    half: wide / 2,
    reach: wide / 2 - 4,
    rise: Math.round(high * 0.2),
    deep: clamp(wide * 0.6, 28, 48),
  }
}

/** The dot across for a point `x` of the room at depth `z`. */
export const xAt = (room: Room, x: number, z: number) => room.half + (x * room.reach) / (1 + 0.6 * z)
/** The dot down of the floor at depth `z`. */
export const floorAt = (room: Room, z: number) => room.high - 1 - room.rise * Math.max(0, z)

/** How a model stands in the room: its nose along the yaw, lifted by the pitch, banked by the roll, seen a little from above. */
export function facing(yaw: number, pitch: number, roll: number): Facing {
  const [cy, sy, cp, sp, cr, sr] = [yaw, pitch, roll].flatMap(angle => [Math.cos(angle), Math.sin(angle)]) as [
    number,
    number,
    number,
    number,
    number,
    number,
  ]
  const turn = ([x, y, z]: Vec): Vec => {
    const y1 = y * cr - z * sr
    const z1 = y * sr + z * cr
    const x2 = x * cp - y1 * sp
    const y2 = x * sp + y1 * cp
    const wx = x2 * cy - z1 * sy
    const wz = -x2 * sy - z1 * cy

    return [wx, y2 * COS + wz * SIN, -y2 * SIN + wz * COS]
  }

  return { turn, axes: [turn([1, 0, 0]), turn([0, 1, 0]), turn([0, 0, 1])] }
}

/** The dot where a point of a model lands. */
export const shown = (place: Placed, point: Vec): Dot => {
  const seen = place.turn(point)

  return [place.x + place.s * seen[0], place.y - place.s * seen[1]]
}

// --- drawing into a mask of the room's size ------------------------------

/** A line with a width, from one dot to another. */
export function pill(room: Room, mask: Uint8Array, [ax, ay]: Dot, [bx, by]: Dot, ra: number, rb: number) {
  const reach = Math.max(ra, rb) + 1
  const dx = bx - ax
  const dy = by - ay
  const length = dx * dx + dy * dy

  for (let py = Math.max(0, Math.floor(Math.min(ay, by) - reach)); py <= Math.min(room.high - 1, Math.ceil(Math.max(ay, by) + reach)); py++) {
    for (let px = Math.max(0, Math.floor(Math.min(ax, bx) - reach)); px <= Math.min(room.wide - 1, Math.ceil(Math.max(ax, bx) + reach)); px++) {
      const part = length === 0 ? 0 : clamp(((px - ax) * dx + (py - ay) * dy) / length, 0, 1)
      const radius = ra + (rb - ra) * part
      const ex = px - (ax + dx * part)
      const ey = py - (ay + dy * part)

      if (ex * ex + ey * ey <= radius * radius) {
        mask[py * room.wide + px] = 1
      }
    }
  }
}

/** A ball, or an egg with three radii, as it looks from the viewer's side. */
export function ball(room: Room, mask: Uint8Array, place: Placed, center: Vec, radii: Vec) {
  const [cx, cy] = shown(place, center)
  const reach = Math.max(...radii) * place.s + 1

  for (let py = Math.max(0, Math.floor(cy - reach)); py <= Math.min(room.high - 1, Math.ceil(cy + reach)); py++) {
    for (let px = Math.max(0, Math.floor(cx - reach)); px <= Math.min(room.wide - 1, Math.ceil(cx + reach)); px++) {
      const ux = (px - cx) / place.s
      const uy = (cy - py) / place.s
      let aa = 0
      let ab = 0
      let bb = 0

      for (const axis of [0, 1, 2] as const) {
        const [ax, ay, az] = place.axes[axis]
        const a = (ax * ux + ay * uy) / radii[axis]
        const b = az / radii[axis]

        aa += a * a
        ab += a * b
        bb += b * b
      }

      if (aa - (ab * ab) / bb <= 1) {
        mask[py * room.wide + px] = 1
      }
    }
  }

  pill(room, mask, [cx, cy], [cx, cy], 0.5, 0.5)
}

/** A limb: a line with a girth at each end, scaled with the model. */
export const limb = (room: Room, mask: Uint8Array, place: Placed, [from, to, thick, thin = thick]: Limb) =>
  pill(room, mask, shown(place, from), shown(place, to), Math.max(0.6, thick * place.s), Math.max(0.6, thin * place.s))

/** A flat sheet. Seen from its edge it is still a line. */
export function sheet(room: Room, mask: Uint8Array, place: Placed, points: Vec[], edge: number) {
  const flat = points.map(point => shown(place, point))
  const xs = flat.map(point => point[0])
  const ys = flat.map(point => point[1])

  for (let py = Math.max(0, Math.floor(Math.min(...ys))); py <= Math.min(room.high - 1, Math.ceil(Math.max(...ys))); py++) {
    for (let px = Math.max(0, Math.floor(Math.min(...xs))); px <= Math.min(room.wide - 1, Math.ceil(Math.max(...xs))); px++) {
      let isInside = false

      for (let i = 0, j = flat.length - 1; i < flat.length; j = i++) {
        const [xi, yi] = flat[i] as Dot
        const [xj, yj] = flat[j] as Dot

        if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) {
          isInside = !isInside
        }
      }

      if (isInside) {
        mask[py * room.wide + px] = 1
      }
    }
  }

  flat.forEach((point, i) => pill(room, mask, point, flat[(i + 1) % flat.length] as Dot, edge, edge))
}

/** Puts a part over what is drawn: it hides what lies behind it, and shows its rim, or all of it. */
export function lay(room: Room, canvas: Uint8Array, mask: Uint8Array, isSolid: boolean) {
  const { wide, high } = room
  const isIn = (x: number, y: number) => x < 0 || y < 0 || x >= wide || y >= high || mask[y * wide + x] === 1

  for (let y = 0; y < high; y++) {
    for (let x = 0; x < wide; x++) {
      if (mask[y * wide + x] === 1) {
        canvas[y * wide + x] = isSolid || !(isIn(x - 1, y) && isIn(x + 1, y) && isIn(x, y - 1) && isIn(x, y + 1)) ? 1 : 0
      }
    }
  }
}

/** One dot, if it lies in the room. */
export const dot = (room: Room, canvas: Uint8Array, x: number, y: number) => {
  const [px, py] = [Math.round(x), Math.round(y)]

  if (px >= 0 && py >= 0 && px < room.wide && py < room.high) {
    canvas[py * room.wide + px] = 1
  }
}

/** A line of single dots, or of every second or third one. */
export function stroke(room: Room, canvas: Uint8Array, [ax, ay]: Dot, [bx, by]: Dot, every = 1) {
  const count = Math.max(1, Math.round(Math.max(Math.abs(bx - ax), Math.abs(by - ay))))

  for (let i = 0; i <= count; i += every) {
    dot(room, canvas, blend(ax, bx, i / count), blend(ay, by, i / count))
  }
}

/** The floor of the room: its back edge and the two edges that run to the front corners. */
export function floorOf(room: Room, canvas: Uint8Array) {
  const back = floorAt(room, 1)
  const left = xAt(room, -1, 1) - 3
  const right = xAt(room, 1, 1) + 3

  stroke(room, canvas, [left, back], [right, back], 3)
  stroke(room, canvas, [0, room.high - 1], [left, back], 2)
  stroke(room, canvas, [room.wide - 1, room.high - 1], [right, back], 2)
}
