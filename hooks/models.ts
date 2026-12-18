import type { Animal } from './figures'
import {
  GALLOP,
  TROT,
  as,
  ball,
  between,
  blend,
  chain,
  facing,
  lay,
  limb,
  nod,
  plus,
  shifted,
  shown,
  sheet,
  sided,
  stroke,
} from './room'
import type { Actor, Ball, Dot, Limb, Line, Part, Pose, Room, Sheet, Vec } from './room'

// The models: each animal and thing as balls, limbs and flat sheets, drawn as
// one outline. A model is a function of a pose that returns its parts.

/** The named parts of a model that is built for a pose. */
type Built = { balls: Ball[]; limbs: Limb[]; sheets?: Sheet[]; dark?: Ball[] }
/** How an animal on four legs eats: bowing down in front, and how far it reaches for a meal. */
type Eat = { pitch?: number; dip?: number; crouch?: number; drop?: number; reach?: number; sits?: boolean }
/** What a body on four legs is made of. */
type Shape = {
  sitPitch: number
  sitGround: number
  neck: Dot
  hips: [front: Vec, hind: Vec]
  leg: number
  paw: [number, number]
  stride: number
  lags: number[]
  eat?: Eat
  thigh?: number
  build: (at: {
    sit: number
    gait: number
    floor: (ahead: number, side: number, up?: number) => Vec
    look: (point: Vec) => Vec
  }) => Built
}
/** What a bird is made of. */
type Bird = {
  wing: { root: Vec; arm: number; hand: number; sweep: number; chord: [number, number, number, number, number, number] }
  head: Dot
  balls: [Ball, Ball]
  dark?: Ball[]
  beak: Vec[]
  tail: Vec[]
  lines?: Line[]
}
/** What an animal or thing is: how large, where it sits, how it moves, and how it is built for a pose. */
export type Kind = {
  build: (pose: Pose) => Part[]
  near: number
  seat: number
  ground: number
  sitGround: number
  sitPitch: number
  headroom: number
  shade: number
  isThing?: boolean
  flies?: boolean
  hasWings?: boolean
  mid?: number
  stand?: number
  sitDip?: number
  eat?: Eat
  span?: number
  tall?: number
  bounce?: number
  rock?: number
  speed?: number
  pace?: number
  beat?: number
  swing?: number
  depth?: number
  pauses?: number[]
  over?: string[]
  plume?: number
  plumeAt?: Vec
  path?: (seat: Vec) => Vec[]
}
/** The animals, the sheep, and what is eaten. */
export type KindKey = Animal | 'schaf' | 'napf' | 'kaese' | 'moehre' | 'happen'
/** One animal or thing in one room: how large it is in front, and where its seat is. */
export type Cast = { key: KindKey; kind: Kind; near: number; seat: Vec; rise: Vec }

// --- the models: birds ---------------------------------------------------

/** Shoulder, elbow and tip of a wing: the arm rises by `inner`, the hand by `outer`; folded, it is drawn in. */
export const wingOf = (side: number, pose: Pose, shape: { root: Vec; arm: number; hand: number; sweep: number }) => {
  const size = 1 - (pose.fold ?? 0)
  const [inner, outer] = [pose.inner ?? 0, pose.outer ?? 0]
  const root: Vec = [shape.root[0], shape.root[1], side * shape.root[2]]
  const elbow = plus(root, [0, size * shape.arm * Math.sin(inner), side * size * shape.arm * Math.cos(inner)])
  const tip = plus(elbow, [size * shape.sweep, size * shape.hand * Math.sin(outer), side * size * shape.hand * Math.cos(outer)])

  return { root, elbow, tip, size }
}

/**
 * A bird. Folded, its wings lie as pads at its sides. With `legs` it lets its
 * legs down, straight to the ground whatever its pitch; with `level` it holds
 * its beak level; with `flare` it spreads its tail.
 */
