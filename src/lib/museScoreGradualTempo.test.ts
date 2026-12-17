import { describe, expect, it } from 'vitest'

import {
  applyMuseScoreGradualTempos,
  readMuseScoreGradualTempos,
} from './museScoreGradualTempo'

const measures = [0, 768, 1536, 2304]
const metadata = {
  startMeasure: 1,
  startOffset: 0,
  endMeasure: 2,
  endOffset: 0,
  factor: 0.62,
  easing: 'normal',
}

const rangesFrom = (value: unknown) =>
  readMuseScoreGradualTempos(
    {
      querySelector: () => ({ textContent: JSON.stringify(value) }),
    } as unknown as Document,
    measures
  )

describe('MuseScore Studio 4.7 gradual tempo', () => {
  it('one 4/4 bar uses eight steps and holds the final tempo', () => {
    const tempos = applyMuseScoreGradualTempos(
      [{ time: 0, bpm: 80 }],
      rangesFrom([metadata])
    )
    expect(tempos.slice(1).map(({ time }) => time)).toEqual([
      768, 864, 960, 1056, 1152, 1248, 1344, 1440, 1536,
    ])
    expect(tempos.slice(1).map(({ bpm }) => Number(bpm.toFixed(3)))).toEqual([
      80, 76.2, 72.4, 68.6, 64.8, 61, 57.2, 53.4, 49.6,
    ])
  })

  it('keeps fractional transport ticks for spans that end between beats', () => {
    const tempos = applyMuseScoreGradualTempos(
      [{ time: 0, bpm: 80 }],
      rangesFrom([{ ...metadata, endMeasure: 1, endOffset: 31 / 32 }])
    )
    // 31/32 of a whole note is 1860 ticks at MuseScore's PPQ of 480.
    // The first sample is ⌊1860/8⌋ = 232 ticks after the start.
    expect(tempos[2].time).toBeCloseTo(768 + 232 * (192 / 480), 8)
    expect(tempos.at(-1)?.time).toBe(1512)
  })

  it.each([
    ['normal', 64.8],
    ['ease-in', 75.92718],
    ['ease-out', 53.67282],
    ['ease-in-out', 64.8],
    ['exponential', 50.55],
  ])('uses the authored %s easing (halfway)', (easing, expected) => {
    const tempos = applyMuseScoreGradualTempos(
      [{ time: 0, bpm: 80 }],
      rangesFrom([{ ...metadata, easing }])
    )
    expect(tempos.find(({ time }) => time === 1152)?.bpm).toBeCloseTo(
      expected,
      4
    )
  })

  it('does not overwrite a written number or a tempo restoration at the same tick', () => {
    const explicit = [
      { time: 0, bpm: 80 },
      { time: 1152, bpm: 62 },
      { time: 1536, bpm: 80 },
    ]
    const tempos = applyMuseScoreGradualTempos(explicit, rangesFrom([metadata]))
    expect(tempos).toContainEqual(explicit[1])
    expect(tempos.at(-1)).toEqual(explicit[2])
    expect(tempos.find(({ time }) => time === 1248)?.bpm).toBeCloseTo(61, 4)
  })

  it('matches an implicit default tempo before the first mark and rejects invalid ranges', () => {
    expect(
      rangesFrom([
        { ...metadata, easing: 'unsupported' },
        { ...metadata, factor: 0 },
        { ...metadata, endMeasure: 99 },
        { ...metadata, endMeasure: 1 },
        { ...metadata, startOffset: 1.5 },
      ])
    ).toEqual([])
    const tempos = applyMuseScoreGradualTempos(
      [{ time: 0, bpm: 120 }],
      rangesFrom([metadata])
    )
    expect(tempos.at(-1)?.bpm).toBeCloseTo(74.4)
  })
})
