import { expect, test } from 'claude-code/testing'

import { bar } from '../hooks/bars'
import { braille } from '../hooks/dots'
import { ANIMALS, EGG_ROWS, FIGURES, REGIONS } from '../hooks/figures'
import { figureIn, melted, regionsOf } from '../hooks/melt'
import { masksOf } from '../hooks/models'
import { backIn, castOf, frame, mealIn, perched, roundIn, settled } from '../hooks/moves'
import type { Step } from '../hooks/moves'
import { FRONT, roomOf } from '../hooks/room'
import type { Actor } from '../hooks/room'
import { STAR_STEPS, bandRows, eggAt, eggRows, restRows, roomAt, signed, starred, strokedAt } from '../hooks/scene'
import { strokeOf } from '../hooks/stroke'

test('every front view is five rows of eleven characters on a fill of twenty by twenty-two', async () => {
  for (const animal of ANIMALS) {
    const art = FIGURES[animal]
    expect(art.rows.map(row => [...row].length)).toEqual([11, 11, 11, 11, 11])
    expect(art.fill).toHaveLength(20)
    expect(art.fill.every(row => row.length === 22)).toBe(true)
    expect([...art.alt[1]].length).toBe(11)
  }
})

test('the cat sits as it was drawn, and its eyes follow its mood', async () => {
  expect(restRows(FIGURES.katze, 'normal', 0)).toEqual([
    '           ',
    ' ⡎⠑⢄⣀⡠⠊⢱   ',
    ' ⡇=o.o=⢸   ',
    ' ⡱     ⢎   ',
    ' ⣇⣀⣆⣀⣰⣀⣸⣀⡹⠆',
  ])
  expect(restRows(FIGURES.katze, 'froh', 0)[2]).toBe(' ⡇=^.^=⢸   ')
  expect(restRows(FIGURES.katze, 'krank', 0)[2]).toBe(' ⡇=x~x=⢸   ')
  // Frame 5 of 8 is the blink, frame 3 the wag; a sleeping cat does neither.
  expect(restRows(FIGURES.katze, 'normal', 20)[2]).toBe(' ⡇=-.-=⢸   ')
  expect(restRows(FIGURES.katze, 'normal', 12)[4]).toBe(' ⣇⣀⣆⣀⣰⣀⣸⣀⡠⠖')
  expect(restRows(FIGURES.katze, 'schlaf', 12)).toEqual(restRows(FIGURES.katze, 'schlaf', 0))
})

test('dots: eight pixels to a cell', async () => {
  expect(braille(['#.', '..', '..', '..'])).toEqual(['⠁'])
  expect(braille(['##', '##', '##', '##'])).toEqual(['⣿'])
  expect(braille(['..', '..', '..', '..'])).toEqual([' '])
})

test('the egg leans one cell to the right with its upper three rows', async () => {
  expect(eggRows(false)).toEqual([...EGG_ROWS])
  const leaning = eggRows(true)
  expect(leaning.map(row => [...row].length)).toEqual([11, 11, 11, 11, 11])
  expect(leaning.slice(0, 3)).toEqual(EGG_ROWS.slice(0, 3).map(row => ` ${row}`.slice(0, 11)))
  expect(leaning.slice(3)).toEqual(EGG_ROWS.slice(3))
})

test('the bars: ten steps in five cells', async () => {
  expect(bar(0)).toBe('⠤⠤⠤⠤⠤')
  expect(bar(4)).toBe('⠤⠤⠤⠤⠤')
  expect(bar(5)).toBe('⠦⠤⠤⠤⠤')
  expect(bar(50)).toBe('⠶⠶⠦⠤⠤')
  expect(bar(60)).toBe('⠶⠶⠶⠤⠤')
  expect(bar(95)).toBe('⠶⠶⠶⠶⠶')
  expect(bar(100)).toBe('⠶⠶⠶⠶⠶')
  expect(bar(-20)).toBe(bar(0))
  expect(bar(250)).toBe(bar(100))
})

