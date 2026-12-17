import type { TempoChange } from './musicXmlParser'

// MuseScore Studio 4.7.8: score.cpp (tempo map) and typesconv.cpp (easing).
const MUSESCORE_TICKS_PER_QUARTER = 480
const REFINEAR_TICKS_PER_QUARTER = 192
export const MUSESCORE_GRADUAL_TEMPO_FIELD =
  'refinear-musescore-4.7-gradual-tempo'

const EASINGS = [
  'normal',
  'ease-in',
  'ease-out',
  'ease-in-out',
  'exponential',
] as const
export type MuseScoreTempoEasing = (typeof EASINGS)[number]

export type MuseScoreGradualTempo = {
  startMeasure: number
  startOffset: number
  endMeasure: number
  endOffset: number
  factor: number
  easing: MuseScoreTempoEasing
}

type GradualTempoRange = {
  start: number
  end: number
  factor: number
  easing: MuseScoreTempoEasing
}

export const isMuseScoreTempoEasing = (
  value: unknown
): value is MuseScoreTempoEasing => EASINGS.some((easing) => easing === value)

const isNonnegativeFinite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0

const isGradualTempo = (item: unknown): item is MuseScoreGradualTempo => {
  if (!item || typeof item !== 'object') return false
  const data = item as Record<string, unknown>
  return (
    isNonnegativeFinite(data.startMeasure) &&
    Number.isSafeInteger(data.startMeasure) &&
    isNonnegativeFinite(data.endMeasure) &&
    Number.isSafeInteger(data.endMeasure) &&
    isNonnegativeFinite(data.startOffset) &&
    isNonnegativeFinite(data.endOffset) &&
    isNonnegativeFinite(data.factor) &&
    data.factor > 0 &&
    isMuseScoreTempoEasing(data.easing)
  )
}

export const readMuseScoreGradualTempos = (
  doc: Document,
  measureBoundaries: readonly number[]
): GradualTempoRange[] => {
  const value = doc.querySelector(
    `score-partwise > identification > miscellaneous > miscellaneous-field[name="${MUSESCORE_GRADUAL_TEMPO_FIELD}"]`
  )?.textContent
  if (!value) return []

  let settings: unknown
  try {
    settings = JSON.parse(value)
  } catch {
    return []
  }
  if (!Array.isArray(settings)) return []

  const getTime = (measure: number, offset: number): number => {
    const measureStart = measureBoundaries[measure]
    if (measureStart === undefined) return NaN
    // Keep the offset at MuseScore tick precision until projecting to Tone's PPQ.
    const tick =
      measureStart +
      Math.round(offset * 4 * MUSESCORE_TICKS_PER_QUARTER) *
        (REFINEAR_TICKS_PER_QUARTER / MUSESCORE_TICKS_PER_QUARTER)
    const measureEnd = measureBoundaries[measure + 1] ?? measureStart
    return tick <= measureEnd + 0.5 ? Math.min(tick, measureEnd) : NaN
  }

  return settings.filter(isGradualTempo).flatMap((setting) => {
    const start = getTime(setting.startMeasure, setting.startOffset)
    const end = getTime(setting.endMeasure, setting.endOffset)
    if (!(end > start)) return []
    return [{ start, end, factor: setting.factor, easing: setting.easing }]
  })
}

// MuseScore's easing uses circular curves and samples them in single precision.
const progressAt = (fraction: number, easing: MuseScoreTempoEasing): number => {
  const x = Math.fround(fraction)
  switch (easing) {
    case 'normal':
      return x
    case 'ease-in':
      return Math.fround(1 - Math.sqrt(1 - x * x))
    case 'ease-out':
      return Math.fround(Math.sqrt(1 - (x - 1) ** 2))
    case 'ease-in-out': {
      return Math.fround(
        x < 0.5
          ? (1 - Math.sqrt(1 - (2 * x) ** 2)) / 2
          : (1 + Math.sqrt(1 - (2 - 2 * x) ** 2)) / 2
      )
    }
    case 'exponential':
      return x === 1 ? 1 : Math.fround(1 - 2 ** (-10 * x))
  }
}

// 4.7.8 rounds both the written tempo and every generated sample in beats per second.
const roundBps = (bps: number) => Math.round(bps * 1e6) / 1e6

export const applyMuseScoreGradualTempos = (
  baseTempos: readonly TempoChange[],
  ranges: readonly GradualTempoRange[]
): TempoChange[] => {
  const tempoMap = new Map(baseTempos.map(({ time, bpm }) => [time, bpm]))
  for (const { start, end, factor, easing } of [...ranges].sort(
    (a, b) => a.start - b.start
  )) {
    let baseBpm = baseTempos[0]?.bpm ?? 120
    let latestTick = -Infinity
    for (const [tick, bpm] of tempoMap) {
      if (tick <= start && tick > latestTick) {
        baseBpm = bpm
        latestTick = tick
      }
    }
    const scale = MUSESCORE_TICKS_PER_QUARTER / REFINEAR_TICKS_PER_QUARTER
    const startTick = Math.round(start * scale)
    const endTick = Math.round(end * scale)
    const duration = endTick - startTick
    if (duration <= 0) continue

    const steps = Math.max(
      8,
      Math.floor(duration / MUSESCORE_TICKS_PER_QUARTER)
    )
    const spacing = Math.fround(duration / steps)
    const baseBps = roundBps(baseBpm / 60)
    for (let index = 0; index <= steps; index += 1) {
      const sourceTick = startTick + Math.trunc(Math.fround(index * spacing))
      const time = sourceTick / scale
      if (tempoMap.has(time)) continue
      const bps =
        baseBps * (1 + (factor - 1) * progressAt(index / steps, easing))
      const bpm = roundBps(bps) * 60
      if (Number.isFinite(bpm) && bpm > 0) tempoMap.set(time, bpm)
    }
  }
  return [...tempoMap]
    .sort(([a], [b]) => a - b)
    .map(([time, bpm]) => ({ time, bpm }))
}