function bird(pose: Pose, kind: Bird): Part[] {
  const [fold, legs, flare, level, pitch] = [pose.fold ?? 0, pose.legs ?? 0, pose.flare ?? 0, pose.level ?? 0, pose.pitch ?? 0]
  const wing = (side: number): Part => {
    const { root, elbow, tip, size } = wingOf(side, pose, kind.wing)
    const [a, b, c, d, e, f] = kind.wing.chord.map(by => by * size) as [number, number, number, number, number, number]

    return { tag: sided('wing', side), sheets: [[shifted(root, a), shifted(elbow, b), shifted(tip, c), shifted(tip, d), shifted(elbow, e), shifted(root, f)]] }
  }
  const down: Vec = [-Math.sin(pitch), -Math.cos(pitch), 0]
  const feet: Limb[] =
    legs > 0.05
      ? [1, -1].map((side): Limb => {
          const hip: Vec = [-0.9, -1.3, side * 0.8]

          return [hip, plus(hip, down.map(value => value * 2.9 * legs) as Vec), 0.45]
        })
      : []
  const pads: Ball[] =
    fold > 0.05
      ? [1, -1].map(side => as(sided('wing', side), [[-0.6, 0.3, side * 2.3], [3.6 * fold, 1.5 * fold, 1.3 * fold]] as Ball))
      : []
  const fan = 1 + 0.5 * flare

  return [
    wing(1),
    wing(-1),
    {
      balls: [kind.balls[0], as('head', [...kind.balls[1]] as Ball), ...pads],
      limbs: feet,
      sheets: [
        as('head', kind.beak.map(point => nod(point, kind.head, -pitch * level))),
        as('tail', kind.tail.map(([x, y, z]): Vec => [x, y, z * fan])),
      ],
      // Perched, the feathers of a crest fan out to both sides.
      lines: (kind.lines ?? []).map(([from, to], nth): Line => [from, [to[0], to[1], (1 - nth) * 1.4 * fold]]),
      lineTag: 'crest',
      dark: kind.dark,
    },
  ]
}

const EAGLE: Bird = {
  wing: { root: [0.4, 0.9, 1.4], arm: 6, hand: 7.5, sweep: -2.2, chord: [2.0, 2.6, 0.6, -1.6, -2.4, -2.6] },
  head: [4.3, 1.1],
  balls: [[[0, 0, 0], [3.8, 1.7, 1.8]], [[4.3, 1.1, 0], [1.6, 1.5, 1.5]]],
  dark: [[[4.3, 1.1, 0], [1.6, 1.5, 1.5]]],
  beak: [[5.6, 1.6, 0], [7.6, 0.8, 0], [7.2, 0.0, 0], [5.7, 0.3, 0]],
  tail: [[-3.2, 0.3, -1.2], [-7.2, 0.4, -3.2], [-7.8, 0.4, 0], [-7.2, 0.4, 3.2], [-3.2, 0.3, 1.2]],
}

const PHOENIX: Bird = {
  wing: { root: [0.3, 0.8, 1.2], arm: 5.5, hand: 8.5, sweep: -3.2, chord: [2.0, 2.4, 0.3, -0.5, -2.2, -2.0] },
  head: [4.0, 1.3],
  balls: [[[0, 0, 0], [3.4, 1.5, 1.6]], [[4.0, 1.3, 0], [1.4, 1.3, 1.3]]],
  beak: [[5.2, 1.7, 0], [7.4, 1.1, 0], [5.3, 0.7, 0]],
  tail: [[-3, 0.3, -0.9], [-5.4, 0.4, 0], [-3, 0.3, 0.9]],
  lines: [
    [[3.9, 2.5, 0], [2.4, 4.4, 0]],
    [[4.6, 2.5, 0], [3.8, 4.9, 0]],
    [[3.2, 2.2, 0], [1.4, 3.4, 0]],
  ],
}

// --- the models: animals on four legs ------------------------------------

