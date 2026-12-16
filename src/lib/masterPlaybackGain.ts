const BASE_PLAYBACK_GAIN_DB = 8
const PLAYBACK_GAIN_ADJUSTMENT_AT_MAX_DB = -2.5

export const applyMasterPlaybackGainDb = (
  volume: number,
  mixerDecibels: number
): number => {
  // 初期値（100%）までの補正は変えず、100〜200%ではミキサーの上げ幅を抑える。
  const boostRatio = Math.min(1, Math.max(0, volume - 1))
  return (
    mixerDecibels +
    BASE_PLAYBACK_GAIN_DB +
    boostRatio * PLAYBACK_GAIN_ADJUSTMENT_AT_MAX_DB
  )
}
