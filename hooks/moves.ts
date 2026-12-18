import { SEAT } from './figures'
import type { Animal } from './figures'
import { KINDS, descent, home } from './models'
import type { Cast, Kind, KindKey } from './models'
import { FRONT, MIDDLE, STILL, around, between, blend, clamp, facing, floorAt, shown, swung, xAt } from './room'
import type { Actor, Pose, Room, Turn, Vec } from './room'

export type { Actor, Cast, Kind, KindKey, Pose, Turn }

/** One picture of a round or a meal: who stands where. A step with `isSitting` shows the front view at its tick `at`. */
export type Step = { isSitting?: true; at?: number; actors: Actor[] }
/** A curve through the room: the point at a distance along it, its length, and the map of a point to dots. */
export type Track = { at: (far: number) => Vec; total: number; world: (point: Vec) => Vec }
/** An animal that moves along a track: its frame at a distance, how long the track is, its first heading and its speed. */
export type Mover = { frameAt: (far: number) => Actor; total: number; first: number; speed: number | undefined }
/** How a mover starts and ends: it may lift off or walk away, and land, strike or walk in; a winged walker may start in the air. */
export type Way = { starts?: 'walk' | 'lift'; ends?: 'walk' | 'land' | 'strike'; startYaw?: number; startAir?: number }

/** One animal or thing in one room: how large it is in front, and where its seat is. */
export function castOf(key: KindKey, room: Room): Cast {
  const kind = KINDS[key]
  const near = kind.isThing ? kind.near : Math.min(kind.near, (1.15 * room.wide) / (kind.span ?? 1), room.high / (kind.tall ?? 1))
  const depthFor = (size: number) => Math.min(0, (near / size - 1) / 0.8)
  const seatZ = depthFor(kind.seat)
  const seat: Vec = [(((SEAT + (kind.mid ?? MIDDLE)) * 2 - room.half) * (1 + 0.6 * seatZ)) / room.reach, 0, seatZ]
  // Where it stands once it is up: the same place on the field, a little further off,
  // so that it is not as large on its feet as it is on its seat.
  const riseZ = depthFor(Math.min(kind.seat, kind.stand ?? kind.seat))
  const rise: Vec = [(seat[0] * (1 + 0.6 * riseZ)) / (1 + 0.6 * seatZ), 0, riseZ]

  return { key, kind, near, seat, rise }
}

/** A curve through points of the room, measured in dots. */
export function trackOf(room: Room, points: Vec[], depth = 1): Track {
  const world = ([x, y, z]: Vec): Vec => [x * room.reach, y * room.high * 0.8, z * room.deep]
  const curve: Vec[] = []

  for (let i = 0; i + 1 < points.length; i++) {
    const [p0, p1, p2, p3] = [points[Math.max(0, i - 1)], points[i], points[i + 1], points[Math.min(points.length - 1, i + 2)]] as [Vec, Vec, Vec, Vec]

    for (let k = 0; k < 24; k++) {
      const t = k / 24

      curve.push(
        ([0, 1, 2] as const).map(
          axis =>
            0.5 *
            (2 * p1[axis] +
              (p2[axis] - p0[axis]) * t +
              (2 * p0[axis] - 5 * p1[axis] + 4 * p2[axis] - p3[axis]) * t * t +
              (3 * p1[axis] - p0[axis] - 3 * p2[axis] + p3[axis]) * t * t * t),
        ) as Vec,
      )
    }
  }

  curve.push(points[points.length - 1] as Vec)

  const kept = curve.map(([x, y, z]): Vec => [x, Math.max(0, y), z > 0 ? Math.min(z, 1.05) * depth : z])
  const marks = [0]

  for (let i = 1; i < kept.length; i++) {
    const [a, b] = [world(kept[i - 1] as Vec), world(kept[i] as Vec)]

    marks.push((marks[i - 1] as number) + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]))
  }

  const total = marks[marks.length - 1] as number
  const at = (far: number): Vec => {
    const way = clamp(far, 0, total)
    let i = 1

    while (i < marks.length - 1 && (marks[i] as number) < way) {
      i += 1
    }

    const span = (marks[i] as number) - (marks[i - 1] as number)

    return between(kept[i - 1] as Vec, kept[i] as Vec, span === 0 ? 0 : (way - (marks[i - 1] as number)) / span)
  }

  return { at, total, world }
}