/**
 * An animal on four legs. Sitting, it leans back by its `sitPitch`: the front
 * legs stay straight to the ground, the hind legs fold forward, the head stays
 * level and the tail lies on the floor. Eating, it bows down in front and
 * lowers its head. In the air it tucks its legs.
 */
function beast(pose: Pose, shape: Shape): Part[] {
  const lean = pose.lean ?? 0
  const sit = pose.sit ?? 0
  const eat = pose.eat ?? 0
  const tuck = pose.tuck ?? 0
  const gait = pose.gait ?? 0
  const feed = shape.eat ?? {}
  const [cos, sin] = [Math.cos(lean), Math.sin(lean)]
  const floor = (ahead: number, side: number, up = 0.5): Vec => {
    const lift = up - shape.sitGround

    return [ahead * cos + lift * sin, -ahead * sin + lift * cos, side]
  }
  const look = (point: Vec) => nod(point, shape.neck, -lean * 0.7 - eat * (feed.dip ?? 0) - (pose.dip ?? 0))
  const leg = ([hipX, hipY, hipZ]: Vec, side: number, lag: number | undefined, isHind: boolean): Limb => {
    const stride = shape.stride * Math.sin(gait + (lag ?? 0)) * (1 - eat) + (feed.pitch ?? 0) * eat
    const seated = isHind ? Math.PI / 2 - lean : -lean
    const swing = blend(blend(stride, seated, sit), -0.8, tuck)
    const grown = isHind ? blend(1, 0.6, sit) : 1 - (feed.crouch ?? 0) * eat
    const reach = shape.leg * blend(grown, 0.75, tuck)
    const hip: Vec = [hipX, hipY, side * hipZ]

    return [hip, plus(hip, [reach * Math.sin(swing), -reach * Math.cos(swing), 0]), shape.paw[0], shape.paw[1]]
  }
  const parts = shape.build({ sit, gait, floor, look })
  const [front, hind] = shape.hips
  const girth = sit * (shape.thigh ?? 1)
  const thighs: Ball[] =
    sit > 0.05
      ? [1, -1].map((side): Ball => [[hind[0] + 0.9, hind[1] + 0.8, side * (hind[2] + 0.5)], [2.0 * girth, 1.7 * girth, 1.2 * girth]])
      : []

  return [
    {
      balls: [...parts.balls, ...thighs],
      limbs: [
        ...parts.limbs,
        leg(front, 1, shape.lags[0], false),
        leg(front, -1, shape.lags[1], false),
        leg(hind, 1, shape.lags[2], true),
        leg(hind, -1, shape.lags[3], true),
      ],
      sheets: parts.sheets ?? [],
      dark: parts.dark,
    },
  ]
}

const CAT: Shape = {
  sitPitch: 0.75, sitGround: 3.3, neck: [3.4, 0.9], hips: [[2.7, -1.2, 1.0], [-2.9, -1.2, 1.1]],
  leg: 3.6, paw: [0.75, 0.6], stride: 0.55, lags: TROT,
  eat: { pitch: 0.45, dip: 1.2, crouch: 0.6, drop: 1.0, reach: 6.2 },
  build: ({ sit, gait, floor, look }) => {
    const sway = (at: number) => 0.8 * at * Math.sin(gait * 0.5 - at)
    const up: Vec[] = [[-3.9, 0.6, 0], [-6.2, 1.8, sway(1)], [-7.4, 4.2, sway(2)], [-6.8, 6.4, sway(3)]]
    const down: Vec[] = [floor(-2.6, 0), floor(-1.6, -3), floor(1.0, -4.2), floor(2.8, -3.2)]
    const ear = (side: number): Sheet => [[5.5, 4.2, side * 0.7], [5.1, 7.0, side * 2.3], [5.4, 3.7, side * 2.8]].map(point => look(point as Vec))

    return {
      balls: [[[0, 0, 0], [4.1, 2.0, 1.9]], as('head', [look([5.4, 2.6, 0]), [2.6, 2.3, 2.8]] as Ball)],
      limbs: [
        [[3.4, 0.9, 0], look([4.9, 2.2, 0]), 1.6, 1.5],
        ...chain(up.map((point, i) => between(point, down[i] as Vec, sit)), [0.7, 0.6, 0.5, 0.45]).map(one => as('tail', one)),
      ],
      sheets: [as('ear<', ear(1)), as('ear>', ear(-1))],
    }
  },
}