test('the band: a sign beside the first row, the ground under the feet', async () => {
  const rows = bandRows(restRows(FIGURES.katze, 'schlaf', 0), 'zZ')
  expect(rows.map(row => [...row].length)).toEqual([15, 15, 15, 15, 15])
  expect(rows[0]).toBe(`${' '.repeat(12)}zZ `)
  expect(rows[4]).toBe('_⣇⣀⣆⣀⣰⣀⣸⣀⡹⠆____')
})

test('the band: every blank of the last row is ground, also between two glyphs', async () => {
  const rows = bandRows(['           ', '           ', '           ', '           ', ' ⣇⣀ ⣆⣀   '], '')
  expect(rows[4]).toBe('_⣇⣀_⣆⣀_________')
})

test('the room is measured in dots from the size of the field', async () => {
  expect(roomOf(15, 5)).toEqual({ cols: 15, rows: 5, wide: 30, high: 20, half: 15, reach: 11, rise: 4, deep: 28 })
  expect(roomOf(20, 7)).toEqual({ cols: 20, rows: 7, wide: 40, high: 28, half: 20, reach: 16, rise: 6, deep: 28 })
  expect(roomOf(20, 9)).toEqual({ cols: 20, rows: 9, wide: 40, high: 36, half: 20, reach: 16, rise: 7, deep: 28 })
})

test('every animal on its seat has a mask of the size of the room with dots in it', async () => {
  for (const animal of ANIMALS) {
    for (const [cols, rows] of [[15, 5], [20, 7], [20, 9]] as const) {
      const room = roomOf(cols, rows)
      const cast = castOf(animal, room)
      const pose = cast.kind.flies ? perched(1) : settled(cast.kind, 1)
      const one = frame(cast, room, cast.seat, { yaw: FRONT, pitch: cast.kind.sitPitch, roll: 0 }, pose, 1)
      const { whole, dark } = masksOf(room, one)

      expect(whole).toHaveLength(room.wide * room.high)
      expect(dark).toHaveLength(room.wide * room.high)
      expect(whole.some(dot => dot === 1)).toBe(true)
    }
  }
})

const ROOMS = [
  [15, 5],
  [15, 7],
  [15, 9],
  [20, 5],
  [20, 7],
  [20, 9],
] as const

for (const animal of ANIMALS) {
  // 60 s: a melting picture costs 15 to 50 ms here, and a machine half as fast must still pass.
test(`${animal}: it melts on every field, with two eyes and every named part`, { timeoutMs: 60000 }, async () => {
    for (const [cols, rows] of ROOMS) {
      const room = roomOf(cols, rows)
      const cast = castOf(animal, room)
      const flies = Boolean(cast.kind.flies)
      const one = frame(cast, room, cast.rise, { yaw: 0, pitch: 0, roll: 0 }, flies ? perched(0) : settled(cast.kind, 0), 0)
      const art = FIGURES[animal]

      expect(figureIn(room, art).eyes).toHaveLength(2)

      const regions = regionsOf(room, animal, art)

      for (const [tag] of REGIONS[animal]) {
        expect(`${animal} ${cols}x${rows} ${tag} ${regions.has(tag)}`).toBe(`${animal} ${cols}x${rows} ${tag} true`)
      }

      for (const part of [0, 0.48, 1]) {
        const canvas = new Uint8Array(room.wide * room.high)

        melted(room, canvas, one, art, part)
        expect(`${animal} ${cols}x${rows} ${part} ${canvas.includes(1)}`).toBe(`${animal} ${cols}x${rows} ${part} true`)
      }
    }
  })
}

// The lengths of a round and a meal on the field of 20 by 9.
const LENGTHS = {
  katze: [76, 80],
  hund: [80, 69],
  maus: [84, 72],
  hase: [82, 73],
  adler: [102, 114],
  phoenix: [103, 106],
  drache: [107, 107],
} as const