/** One animal at one moment: where it is on the field, how it is turned and how it holds itself. */
export function frame(cast: Cast, room: Room, spot: Vec, turn: Turn, pose: Pose, weight = 0, hop = 0, far = 0): Actor {
  const { kind, near } = cast
  const s = near / (1 + 0.8 * spot[2])
  const floor = floorAt(room, spot[2])
  const stand = blend(kind.ground, kind.sitGround, weight) - (pose.eat ?? 0) * (kind.eat?.drop ?? 0)
  const low = floor - s * stand
  const top = room.high * 0.08 * Math.max(0, spot[2]) + s * kind.headroom
  const place = { x: xAt(room, spot[0], spot[2]), y: low - spot[1] * (low - top) - hop * s, s, ...turn }

  return {
    key: cast.key,
    spot,
    turn,
    far,
    place,
    pose: { ...pose, pitch: turn.pitch },
    deep: spot[2],
    shadow: spot[1] > 0.08 ? [place.x, floor, kind.shade * s] : undefined,
    tail: kind.plume && kind.plumeAt ? shown({ ...place, ...facing(turn.yaw, turn.pitch, turn.roll) }, kind.plumeAt) : undefined,
  }
}

/** The same animal, held as it is, with a pose and a turn changed. */
export const posed = (cast: Cast, room: Room, one: Actor, pose: Pose, turn: Partial<Turn>, weight: number): Actor =>
  frame(cast, room, one.spot, { ...one.turn, ...turn }, { ...one.pose, ...pose }, weight, 0, one.far)

/** The same animal, a hair further back, so that it is drawn first. */
export const behind = (one: Actor): Actor => ({ ...one, deep: one.deep + 0.01 })

/** A bird on its seat: `part` is 1 folded, 0 ready to spread its wings. */
export const perched = (part: number): Pose => ({ inner: blend(0.8, -0.3, part), outer: blend(0.5, -0.3, part), fold: part, legs: 1, flare: 0, level: 1 })

/** An animal on four legs, `part` of the way from standing to sitting; `air` is how far it is in the air. */
export const settled = (kind: Kind, part: number, air = 0): Pose => ({
  sit: part,
  lean: part * kind.sitPitch,
  eat: 0,
  dip: part * (kind.sitDip ?? 0),
  gait: 0,
  air,
  tuck: 0,
  inner: blend(1.0, 0.5, air),
  outer: blend(-1.7, 0.35, air),
})

/**
 * Moves an animal along a track, one call a step. It may start by lifting
 * off where it stands, and end by landing (it turns to the viewer, rears up
 * and brakes) or by striking (the same, but it keeps its heading).
 */