const dogWith = (ears: Vec[]): Shape => ({
  sitPitch: 0.7, sitGround: 4.5, neck: [3.6, 1.0], hips: [[3.0, -1.4, 1.2], [-3.2, -1.4, 1.3]],
  leg: 4.6, paw: [0.85, 0.7], stride: 0.65, lags: GALLOP,
  eat: { pitch: 0.5, dip: 1.2, crouch: 0.6, drop: 1.2, reach: 8.6 }, thigh: 1.2,
  build: ({ sit, gait, floor, look }) => {
    const wag = 1.3 * Math.sin(gait * 1.5)
    const up: Vec[] = [[-4.3, 0.8, 0], [-6.2, 2.8, wag], [-6.8, 5.0, 1.7 * wag]]
    const down: Vec[] = [floor(-3.4, 0), floor(-4.8, -1.6 - wag), floor(-5.2, -3.6 - 1.6 * wag)]
    const ear = (side: number): Sheet => ears.map(([x, y, z]) => look([x, y, side * z]))

    return {
      balls: [[[0, 0, 0], [4.6, 2.2, 2.0]], as('head', [look([6.2, 3.6, 0]), [2.4, 2.2, 2.6]] as Ball)],
      limbs: [
        [[3.6, 1.0, 0], look([5.4, 3.0, 0]), 1.8, 1.5],
        as('head', [look([7.4, 3.1, 0]), look([9.6, 2.8, 0]), 1.3, 1.0] as Limb),
        ...chain(up.map((point, i) => between(point, down[i] as Vec, sit)), [0.8, 0.6, 0.45]).map(one => as('tail', one)),
      ],
      sheets: [as('ear<', ear(1)), as('ear>', ear(-1))],
    }
  },
})

const DOG_LONG = dogWith([[5.6, 5.4, 1.7], [6.6, 5.2, 2.6], [6.4, 1.6, 3.7], [5.2, 2.0, 3.3]])

const MOUSE: Shape = {
  sitPitch: 0.8, sitGround: 3.4, neck: [2.6, 0.4], hips: [[1.8, -1.5, 1.0], [-1.8, -1.5, 1.1]],
  leg: 1.6, paw: [0.5, 0.4], stride: 0.6, lags: TROT,
  eat: { sits: true, reach: 5.2 }, thigh: 0.8,
  build: ({ sit, gait, floor, look }) => {
    const sway = (at: number) => 0.7 * at * Math.sin(gait * 0.5 - at)
    const up: Vec[] = [[-3.2, -0.8, 0], [-6.0, -2.3, sway(1)], [-9.0, -2.6, sway(2)], [-11.6, -2.0, sway(3)]]
    const down: Vec[] = [floor(-2.6, 0, 0.3), floor(-4.4, -2.2, 0.3), floor(-4.6, -5.2, 0.3), floor(-3.0, -7.6, 0.3)]
    const ear = (side: number): Ball => as(sided('ear', side), [look([3.3, 2.7, side * 1.6]), [0.5, 1.6, 1.5]] as Ball)

    return {
      balls: [[[0, 0, 0], [3.4, 2.0, 1.9]], as('head', [look([3.9, 0.9, 0]), [1.9, 1.6, 1.6]] as Ball), ear(1), ear(-1)],
      limbs: [
        as('head', [look([4.9, 0.6, 0]), look([6.6, 0.3, 0]), 1.0, 0.45] as Limb),
        ...chain(up.map((point, i) => between(point, down[i] as Vec, sit)), [0.4, 0.4, 0.4, 0.4]).map(one => as('tail', one)),
      ],
    }
  },
}

