import type { TempoChange } from './musicXmlParser'

const DEFAULT_BPM = 120
const TICKS_PER_QUARTER = 192

export type FermataRange = { start: number; end: number }

export type TempoMarkers = {
  bpm?: number
  fermata?: boolean
  aTempo?: boolean
  ritardando?: boolean
}

export const isLegacyMuseScoreTempoExport = (software: string) => {
  const version = software
    .trim()
    .match(/^MuseScore(?: Studio)?\s+(\d+)\.(\d+)/i)
  if (!version) return false
  const major = Number(version[1])
  const minor = Number(version[2])
  return major < 4 || (major === 4 && minor < 6)
}

const RITARDANDO_TEXT =
  /^(?:(?:poco a poco|poco|molto)\s+)?(?:rit(?:ard(?:ando)?)?|rall(?:ent(?:ando)?)?)(?:\.?(?:\s|$))/i

export const readDirectionTempoMarkers = (
  words: string[],
  soundTempo: string | null | undefined,
  metronomeTempo: string | null | undefined,
  legacyMuseScore: boolean
): TempoMarkers => {
  const aTempo = words.some((word) => /^a\s+tempo\.?$/i.test(word.trim()))
  const ritardando = words.some((word) => RITARDANDO_TEXT.test(word.trim()))
  const sound = Number(soundTempo)
  const metronome = Number(metronomeTempo)
  const hasMetronome = Number.isFinite(metronome) && metronome > 0
  // MuseScore 4.6 より前は、文字の a tempo に既定値120を出力することがある。
  // 譜面に記された数値や、別の direction のテンポ指定はこの補正の対象外。
  const legacyDefault =
    aTempo && legacyMuseScore && !hasMetronome && sound === 120
  const bpm =
    !legacyDefault && Number.isFinite(sound) && sound > 0 ? sound : metronome
  return {
    ...(Number.isFinite(bpm) && bpm > 0 && { bpm }),
    ...(aTempo && { aTempo: true }),
    ...(ritardando && { ritardando: true }),
  }
}

export const resolveTempoChanges = (
  markersByTime: ReadonlyMap<number, TempoMarkers>,
  fallbackBpm: number,
  nativeRitardandoStarts: ReadonlySet<number> = new Set()
): TempoChange[] => {
  const changes: TempoChange[] = []
  let activeBpm: number | undefined
  let beforeRitardando: number | undefined
  let restoration: { bpm: number; passedFermata: boolean } | undefined
  let previousChange: 'faster' | 'slower' | undefined

  for (const [time, markers] of [...markersByTime].sort(
    ([left], [right]) => left - right
  )) {
    const { bpm, fermata, aTempo, ritardando } = markers

    if (nativeRitardandoStarts.has(time)) {
      // MuseScore は開始位置の明示 BPM を基準にする。曲頭の指定も既定値より優先する。
      beforeRitardando = bpm ?? activeBpm ?? fallbackBpm
    } else if (ritardando) {
      // MusicXML の数値列は最初の減速直前を保持し、繰り返し表示では更新しない。
      beforeRitardando ??= activeBpm
    }

    if (bpm !== undefined) {
      if (activeBpm !== undefined && bpm !== activeBpm) {
        const change = bpm < activeBpm ? 'slower' : 'faster'
        // 既存の「単発の数値変更 → フェルマータ → a tempo」も再生できるようにする。
        const canRestore =
          previousChange === undefined ||
          (previousChange === 'faster' && change === 'slower')
        restoration = canRestore
          ? { bpm: activeBpm, passedFermata: false }
          : undefined
        previousChange = change
      }
      activeBpm = bpm
      changes.push({ time, bpm })
    }

    if (aTempo) {
      const restoreBpm =
        beforeRitardando ??
        (restoration?.passedFermata ? restoration.bpm : undefined)
      if (
        bpm === undefined &&
        restoreBpm !== undefined &&
        (restoreBpm !== activeBpm || nativeRitardandoStarts.size > 0)
      ) {
        activeBpm = restoreBpm
        changes.push({ time, bpm: restoreBpm })
      }
      beforeRitardando = undefined
      restoration = undefined
      previousChange = undefined
    }

    if (fermata && restoration) restoration.passedFermata = true
  }

  if (changes[0]?.time !== 0) changes.unshift({ time: 0, bpm: fallbackBpm })
  return changes
}

export const applyFermataTempo = (
  baseTempos: TempoChange[],
  ranges: FermataRange[]
): TempoChange[] => {
  if (!ranges.length) return baseTempos

  const boundaries = new Map<number, { bpm?: number; holdDelta: number }>()
  const at = (time: number) => {
    const marker = boundaries.get(time) ?? { holdDelta: 0 }
    boundaries.set(time, marker)
    return marker
  }

  for (const { time, bpm } of baseTempos) at(time).bpm = bpm
  for (const { start, end } of ranges) {
    if (end <= start) continue
    at(start).holdDelta++
    at(end).holdDelta--
  }

  const changes: TempoChange[] = []
  let baseBpm = baseTempos[0]?.bpm ?? DEFAULT_BPM
  let holds = 0
  for (const [time, marker] of [...boundaries].sort(([a], [b]) => a - b)) {
    baseBpm = marker.bpm ?? baseBpm
    holds += marker.holdDelta
    const bpm = holds > 0 ? baseBpm / 2 : baseBpm
    if (changes.at(-1)?.bpm !== bpm) changes.push({ time, bpm })
  }
  return changes
}

// Tone の tick 形式の長さは、その時点の BPM 1 つだけで秒に換算される。
// 境界をまたぐタイなども、音価を保つように区間ごとに時間を足す。
export const getTempoSpanSeconds = (
  changes: TempoChange[],
  start: number,
  end: number
): number => {
  if (end <= start) return 0
  let low = 0
  let high = changes.length
  while (low < high) {
    const mid = Math.floor((low + high) / 2)
    if (changes[mid].time <= start) low = mid + 1
    else high = mid
  }

  let cursor = start
  let bpm = changes[low - 1]?.bpm ?? changes[0]?.bpm ?? DEFAULT_BPM
  let seconds = 0
  for (let index = low; index < changes.length; index++) {
    const change = changes[index]
    if (change.time >= end) break
    seconds += ((change.time - cursor) / TICKS_PER_QUARTER) * (60 / bpm)
    cursor = change.time
    bpm = change.bpm
  }

  return seconds + ((end - cursor) / TICKS_PER_QUARTER) * (60 / bpm)
}