export function moverOf(cast: Cast, room: Room, track: Track, { starts = 'walk', ends = 'walk', startYaw = FRONT, startAir = 0 }: Way = {}): Mover {
  const { kind } = cast
  const { at, total, world } = track
  const [from, onward] = [world(at(0)), world(at(4))]
  const first = Math.atan2(-(onward[2] - from[2]), onward[0] - from[0])
  let yaw = starts === 'lift' ? startYaw : first
  let roll = 0
  let beat = 2
  let swing = kind.swing ?? 0
  let lift = 0.1
  let air = startAir
  let gait = 0

  const frameAt = (far: number): Actor => {
    const spot = at(far)
    const [a, b] = [world(at(far - 2)), world(at(far + 2))]
    const v = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as Vec
    const flat = Math.hypot(v[0], v[2])
    const before = yaw

    if (flat > 0.3) {
      yaw = Math.atan2(-v[2], v[0])
    }

    const climb = v[1] / Math.max(1, Math.hypot(flat, v[1]))
    const steep = clamp(Math.atan2(v[1], Math.max(flat, 0.01)) * 0.7, -0.55, 0.55)
    const launch = starts === 'lift' ? 1 - clamp(far / 14, 0, 1) : 0
    const flare = ends === 'walk' ? 0 : 1 - clamp((total - far) / 18, 0, 1)
    const weight = Math.max(launch, flare)
    const toward = launch >= flare ? startYaw : ends === 'strike' ? yaw : FRONT
    const isGliding = climb < -0.12 && flare < 0.3

    roll = blend(roll, clamp(around(before, yaw) * 1.8, -0.45, 0.45), 0.5)
    swing = blend(swing, isGliding ? 0.06 : kind.swing ?? 0, 0.4)
    lift = blend(lift, isGliding ? 0.24 : 0.1, 0.4)
    beat += Math.min(1.3, (kind.beat ?? 0) * (1 + Math.max(0, climb) + 0.8 * weight))
    gait += kind.pace ?? 0

    if (kind.flies) {
      const reach = blend(blend(swing, 0.95, launch), 0.3, flare)

      return frame(
        cast,
        room,
        spot,
        { yaw: swung(yaw, toward, weight * weight), pitch: blend(steep, kind.sitPitch, weight), roll: roll * (1 - weight) },
        {
          inner: blend(lift, 0.5, flare) + reach * Math.sin(beat),
          outer: 0.05 + 0.3 * flare + 1.15 * reach * Math.sin(beat - 0.9),
          fold: 0,
          legs: weight,
          flare,
          level: weight,
        },
        weight,
        0,
        far,
      )
    }

    air = kind.hasWings ? blend(air, spot[1] > 0.03 || flare > 0 ? 1 : 0, 0.4) : 0

    const flap = blend(swing, 0.3, flare)
    const pose: Pose = {
      sit: 0,
      lean: 0,
      eat: 0,
      dip: 0,
      gait,
      air,
      tuck: air * (1 - flare),
      inner: blend(1.0 + 0.07 * Math.sin(gait), blend(lift, 0.5, flare) + flap * Math.sin(beat), air),
      outer: blend(-1.7, 0.05 + 0.3 * flare + 1.15 * flap * Math.sin(beat - 0.9), air),
    }
    const turn: Turn = {
      yaw: swung(yaw, FRONT, flare * flare),
      pitch: blend(air * steep + (1 - air) * (kind.rock ?? 0) * Math.sin(gait), 0.45, flare),
      roll: air * roll * (1 - flare),
    }

    return frame(cast, room, spot, turn, pose, 0, (1 - air) * (kind.bounce ?? 0) * Math.abs(Math.sin(gait)), far)
  }

  return { frameAt, total, first, speed: kind.speed }
}

/** The whole track, slow at both ends. */
export function ride(mover: Mover): Actor[] {
  const frames: Actor[] = []

  for (let far = 0, isLast = false; !isLast; ) {
    isLast = far >= mover.total
    frames.push(mover.frameAt(far))
    far += (mover.speed as number) * clamp(0.35 + (0.65 * Math.min(far, mover.total - far)) / 10, 0.35, 1)
  }

  return frames
}

// How far the picture has melted into the front view, frame by frame, while the animal settles on its seat.
const MELT = [0.14, 0.3, 0.48, 0.66, 0.84]

/**
 * Leaving the seat: the front view melts into the seated model, which is
 * already stirring by the end of it; then birds unfold their wings, the
 * others get up and turn the way they will go.
 */
export function leaving(cast: Cast, room: Room, first: number): Actor[] {
  const { kind, seat, rise } = cast
  const parts = kind.flies ? [1, 1, 1, 1, 0.85, 0.66, 0.33, 0] : [1, 1, 1, 1, 0.9, 0.75, 0.5, 0.25]

  return parts.map((part, n) => ({
    ...(kind.flies
      ? frame(cast, room, between(rise, seat, part), { yaw: FRONT, pitch: kind.sitPitch, roll: 0 }, perched(part), 1)
      : frame(cast, room, between(rise, seat, part), { yaw: swung(first, FRONT, part), pitch: part * kind.sitPitch, roll: 0 }, settled(kind, part), part)),
    melt: MELT[MELT.length - 1 - n] ?? 0,
  }))
}