const RABBIT: Shape = {
  sitPitch: 0.55, sitGround: 3.2, neck: [2.4, 1.0], hips: [[1.9, -1.6, 1.2], [-2.0, -1.3, 1.7]],
  leg: 2.2, paw: [0.7, 0.6], stride: 0.8, lags: [0, 0.3, 2.6, 2.9],
  eat: { sits: true, reach: 6 }, thigh: 1.5,
  build: ({ look }) => {
    const ear = (side: number): Limb => as(sided('ear', side), [look([3.4, 3.4, side * 1.3]), look([2.2, 6.8, side * 1.9]), 0.9, 0.7] as Limb)

    return {
      balls: [[[0, 0, 0], [3.5, 2.7, 2.9]], as('head', [look([3.8, 1.9, 0]), [2.4, 2.2, 2.6]] as Ball), as('tail', [[-3.6, 0.5, 0], [1.1, 1.1, 1.1]] as Ball)],
      limbs: [ear(1), ear(-1)],
    }
  },
}

const SHEEP: Shape = {
  sitPitch: 0.5, sitGround: 3.5, neck: [3.2, 0.8], hips: [[2.4, -1.8, 1.3], [-2.4, -1.8, 1.3]],
  leg: 2.8, paw: [0.6, 0.5], stride: 0.6, lags: GALLOP,
  eat: { pitch: 0.2, dip: 1.0, crouch: 0.3, drop: 0.3 },
  build: ({ look }) => {
    const head: Ball = [look([5.0, 1.4, 0]), [1.5, 1.3, 1.2]]

    return {
      balls: [[[0, 0, 0], [4.0, 2.7, 2.6]], [[-2.2, 1.4, 0], [2.2, 2.0, 2.2]], [[1.6, 1.6, 0], [2.2, 1.9, 2.2]], [[-0.4, 2.2, 0], [2.0, 1.4, 2.0]], head],
      limbs: [[[3.4, 0.8, 0], look([4.6, 1.3, 0]), 1.4, 1.2], [[-4.0, 0.6, 0], [-4.9, 0.2, 0], 0.7, 0.5]],
      dark: [head],
    }
  },
}

const DRAGON: Shape = {
  sitPitch: 0.6, sitGround: 4.6, neck: [3.6, 1.0], hips: [[2.9, -1.4, 1.7], [-2.7, -1.4, 1.7]],
  leg: 3.9, paw: [1.1, 0.9], stride: 0.6, lags: GALLOP,
  eat: { pitch: 0.25, dip: 1.0, crouch: 0.5, drop: 0.5, reach: 10 }, thigh: 1.5,
  build: ({ sit, gait, floor, look }) => {
    const sway = (at: number) => 1.4 * (at / 3) * Math.sin(gait * 0.5 - at * 0.9)
    const up: Vec[] = [[-4.2, 0.2, 0], [-7.6, -0.6, sway(1)], [-10.4, 0.0, sway(2)], [-12.4, 1.4, sway(3)]]
    const down: Vec[] = [floor(-3.6, 0), floor(-5.2, -2.6), floor(-4.2, -6), floor(-1.4, -8)]
    const tail = up.map((point, i) => between(point, down[i] as Vec, sit))
    const end = tail[3] as Vec

    return {
      balls: [[[0, 0, 0], [5, 2.6, 2.5]], as('head', [look([7.9, 4.9, 0]), [2.5, 1.6, 1.6]] as Ball)],
      limbs: [
        [[3.6, 1.0, 0], look([6.6, 4.2, 0]), 1.9, 1.4],
        ...chain(tail, [1.7, 1.2, 0.8, 0.5]).map(one => as('tail', one)),
        as('horn<', [look([6.9, 6.0, 0.9]), look([5.4, 7.9, 1.5]), 0.5] as Limb),
        as('horn>', [look([6.9, 6.0, -0.9]), look([5.4, 7.9, -1.5]), 0.5] as Limb),
      ],
      sheets: [as('tail', [plus(end, [0.2, 1.4, 0]), plus(end, [-2.5, 0.7, 0]), plus(end, [0.2, -0.9, 0])])],
    }
  },
}

