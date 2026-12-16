import { describe, expect, it } from 'vitest'

import { resolveTempoChanges } from './tempoPlayback'

describe('フェルマータ後の a tempo', () => {
  const resolve = (
    ...markers: [
      number,
      {
        bpm?: number
        fermata?: boolean
        aTempo?: boolean
        ritardando?: boolean
      },
    ][]
  ) => resolveTempoChanges(new Map(markers), 120)

  it('時刻順に処理し、一時的な減速の前の BPM に戻す', () => {
    expect(
      resolve(
        [768, { aTempo: true }],
        [0, { bpm: 110 }],
        [576, { fermata: true }],
        [384, { bpm: 60 }]
      )
    ).toEqual([
      { time: 0, bpm: 110 },
      { time: 384, bpm: 60 },
      { time: 768, bpm: 110 },
    ])
  })

  it('一時的な加速の後もフェルマータを経て元の BPM に戻す', () => {
    expect(
      resolve(
        [0, { bpm: 120 }],
        [192, { bpm: 150 }],
        [384, { fermata: true }],
        [576, { aTempo: true }]
      )
    ).toEqual([
      { time: 0, bpm: 120 },
      { time: 192, bpm: 150 },
      { time: 576, bpm: 120 },
    ])
  })

  it('連続した加速では復帰先を推測しない', () => {
    expect(
      resolve(
        [0, { bpm: 120 }],
        [192, { bpm: 135 }],
        [384, { bpm: 150, fermata: true }],
        [576, { aTempo: true }]
      ).at(-1)
    ).toEqual({ time: 384, bpm: 150 })
  })

  it('加速後の単独の減速はその直前の BPM に戻す', () => {
    expect(
      resolve(
        [0, { bpm: 120 }],
        [192, { bpm: 150 }],
        [384, { bpm: 60, fermata: true }],
        [576, { aTempo: true }]
      ).at(-1)
    ).toEqual({ time: 576, bpm: 150 })
  })

  it('a tempo と同時刻の明示 BPM を優先する', () => {
    expect(
      resolve(
        [0, { bpm: 120 }],
        [192, { bpm: 60, fermata: true }],
        [384, { bpm: 114, aTempo: true }]
      ).at(-1)
    ).toEqual({ time: 384, bpm: 114 })
  })

  it('フェルマータの前に減速していなければ BPM を変えない', () => {
    expect(
      resolve([0, { bpm: 120, fermata: true }], [192, { aTempo: true }])
    ).toEqual([{ time: 0, bpm: 120 }])
  })

  it('フェルマータがなければ、別のテンポ変更を取り消さない', () => {
    expect(
      resolve(
        [0, { bpm: 120 }],
        [192, { bpm: 60 }],
        [384, { aTempo: true }]
      ).at(-1)
    ).toEqual({ time: 192, bpm: 60 })
  })

  it('複数回の減速が続いた場合は復帰先を推測しない', () => {
    expect(
      resolve(
        [0, { bpm: 120 }],
        [192, { bpm: 90 }],
        [384, { bpm: 60, fermata: true }],
        [576, { aTempo: true }]
      ).at(-1)
    ).toEqual({ time: 384, bpm: 60 })
  })

  it('減速前の BPM が明示されていない場合、既存の開始 BPM を保つ', () => {
    expect(
      resolve([192, { bpm: 60, fermata: true }], [384, { aTempo: true }])
    ).toEqual([
      { time: 0, bpm: 120 },
      { time: 192, bpm: 60 },
    ])
  })
})