/**
 * Taking the seat: birds fold their wings, the others turn to the viewer
 * and sit down. The melting into the front view starts while they still
 * settle, and takes the last five frames.
 */
export function arriving(cast: Cast, room: Room, last: Actor): Actor[] {
  const { kind, seat, rise } = cast
  const parts = kind.flies ? [0.33, 0.66, 0.85, 1, 1, 1, 1] : [0.25, 0.5, 0.75, 0.9, 1, 1, 1, 1]
  const isFromAir = (last.pose.air ?? 0) > 0.5

  return parts.map((part, n) => ({
    ...(kind.flies
      ? frame(cast, room, between(rise, seat, part), { yaw: FRONT, pitch: kind.sitPitch, roll: 0 }, perched(part), 1)
      : frame(
          cast,
          room,
          between(rise, seat, part),
          { yaw: swung(last.turn.yaw, FRONT, part), pitch: blend(last.turn.pitch, kind.sitPitch, part), roll: 0 },
          settled(kind, part, isFromAir ? 1 - part : 0),
          part,
        )),
    melt: MELT[n - (parts.length - MELT.length)] ?? 0,
  }))
}

/** `count` steps of the animal sitting, from tick `from`; `also` adds what else stands on the field. */
const resting = (count: number, also: (n: number) => Actor[] = () => [], from = 0): Step[] =>
  Array.from({ length: count }, (_, n) => ({ isSitting: true, at: from + n, actors: also(n) }))
const solo = (frames: Actor[]): Step[] => frames.map(one => ({ actors: [one] }))

/** One round in the room: the animal sits, leaves its seat, follows its path and takes its seat again. */
export function roundIn(animal: Animal, room: Room, rest = 12): Step[] {
  const cast = castOf(animal, room)
  const { kind, rise: seat } = cast
  const track = trackOf(room, [seat, ...(kind.path?.(seat) ?? []), seat], kind.depth)
  const mover = moverOf(cast, room, track, { starts: kind.flies ? 'lift' : 'walk', ends: kind.flies || kind.hasWings ? 'land' : 'walk' })
  const stops = (kind.pauses ?? []).map(part => part * track.total)
  const way: Actor[] = []

  for (const one of ride(mover)) {
    way.push(one)

    if (stops.length > 0 && one.far >= (stops[0] as number)) {
      stops.shift()

      // It stops, sits up and sniffs.
      for (const up of [0.5, 1, 1, 1, 1, 1, 0.5]) {
        way.push(posed(cast, room, one, { sit: up, lean: up * kind.sitPitch }, { pitch: up * kind.sitPitch, roll: 0 }, up))
      }
    }
  }

  // The rest shows the figure as it is, its one idle change, and as it is again.
  return [...resting(rest, undefined, 8), ...solo([...leaving(cast, room, mover.first), ...way, ...arriving(cast, room, way[way.length - 1] as Actor)])]
}

// --- the way back ----------------------------------------------------------

/** The most pictures a way back takes, its settling on the seat included. */
const BACK_MOST = 40
/** The widest curve an animal turns in for home, in dots. */
const BACK_CURVE = 4
/** Nearer to its seat than this many dots, an animal has no way to go: it only sits down. */
const BACK_NEAR = 3

/** How far an animal has got on with sitting down: how much it has settled, then how far it has melted. */
const settledness = (one: Actor) => (one.pose.sit ?? one.pose.fold ?? 0) + (one.melt ?? 0)

/**
 * An animal on four legs, partly sat down, as it stood before: the heading and the nose it turns to the
 * viewer from, and whether it came from the air. Taking its seat from there, it settles on as it would have.
 */
function unsettled(kind: Kind, one: Actor): Actor {
  const part = one.pose.sit ?? 0

  if (kind.flies || part <= 0 || part >= 1) {
    return one
  }

  const yaw = FRONT + around(FRONT, one.turn.yaw) / (1 - part)
  const pitch = kind.sitPitch + (one.turn.pitch - kind.sitPitch) / (1 - part)

  return { ...one, turn: { ...one.turn, yaw, pitch }, pose: { ...one.pose, air: (one.pose.air ?? 0) > 0 ? 1 : 0 } }
}