/** The dragon: a body on four legs, and wings that lie small on its back while it is on the ground. */
function dragon(pose: Pose): Part[] {
  const fold = blend(0.55, 1, pose.air ?? 0)
  const shape = { root: [0.6, 2.0, 1.5] as Vec, arm: 6 * fold, hand: 8 * fold, sweep: -2.6 * fold }
  const wing = (side: number): Part => {
    const { root, elbow, tip } = wingOf(side, pose, shape)
    const outer = pose.outer ?? 0
    const finger = plus(elbow, [-3.8 * fold, 0.6 * shape.hand * Math.sin(outer), side * 0.6 * shape.hand * Math.cos(outer)])
    const front = shifted(elbow, 1.6 * fold)

    return {
      tag: sided('wing', side),
      sheets: [[shifted(root, 1.4), front, tip, finger, shifted(elbow, -4.4 * fold), shifted(root, -3.6)]],
      lines: (pose.air ?? 0) > 0.5 ? [[front, finger]] : [],
    }
  }

  return [wing(1), wing(-1), ...beast(pose, DRAGON)]
}

// --- the models: what is eaten -------------------------------------------

/** A wedge of cheese with holes; what is `left` of it sets its size. */
function cheese({ left }: { left?: number }): Part[] {
  const rest = left ?? 0

  if (rest < 0.05) {
    return []
  }

  const k = 1.5 * (0.4 + 0.6 * rest)
  const at = (x: number, y: number, side: number): Vec => [x * k, y * k, side * 1.2 * k]
  const [a, b, c] = [(side: number) => at(-2.4, 0, side), (side: number) => at(2.0, 0, side), (side: number) => at(2.0, 2.6, side)]
  const hole = (x: number, y: number): Line => [at(x, y, 1), at(x, y, 1)]

  return [
    {
      sheets: [[a(1), b(1), c(1)], [a(-1), b(-1), c(-1)], [a(1), c(1), c(-1), a(-1)], [b(1), c(1), c(-1), b(-1)]],
      lines: [hole(0.9, 0.9), hole(1.4, 1.7), hole(-0.4, 0.4)],
    },
  ]
}

const bowl = ({ left }: { left?: number }): Part[] => {
  const rest = left ?? 0

  return [
    {
      balls: [[[0, 1.3, 0], [2.6, 1.3, 2.6]], [[0, 2.5, 0], [3.6, 0.5, 3.6]]],
      dark: rest > 0.05 ? [[[0, 3.0, 0], [2.8 * (0.4 + 0.6 * rest), 1.1 * rest, 2.8 * (0.4 + 0.6 * rest)]]] : [],
    },
  ]
}

/** A carrot lying on the floor, its leaves away from the one who eats it from the tip. */
const carrot = ({ left }: { left?: number }): Part[] => {
  const rest = left ?? 0

  return rest < 0.05
    ? []
    : [
        {
          limbs: [[[2.6, 1.1, 0], [2.6 - 5.6 * rest, 0.6, 0], 1.1, 1.1 - 0.8 * rest]],
          lines: [[[2.6, 1.3, 0], [4.8, 3.4, 0]], [[2.6, 1.1, 0], [5.4, 1.8, 0]], [[2.6, 1.2, 0], [3.6, 3.8, 0]]],
        },
      ]
}

const morsel = ({ left }: { left?: number }): Part[] => {
  const rest = left ?? 0

  return rest < 0.05 ? [] : [{ dark: [[[0, 0.7 * rest, 0], [1.7 * rest, 0.8 * rest, 1.3 * rest]]] }]
}

