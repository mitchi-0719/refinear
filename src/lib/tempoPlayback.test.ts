import { describe, expect, it } from 'vitest'

import {
  type TempoMarkers,
  applyFermataTempo,
  getTempoSpanSeconds,
  isLegacyMuseScoreTempoExport,
  readDirectionTempoMarkers,
  resolveTempoChanges,
} from './tempoPlayback'

const resolve = (...markers: [number, TempoMarkers][]) =>
  resolveTempoChanges(new Map(markers), 120)

describe('テンポの基準値と rit. からの復帰', () => {
  it('途中の明示テンポと、rit. からの複数段階の減速を区別する', () => {
    expect(
      resolve(
        [0, { bpm: 80 }],
        [192, { bpm: 100 }],
        [384, { ritardando: true, bpm: 90 }],
        [576, { bpm: 70 }],
        [768, { ritardando: true, bpm: 65, fermata: true }],
        [960, { aTempo: true }]
      )
    ).toEqual([
      { time: 0, bpm: 80 },
      { time: 192, bpm: 100 },
      { time: 384, bpm: 90 },
      { time: 576, bpm: 70 },
      { time: 768, bpm: 65 },
      { time: 960, bpm: 100 },
    ])
  })

  it.each([0, 768])(
    'MSCZのrit.開始と同じ位置の明示BPMに復帰する (%i ticks)',
    (start) => {
      const markers = new Map<number, TempoMarkers>()
      if (start !== 0) markers.set(0, { bpm: 90 })
      markers.set(start, { ritardando: true, bpm: 80 })
      markers.set(start + 768, { aTempo: true })
      expect(
        resolveTempoChanges(markers, 120, new Set([start])).at(-1)
      ).toEqual({
        time: start + 768,
        bpm: 80,
      })
    }
  )

  it('数値が後から現れる場合も、rit. の前のテンポを保持する', () => {
    expect(
      resolve(
        [0, { bpm: 80 }],
        [192, { ritardando: true }],
        [384, { bpm: 60 }],
        [576, { aTempo: true }]
      ).at(-1)
    ).toEqual({ time: 576, bpm: 80 })
  })

  it('rit. の文字だけでは減速や a tempo での変更を作らない', () => {
    expect(
      resolve(
        [0, { bpm: 80 }],
        [192, { ritardando: true }],
        [384, { aTempo: true }]
      )
    ).toEqual([{ time: 0, bpm: 80 }])
  })

  it('直前の rit. があっても a tempo 時点の明示テンポを優先する', () => {
    expect(
      resolve(
        [0, { bpm: 80 }],
        [192, { ritardando: true, bpm: 60 }],
        [384, { aTempo: true, bpm: 120 }]
      ).at(-1)
    ).toEqual({ time: 384, bpm: 120 })
  })

  it.each([
    'rit.',
    'ritardando',
    'poco a poco rall.',
    'Rallentando',
    'ritard. molto',
  ])('%s を一時減速の開始として読む', (words) => {
    expect(readDirectionTempoMarkers([words], '60', undefined, false)).toEqual({
      ritardando: true,
      bpm: 60,
    })
  })

  it('歌詞の一部や別の速度語を一時減速と解釈しない', () => {
    expect(
      readDirectionTempoMarkers(
        ['ritmico', 'accelerando'],
        undefined,
        undefined,
        false
      )
    ).toEqual({})
  })

  it('旧MuseScoreの不可視120は、減速がない80 BPMのフェルマータ後でも無視する', () => {
    const legacyATempo = readDirectionTempoMarkers(
      ['a tempo'],
      '120',
      undefined,
      true
    )
    expect(
      resolve([0, { bpm: 80 }], [192, { fermata: true }], [384, legacyATempo])
    ).toEqual([{ time: 0, bpm: 80 }])
    expect(
      resolve(
        [0, { bpm: 80 }],
        [192, { fermata: true }],
        [384, { ...legacyATempo, bpm: 120 }]
      ).at(-1)
    ).toEqual({ time: 384, bpm: 120 })
  })

  it('古いMuseScoreの文字の a tempo に添う不可視120だけ補正する', () => {
    expect(isLegacyMuseScoreTempoExport('MuseScore 4.0.0')).toBe(true)
    expect(isLegacyMuseScoreTempoExport('MuseScore Studio 4.5.3')).toBe(true)
    expect(isLegacyMuseScoreTempoExport('MuseScore Studio 4.6.0')).toBe(false)
    expect(isLegacyMuseScoreTempoExport('Other engraver 4.0.0')).toBe(false)

    expect(
      readDirectionTempoMarkers(['a tempo'], '120', undefined, true)
    ).toEqual({
      aTempo: true,
    })
    expect(readDirectionTempoMarkers(['a tempo'], '120', '120', true)).toEqual({
      aTempo: true,
      bpm: 120,
    })
    expect(
      readDirectionTempoMarkers(['a tempo'], '120', undefined, false)
    ).toEqual({
      aTempo: true,
      bpm: 120,
    })
    expect(readDirectionTempoMarkers([], '120', undefined, true)).toEqual({
      bpm: 120,
    })
    expect(
      readDirectionTempoMarkers(['a tempo'], '92', undefined, true)
    ).toEqual({
      aTempo: true,
      bpm: 92,
    })
  })
})