/**
 * The points of a curve on which an animal at `spot`, heading `yaw`, turns until it faces `goal`:
 * an eighth of a circle or less from one point to the next, at its height. The curve is the
 * narrower the nearer the animal is to its seat, so that a short way stays short.
 */
function turning(room: Room, spot: Vec, yaw: number, goal: Vec, seat: Vec): Vec[] {
  const dots = (point: Vec): [number, number] => [point[0] * room.reach, point[2] * room.deep]
  const [[x, z], [gx, gz], [sx, sz]] = [dots(spot), dots(goal), dots(seat)]
  const radius = Math.min(BACK_CURVE, Math.hypot(sx - x, sz - z) / 2)
  const swing = around(yaw, Math.atan2(-(gz - z), gx - x))
  const side = Math.sign(swing) || 1
  const count = Math.max(1, Math.ceil(Math.abs(swing) / (Math.PI / 4)))

  // Along a circle of `radius` that leaves `spot` at the heading `yaw` (across is cos, deep is -sin).
  return Array.from({ length: count }, (_, n): Vec => {
    const heading = yaw + (swing * (n + 1)) / count

    return [
      (x + side * radius * (Math.sin(heading) - Math.sin(yaw))) / room.reach,
      spot[1],
      (z + side * radius * (Math.cos(heading) - Math.cos(yaw))) / room.deep,
    ]
  })
}

/**
 * From where the animal is at `step` of a round straight back to its seat, ending as a round ends.
 * At most BACK_MOST steps; none for a step it sits in.
 */
export function backIn(animal: Animal, room: Room, step: Step): Step[] {
  const one = step.actors[0]

  // Seated, it has no way back.
  if (step.isSitting || !one) {
    return []
  }

  const cast = castOf(animal, room)
  const { kind, rise: seat } = cast

  // Getting up or sitting down: it only settles, from as far as it has got, and never melts back.
  if (one.melt !== undefined) {
    const settling = arriving(cast, room, unsettled(kind, one))
    const rest = settling.filter(next => settledness(next) > settledness(one) + 1e-9)

    return solo(rest.length > 0 ? rest : settling.slice(-1))
  }

  const { spot, turn } = one
  // A track measures in dots; one of a single point is enough to measure how far the seat is.
  const [here, there] = [spot, seat].map(trackOf(room, [spot]).world) as [Vec, Vec]

  // Hardly off its seat: it turns where it is and sits down again.
  if (Math.hypot(there[0] - here[0], there[1] - here[1], there[2] - here[2]) < BACK_NEAR) {
    return solo(arriving(cast, room, one))
  }

  const isUp = spot[1] > 0.03
  // From behind, the last stretch is the round's own: towards the viewer, and down for an animal in the air.
  const [last] = (kind.flies || isUp ? descent(seat) : home(seat)).slice(-1) as [Vec]
  const approach: Vec = [last[0], last[1], last[2] * (kind.depth ?? 1)]
  const isBehind = spot[2] > approach[2] + 0.1
  const goal = isBehind ? approach : seat
  const bend = turning(room, spot, turn.yaw, goal, seat)
  const track = trackOf(room, [spot, ...bend, between(bend[bend.length - 1] as Vec, goal, 0.5), ...(isBehind ? [approach] : []), seat])
  // A runner sets off the way it faces, and a winged one in the air stays in the air. A bird in full
  // flight takes the heading of the track, which starts the way it flies; one with its legs still
  // down, lifting off or landing, keeps them down and turns from the way it faces.
  const how: Way = {
    starts: kind.flies && (one.pose.legs ?? 0) < 0.5 ? 'walk' : 'lift',
    startYaw: turn.yaw,
    startAir: one.pose.air ?? 0,
    ends: kind.flies || kind.hasWings ? 'land' : 'walk',
  }
  let way = ride(moverOf(cast, room, track, how))

  // A long way is gone the faster, so that with the eight pictures of taking its seat (seven for a
  // bird) it stays within BACK_MOST. A mover remembers how it was turned, so each try needs a new one.
  for (let faster = 1.1; way.length > BACK_MOST - 8; faster *= 1.1) {
    const mover = moverOf(cast, room, track, how)

    way = ride({ ...mover, speed: (mover.speed as number) * faster })
  }

  return solo([...way, ...arriving(cast, room, way[way.length - 1] as Actor)])
}