// Paths through the room: [left -1 to right 1, floor 0 to ceiling 1, front 0 to back 1].
// Each starts and ends at the seat, which the round adds. The last points
// lead from the rear toward the viewer, so that the animal arrives the way it will sit.
/** The last points of a walk, leading from the rear toward the viewer. */
export const home = ([sx]: Vec): Vec[] => [[sx + 0.12, 0, 0.6], [sx, 0, 0.15]]
/** The last points of a flight, leading down from the rear toward the viewer. */
export const descent = ([sx]: Vec): Vec[] => [[sx + 0.3, 0.72, 0.9], [sx + 0.08, 0.42, 0.45], [sx, 0.16, 0.0]]
const onFeet = { seat: 1.5, ground: 6.3, headroom: 9, shade: 4, depth: 0.75, pace: (2 * Math.PI) / 6 }
const onWings = { flies: true, near: 1.4, seat: 1.9, tall: 20, ground: 2.2, sitGround: 4.5, sitPitch: 0.87 }
const thing = { isThing: true, near: 1.25, seat: 1.25, ground: 0, sitGround: 0, sitPitch: 0, headroom: 0, shade: 0 }

/** Every animal and thing of the room. */
export const KINDS: Record<KindKey, Kind> = {
  katze: {
    ...onFeet, ...CAT, build: pose => beast(pose, CAT),
    near: 1.3, seat: 1.7, span: 18, tall: 14, ground: 5.2, headroom: 7, bounce: 0.25, speed: 2.2, pace: (2 * Math.PI) / 8,
    path: seat => [[seat[0] + 0.45, 0, 0.0], [0.8, 0, 0.3], [0.65, 0, 0.85], [0.0, 0, 1.0], [-0.65, 0, 0.9], ...home(seat)],
  },
  hund: {
    ...onFeet, ...DOG_LONG, build: pose => beast(pose, DOG_LONG),
    near: 1.25, seat: 1.7, span: 20, tall: 16, bounce: 0.55, rock: 0.08, speed: 3.2, over: ['ear<', 'ear>'],
    path: seat => [
      [seat[0] + 0.45, 0, 0.05], [0.85, 0, 0.35], [0.5, 0, 0.9], [-0.3, 0, 1.0], [-0.8, 0, 0.6],
      [-0.35, 0, 0.2], [0.45, 0, 0.12], [0.85, 0, 0.5], [0.4, 0, 0.95], ...home(seat),
    ],
  },
  maus: {
    ...onFeet, ...MOUSE, build: pose => beast(pose, MOUSE),
    near: 1.5, seat: 2.1, span: 22, tall: 10, ground: 3.2, headroom: 5, bounce: 0.15, speed: 3.0, pace: (2 * Math.PI) / 4, depth: 0.6,
    pauses: [0.3, 0.65],
    path: seat => [
      [seat[0] + 0.4, 0, 0.0], [0.8, 0, 0.25], [0.55, 0, 0.85], [-0.15, 0, 1.0], [-0.75, 0, 0.7],
      [-0.45, 0, 0.3], [0.25, 0, 0.45], ...home(seat),
    ],
  },
  hase: {
    ...onFeet, ...RABBIT, build: pose => beast(pose, RABBIT),
    near: 1.4, seat: 1.9, span: 16, tall: 14, ground: 4.3, headroom: 9, bounce: 2.4, rock: 0.14, speed: 2.8, depth: 0.7,
    pauses: [0.45],
    path: seat => [
      [seat[0] + 0.45, 0, 0.0], [0.8, 0, 0.3], [0.5, 0, 0.85], [-0.2, 0, 1.0], [-0.75, 0, 0.6],
      [-0.3, 0, 0.25], [0.3, 0, 0.5], ...home(seat),
    ],
  },
  schaf: {
    ...onFeet, ...SHEEP, build: pose => beast(pose, SHEEP),
    near: 1.2, seat: 1.2, span: 14, tall: 12, ground: 4.9, headroom: 6, bounce: 0.5, speed: 2.6,
  },
  adler: {
    ...onWings, build: pose => bird(pose, EAGLE),
    span: 30, headroom: 5, shade: 3.5, speed: 2.8, beat: 0.75, swing: 0.75,
    path: seat => [
      [seat[0], 0.42, seat[2] * 0.5], [seat[0] + 0.3, 0.6, 0.1], [0.6, 0.72, 0.3], [0.85, 0.85, 0.65],
      [0.55, 0.9, 1.0], [0.0, 0.8, 0.85], [-0.1, 0.55, 0.4], [0.0, 0.42, 0.02], [-0.55, 0.6, 0.1],
      [-0.85, 0.8, 0.5], [-0.5, 0.92, 0.95], [0.2, 0.85, 1.0], ...descent(seat),
    ],
  },
  phoenix: {
    ...onWings, build: pose => bird(pose, PHOENIX),
    span: 31, headroom: 6, shade: 3, speed: 3.1, beat: 1.0, swing: 0.8,
    plume: 5, plumeAt: [-5.2, 0.3, 0],
    path: seat => [
      [seat[0], 0.45, seat[2] * 0.5], [seat[0] + 0.3, 0.7, 0.15], [0.5, 0.92, 0.3], [0.8, 0.6, 0.6],
      [0.4, 0.85, 1.0], [-0.2, 0.92, 0.8], [-0.6, 0.6, 0.45], [-0.1, 0.36, 0.04], [0.5, 0.5, 0.1],
      [0.75, 0.82, 0.5], [0.2, 0.7, 0.9], [-0.6, 0.88, 0.9], ...descent(seat),
    ],
  },
  drache: {
    ...onFeet, ...DRAGON, build: dragon, hasWings: true, depth: 1,
    near: 1.25, seat: 1.55, span: 31, tall: 24, ground: 5.4, shade: 5, bounce: 0.6, rock: 0.06, speed: 3, beat: 0.8, swing: 0.7,
    path: seat => [
      [seat[0] + 0.45, 0, 0.05], [0.85, 0, 0.3], [0.5, 0, 0.7], [-0.2, 0, 0.75], [-0.7, 0, 0.5],
      [-0.5, 0, 0.2], [0.0, 0, 0.1], [0.55, 0.45, 0.15], [0.85, 0.75, 0.45], [0.3, 0.88, 0.75],
      [-0.6, 0.8, 0.55], [-0.3, 0.62, 0.25], [0.5, 0.7, 0.45], ...descent(seat),
    ],
  },
  napf: { ...thing, build: bowl },
  kaese: { ...thing, build: cheese },
  moehre: { ...thing, build: carrot },
  happen: { ...thing, build: morsel },
}