describe('フェルマータ区間のテンポと発音時間', () => {
  it('音符の区間だけ半分のテンポにして自動で元に戻す', () => {
    const effective = applyFermataTempo(
      [{ time: 0, bpm: 80 }],
      [{ start: 192, end: 384 }]
    )
    expect(effective).toEqual([
      { time: 0, bpm: 80 },
      { time: 192, bpm: 40 },
      { time: 384, bpm: 80 },
    ])
    expect(getTempoSpanSeconds(effective, 0, 192)).toBeCloseTo(0.75)
    expect(getTempoSpanSeconds(effective, 192, 384)).toBeCloseTo(1.5)
    expect(getTempoSpanSeconds(effective, 384, 576)).toBeCloseTo(0.75)
    expect(getTempoSpanSeconds(effective, 0, 576)).toBeCloseTo(3)
    expect(getTempoSpanSeconds(effective, 96, 480)).toBeCloseTo(2.25)
  })

  it('曲頭と複数パートの重複や連続の区間では半速を二重に掛けない', () => {
    expect(
      applyFermataTempo(
        [{ time: 0, bpm: 100 }],
        [
          { start: 0, end: 192 },
          { start: 0, end: 192 },
          { start: 96, end: 384 },
          { start: 384, end: 576 },
        ]
      )
    ).toEqual([
      { time: 0, bpm: 50 },
      { time: 576, bpm: 100 },
    ])
  })

  it('フェルマータ終了時に別の明示BPMがある場合はその速度を使う', () => {
    expect(
      applyFermataTempo(
        [
          { time: 0, bpm: 80 },
          { time: 192, bpm: 100 },
          { time: 576, bpm: 120 },
        ],
        [{ start: 384, end: 576 }]
      )
    ).toEqual([
      { time: 0, bpm: 80 },
      { time: 192, bpm: 100 },
      { time: 384, bpm: 50 },
      { time: 576, bpm: 120 },
    ])
  })

  it('記譜上のテンポ変更が区間の途中にあっても、終了後の変更を失わない', () => {
    expect(
      applyFermataTempo(
        [
          { time: 0, bpm: 80 },
          { time: 384, bpm: 100 },
        ],
        [{ start: 192, end: 576 }]
      )
    ).toEqual([
      { time: 0, bpm: 80 },
      { time: 192, bpm: 40 },
      { time: 384, bpm: 50 },
      { time: 576, bpm: 100 },
    ])
  })

  it('フェルマータのない譜面のテンポ表をそのまま使う', () => {
    const base = [
      { time: 0, bpm: 80 },
      { time: 192, bpm: 80 },
    ]
    expect(applyFermataTempo(base, [])).toBe(base)
    expect(getTempoSpanSeconds([], 192, 384)).toBeCloseTo(0.5)
  })
})