for (const animal of ANIMALS) {
  for (const [cols, rows] of ROOMS) {
    // 60 s: a sequence takes under 3 s here, and a machine half as fast must still pass.
    test(`${animal} ${cols}x${rows}: every picture of its round and its meal is a well-formed field`, { timeoutMs: 60000 }, async () => {
      const room = roomOf(cols, rows)
      const art = FIGURES[animal]
      const lists = { round: roundIn(animal, room), 'round without rest': roundIn(animal, room, 0), meal: mealIn(animal, room) }

      if (cols === 20 && rows === 9) {
        expect(`${animal} round ${lists.round.length}`).toBe(`${animal} round ${LENGTHS[animal][0]}`)
        expect(`${animal} meal ${lists.meal.length}`).toBe(`${animal} meal ${LENGTHS[animal][1]}`)
      }

      expect(lists['round without rest']).toHaveLength(lists.round.length - 12)

      for (const [name, steps] of Object.entries(lists)) {
        steps.forEach((step, at) => {
          const field = roomAt(art, steps, 'normal', at, room)
          const where = `${animal} ${cols}x${rows} ${name} ${at}`

          expect(`${where} ${field.length}`).toBe(`${where} ${room.rows}`)

          for (const row of field) {
            expect(`${where} ${[...row].length}`).toBe(`${where} ${room.cols}`)
            expect(`${where} ${/undefined|NaN|E|M/.test(row)}`).toBe(`${where} false`)
          }

          if (!step.isSitting) {
            expect(`${where} ${field.some(row => /[\u2801-\u28ff]/.test(row))}`).toBe(`${where} true`)
          }
        })
      }
    })
  }
}

for (const animal of ANIMALS) {
  // 60 s: forty pictures of a petting cost 14 to 30 ms each here, and a machine half as fast must still pass.
  test(`${animal}: unbent, the stroked figure is the figure at rest`, { timeoutMs: 60000 }, async () => {
    for (const [cols, rows] of ROOMS) {
      const room = roomOf(cols, rows)

      for (const mood of ['normal', 'schlaf', 'muede', 'krank'] as const) {
        // The first seated step of a round: tick 0, nobody else on the field.
        const rest = roomAt(FIGURES[animal], [{ isSitting: true, at: 0, actors: [] }], mood, 0, room)
        const same = strokedAt(FIGURES[animal], animal, mood, { press: 0, hand: 0, beat: 0, isGlad: false }, [], room)

        expect(`${animal} ${cols}x${rows} ${mood}\n${same.join('\n')}`).toBe(`${animal} ${cols}x${rows} ${mood}\n${rest.join('\n')}`)
      }
    }
  })

  test(`${animal}: a petting raises hearts and glad eyes, a sleeping animal shows neither`, { timeoutMs: 60000 }, async () => {
    const room = roomOf(20, 9)

    for (const mood of ['normal', 'schlaf'] as const) {
      const touches = strokeOf(mood)
      const seen = touches.flatMap((touch, n) => {
        const hearts = touches.flatMap((one, i) => (i <= n && one.born !== undefined ? [{ age: n - i, at: one.born }] : []))

        return strokedAt(FIGURES[animal], animal, mood, touch, hearts, room)
      })
      const text = seen.join('\n')

      expect(`${animal} ${mood} hearts ${text.includes('♥')}`).toBe(`${animal} ${mood} hearts ${mood === 'normal'}`)
      expect(`${animal} ${mood} glad ${text.includes('^')}`).toBe(`${animal} ${mood} glad ${mood === 'normal' && animal !== 'adler'}`)
    }
  })
}

// --- the way back, the egg, the sign and the stars -------------------------

// 60 s: a melting picture costs 15 to 50 ms here, and a machine half as fast must still pass.
test('breaking off a round: it comes straight back and sits as it sat', { timeoutMs: 60000 }, async () => {
  for (const animal of ANIMALS) {
    const room = roomOf(20, 9)
    const round = roundIn(animal, room, 0)
    for (const at of [10, Math.floor(round.length / 2), round.length - 6]) {
      const back = backIn(animal, room, round[at]!)
      expect(back.length).toBeGreaterThan(4)
      expect(back.length).toBeLessThanOrEqual(40)
      back.forEach((_, n) => expect(roomAt(FIGURES[animal], back, 'normal', n, room)).toHaveLength(9))
      // Its last frames melt into the front view, as a round's do.
      expect(back[back.length - 1]!.actors[0]!.melt).toBe(0.84)
    }
  }
})

test('a sign stands at columns 12 to 14 of the top row of the figure, and nowhere else', async () => {
  const room = roomOf(20, 7)
  const rest = roomAt(FIGURES.hund, [{ isSitting: true, at: 0, actors: [] }], 'schlaf', 0, room)
  const rows = signed(rest, 'zZ', room)
  expect([...rows[2]!].slice(12, 15).join('')).toBe('zZ ')
  expect(rows.filter((row, y) => row !== rest[y])).toHaveLength(1)
})