// --- the picture ---------------------------------------------------------

/** What an animal or thing covers on the field: all of it, its dark parts, and its lines from dot to dot. */
export function masksOf(room: Room, one: Actor) {
  const place = { ...one.place, ...facing(one.place.yaw, one.place.pitch, one.place.roll) }
  const parts = KINDS[one.key as KindKey].build(one.pose)
  const whole = new Uint8Array(room.wide * room.high)
  const dark = new Uint8Array(room.wide * room.high)

  for (const part of parts) {
    part.balls?.forEach(([center, radii]) => ball(room, whole, place, center, radii))
    part.limbs?.forEach(one => limb(room, whole, place, one))
    part.sheets?.forEach(points => sheet(room, whole, place, points, 0.7))
    part.dark?.forEach(([center, radii]) => ball(room, dark, place, center, radii))
  }

  const lines = parts.flatMap(part => (part.lines ?? []).map(([from, to]): [Dot, Dot] => [shown(place, from), shown(place, to)]))

  return { whole, dark, lines }
}

/** An animal or thing as one outline: it hides what lies behind it, its lines and dark parts go on top. */
export function drawn(room: Room, canvas: Uint8Array, one: Actor) {
  const { whole, dark, lines } = masksOf(room, one)

  lay(room, canvas, whole, false)
  lay(room, canvas, dark, true)
  lines.forEach(([from, to]) => stroke(room, canvas, from, to))
}