// --- meals -----------------------------------------------------------------

/** A dish is put down; the animal walks to it, eats and goes back to its seat. */
function served(cast: Cast, room: Room, dishKey: KindKey, leftAt: (part: number) => number): Step[] {
  const { kind, rise: seat } = cast
  const dish = castOf(dishKey, room)
  const where: Vec = [Math.min(0.72, seat[0] + 0.62), 0, 0.085]
  const s = cast.near / (1 + 0.8 * 0.1)
  const stand: Vec = [where[0] - ((kind.eat?.reach ?? 0) * s * 1.06) / room.reach, 0, 0.1]
  const food = (left: number) => frame(dish, room, where, STILL, { left })
  const going = moverOf(cast, room, trackOf(room, [seat, [(seat[0] + stand[0]) / 2, 0, 0.04], stand]))
  const out = ride(going)
  const last = out[out.length - 1] as Actor
  const turns = [0.5, 1].map(part => posed(cast, room, last, {}, { yaw: swung(last.turn.yaw, 0, part) }, 0))
  const bites = 20
  const meal = Array.from({ length: bites }, (_, n): Step => {
    const part = Math.min(1, (n + 1) / 3, (bites - n) / 3)
    const eater = kind.eat?.sits
      ? frame(cast, room, stand, { yaw: 0, pitch: part * kind.sitPitch, roll: 0 }, { ...settled(kind, part), dip: part * (0.25 + 0.2 * Math.sin(n * 2)) }, part)
      : frame(cast, room, stand, { yaw: 0, pitch: -(kind.eat?.pitch ?? 0) * part, roll: 0 }, { ...settled(kind, 0), eat: part, dip: part * 0.12 * Math.sin(n * 1.7), gait: n }, 0)

    return { actors: [eater, food(leftAt(n / (bites - 1)))] }
  })
  const back = ride(moverOf(cast, room, trackOf(room, [stand, [stand[0] + 0.15, 0, 0.4], ...home(seat), seat])))

  return [
    ...resting(4, () => [food(1)]),
    ...[...leaving(cast, room, going.first), ...out, ...turns].map((one): Step => ({ actors: [one, food(1)] })),
    ...meal,
    ...[...back, ...arriving(cast, room, back[back.length - 1] as Actor)].map((one): Step => ({ actors: [one, food(0)] })),
  ]
}

/** A mouse runs across the floor; the bird lifts off, circles, stoops on it, tears it and flies home. */
function hunted(cast: Cast, room: Room): Step[] {
  const { rise: seat } = cast
  const prey = castOf('maus', room)
  const kill = castOf('happen', room)
  const spot: Vec = [0.15, 0, 0.3]
  const run = trackOf(room, [[0.95, 0, 0.75], [0.4, 0, 0.9], [-0.5, 0, 0.7], [-0.6, 0, 0.4], spot])
  const out = trackOf(room, [
    seat, [seat[0], 0.45, seat[2] * 0.5], [seat[0] + 0.3, 0.7, 0.2], [0.7, 0.85, 0.6],
    [0.3, 0.9, 0.95], [-0.45, 0.8, 0.75], [-0.3, 0.55, 0.5], spot,
  ])
  const flight = [...leaving(cast, room, 0), ...ride(moverOf(cast, room, out, { starts: 'lift', ends: 'strike' }))]
  const runner = moverOf(prey, room, run)
  const chase = flight.map((one, i): Step => ({ actors: [one, behind(runner.frameAt((run.total * i) / (flight.length - 1)))] }))
  const down = flight[flight.length - 1] as Actor
  const meal = Array.from({ length: 18 }, (_, n): Step => ({
    actors: [
      frame(
        cast,
        room,
        spot,
        { yaw: down.turn.yaw, pitch: -0.33 + 0.42 * Math.sin(n * 1.4), roll: 0 },
        { inner: -0.3, outer: -0.3, fold: 0.85, legs: 1, flare: 0, level: 0 },
        1,
      ),
      frame(kill, room, [spot[0] + 0.1, 0, spot[2] - 0.03], STILL, { left: clamp(1 - n / 14, 0, 1) }),
    ],
  }))
  const back = ride(
    moverOf(cast, room, trackOf(room, [spot, [spot[0] + 0.1, 0.45, spot[2] + 0.1], [0.7, 0.75, 0.7], ...descent(seat), seat]), {
      starts: 'lift',
      startYaw: down.turn.yaw,
      ends: 'land',
    }),
  )

  return [...resting(3), ...chase, ...meal, ...solo([...back, ...arriving(cast, room, back[back.length - 1] as Actor)])]
}