test('stars rise over the figure and are gone', async () => {
  const room = roomOf(15, 7)
  const rest = roomAt(FIGURES.maus, [{ isSitting: true, at: 0, actors: [] }], 'normal', 0, room)
  // The first one starts at column 2 of the figure, in the row over it.
  expect([...starred(rest, 0, room)[1]!][4]).toBe('*')
  expect([...starred(rest, 2, room)[0]!][5]).toBe('*')
  expect(starred(rest, STAR_STEPS, room)).toEqual(rest)
  // A field of five rows has no row over the figure.
  const low = roomOf(15, 5)
  const flat = roomAt(FIGURES.maus, [{ isSitting: true, at: 0, actors: [] }], 'normal', 0, low)
  expect(starred(flat, 0, low)).toEqual(flat)
})

test('the egg lies at the seat and leans', async () => {
  const room = roomOf(15, 5)
  expect(eggAt(false, room).map(row => [...row].length)).toEqual([15, 15, 15, 15, 15])
  expect(eggAt(true, room)).not.toEqual(eggAt(false, room))
})

// How far apart two pictures show the animal, in cells (two dots across, four down). It is
// measured on the unrounded place, so that a sine rounded otherwise in its last digit cannot tip it.
const cellsApart = (a: Actor, b: Actor) => Math.max(Math.abs(a.place.x - b.place.x) / 2, Math.abs(a.place.y - b.place.y) / 4)
// The most the animal may move from one picture to the next, with a little slack.
const STRIDE = 3 + 0.01

for (const animal of ANIMALS) {
  // 60 s: a melting picture costs 15 to 50 ms here, and a machine half as fast must still pass.
  test(`${animal}: the way back is short and whole on every field, and the animal never jumps`, { timeoutMs: 60000 }, async () => {
    for (const [cols, rows] of ROOMS) {
      const room = roomOf(cols, rows)
      const art = FIGURES[animal]
      const round = roundIn(animal, room, 0)

      for (const at of [10, Math.floor(round.length / 2), round.length - 6]) {
        const from = round[at] as Step
        const back = backIn(animal, room, from)
        const where = `${animal} ${cols}x${rows} from ${at}`

        expect(`${where} ${back.length > 4 && back.length <= 40}`).toBe(`${where} true`)
        expect(`${where} ${back[back.length - 1]?.actors[0]?.melt}`).toBe(`${where} 0.84`)

        back.forEach((_, n) => {
          const field = roomAt(art, back, 'normal', n, room)

          expect(`${where} ${n} ${field.length}`).toBe(`${where} ${n} ${room.rows}`)

          for (const row of field) {
            expect(`${where} ${n} ${[...row].length}`).toBe(`${where} ${n} ${room.cols}`)
            expect(`${where} ${n} ${/undefined|NaN|E|M/.test(row)}`).toBe(`${where} ${n} false`)
          }

          expect(`${where} ${n} ${field.some(row => /[⠁-⣿]/.test(row))}`).toBe(`${where} ${n} true`)
        })

        // The picture it was broken off at counts too: the way back starts where the animal is.
        const leads = [from, ...back].map(step => step.actors[0] as Actor)

        leads.slice(1).forEach((one, n) => {
          expect(`${where} ${n} ${cellsApart(leads[n] as Actor, one) <= STRIDE}`).toBe(`${where} ${n} true`)
        })
      }
    }
  })
}

test('an animal that is getting up or sitting down only settles, and a seated one has no way back', async () => {
  const room = roomOf(20, 7)

  for (const animal of ANIMALS) {
    const round = roundIn(animal, room, 0)
    // The fourth picture of leaving its seat, and the third of taking it again.
    for (const at of [3, round.length - 5]) {
      const back = backIn(animal, room, round[at] as Step)
      const where = `${animal} from ${at}`

      expect(`${where} ${back.length > 0 && back.every(step => step.actors[0]?.melt !== undefined)}`).toBe(`${where} true`)
      expect(`${where} ${back[back.length - 1]?.actors[0]?.melt}`).toBe(`${where} 0.84`)
      // It goes on from how far it had settled, and never melts back.
      expect(`${where} ${back.every(step => (step.actors[0]?.melt as number) >= (round[at]?.actors[0]?.melt as number))}`).toBe(`${where} true`)
    }

    expect(backIn(animal, room, { isSitting: true, at: 0, actors: [] })).toEqual([])
  }
})