/** A sheep grazes; the dragon gets up, the sheep runs, the dragon catches it, eats it and flies home. */
function chased(cast: Cast, room: Room): Step[] {
  const { kind, rise: seat } = cast
  const sheep = castOf('schaf', room)
  const kill = castOf('happen', room)
  const loop: Vec[] = [[0.7, 0, 0.6], [0.2, 0, 0.8], [-0.5, 0, 0.7], [-0.8, 0, 0.35], [-0.25, 0, 0.12], [0.5, 0, 0.2]]
  const flee = trackOf(room, loop)
  const hunt = trackOf(room, [seat, [seat[0] + 0.35, 0, 0.05], [0.45, 0, 0.25], ...loop])
  const going = moverOf(cast, room, hunt)
  const run = [...leaving(cast, room, going.first), ...ride(going)]
  const alert = Math.max(0, hunt.total - flee.total - 30)
  const runner = moverOf(sheep, room, flee)
  const grazing = (n: number) =>
    frame(sheep, room, flee.at(0), { yaw: runner.first, pitch: -(sheep.kind.eat?.pitch ?? 0), roll: 0 }, { ...settled(sheep.kind, 0), eat: 1, dip: 0.12 * Math.sin(n * 1.3) }, 0)
  const chase = run.map((one, n): Step => ({
    actors: [one, one.far <= alert ? grazing(n) : runner.frameAt((flee.total * (one.far - alert)) / (hunt.total - alert))],
  }))
  const caught = run[run.length - 1] as Actor
  const s = cast.near / (1 + 0.8 * caught.spot[2])
  const ahead: Vec = [caught.spot[0] + ((kind.eat?.reach ?? 0) * s * Math.cos(caught.turn.yaw)) / room.reach, 0, caught.spot[2] - 0.02]
  const meal = Array.from({ length: 18 }, (_, n): Step => {
    const part = Math.min(1, (n + 1) / 3, (18 - n) / 3)

    return {
      actors: [
        frame(
          cast,
          room,
          caught.spot,
          { yaw: caught.turn.yaw, pitch: -(kind.eat?.pitch ?? 0) * part, roll: 0 },
          { ...settled(kind, 0), eat: part, dip: part * 0.14 * Math.sin(n * 1.6), gait: n },
          0,
        ),
        frame(kill, room, ahead, STILL, { left: clamp(1.4 - n / 11, 0, 1.4) }),
      ],
    }
  })
  const back = ride(
    moverOf(cast, room, trackOf(room, [caught.spot, [0.8, 0.35, 0.4], [0.6, 0.8, 0.75], [0.0, 0.9, 0.8], ...descent(seat), seat]), { ends: 'land' }),
  )

  return [...resting(4, n => [grazing(n)]), ...chase, ...meal, ...solo([...back, ...arriving(cast, room, back[back.length - 1] as Actor)])]
}

/** The meal of an animal, as steps like those of a round. */
export function mealIn(animal: Animal, room: Room): Step[] {
  const cast = castOf(animal, room)

  if (cast.kind.flies) {
    return hunted(cast, room)
  }

  if (cast.kind.hasWings) {
    return chased(cast, room)
  }

  if (animal === 'maus') {
    return served(cast, room, 'kaese', part => 1 - Math.floor(part * 4) / 4)
  }

  return served(cast, room, animal === 'hase' ? 'moehre' : 'napf', part => 1 - part)
}