// The five fields the figure's own rows start at row 0 of, and the others.
const SIGN_ROOMS = [[15, 5], [20, 5], [15, 7], [20, 7], [20, 9]] as const

test('a sign: one, two or three characters, a longer one cut to three, an empty one changes nothing', async () => {
  const low = roomOf(15, 5)
  const rest = roomAt(FIGURES.katze, [{ isSitting: true, at: 0, actors: [] }], 'normal', 0, low)

  // On a field of five rows the figure's top row is row 0.
  expect([...signed(rest, 'z', low)[0]!].slice(12).join('')).toBe('z  ')
  expect([...signed(rest, 'zZ', low)[0]!].slice(12).join('')).toBe('zZ ')
  expect([...signed(rest, 'nom', low)[0]!].slice(12).join('')).toBe('nom')
  expect([...signed(rest, '+1!!', low)[0]!].slice(12).join('')).toBe('+1!')
  expect(signed(rest, '', low)).toEqual(rest)
  expect(signed(rest, 'nom', low).slice(1)).toEqual(rest.slice(1))

  for (const [cols, rows] of SIGN_ROOMS) {
    const room = roomOf(cols, rows)
    const field = roomAt(FIGURES.drache, [{ isSitting: true, at: 0, actors: [] }], 'normal', 0, room)

    for (const sign of ['', '+', '.oO', 'abcdef']) {
      const seen = signed(field, sign, room)
      const where = `${cols}x${rows} ${sign}`

      expect(`${where} ${seen.map(row => [...row].length).join(',')}`).toBe(`${where} ${field.map(row => [...row].length).join(',')}`)
      expect(`${where} ${seen.filter((row, y) => row !== field[y] && y !== rows - 5).length}`).toBe(`${where} 0`)
    }
  }
})

test('stars never leave the field and never cover what is drawn', async () => {
  for (const [cols, rows] of SIGN_ROOMS) {
    const room = roomOf(cols, rows)
    const field = roomAt(FIGURES.phoenix, [{ isSitting: true, at: 0, actors: [] }], 'normal', 0, room)
    let isSeen = false

    for (let step = 0; step <= STAR_STEPS + 2; step++) {
      const seen = starred(field, step, room)
      const where = `${cols}x${rows} ${step}`

      expect(`${where} ${seen.map(row => [...row].length).join(',')}`).toBe(`${where} ${field.map(row => [...row].length).join(',')}`)

      seen.forEach((row, y) => {
        const was = [...(field[y] as string)]

        ;[...row].forEach((char, x) => {
          if (char !== was[x]) {
            isSeen = true
            // Only blank cells over the figure take a star.
            expect(`${where} ${y} ${x} ${was[x] === ' ' && y < rows - 5}`).toBe(`${where} ${y} ${x} true`)
          }
        })
      })
    }

    expect(`${cols}x${rows} ${isSeen}`).toBe(`${cols}x${rows} ${rows > 5}`)
  }
})

test('the egg lies on every field at the seat, over the ground', async () => {
  for (const [cols, rows] of SIGN_ROOMS) {
    const room = roomOf(cols, rows)

    for (const isLeaning of [false, true]) {
      const field = eggAt(isLeaning, room)
      const egg = eggRows(isLeaning)
      const where = `${cols}x${rows} ${isLeaning}`

      expect(`${where} ${field.map(row => [...row].length).join(',')}`).toBe(`${where} ${Array(rows).fill(cols).join(',')}`)
      egg.forEach((row, i) => {
        const placed = i === egg.length - 1 ? row.replaceAll(' ', '_') : row

        expect(`${where} ${i} ${[...(field[rows - 5 + i] as string)].slice(2, 13).join('')}`).toBe(`${where} ${i} ${placed}`)
      })
    }
  }
})
