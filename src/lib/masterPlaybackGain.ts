const BASE_PLAYBACK_GAIN_DB = 1
const EXTRA_PLAYBACK_GAIN_AT_MAX_DB = 1

export const applyMasterPlaybackGainDb = (
  volume: number,
  mixerDecibels: number,
  enabled: boolean
): number => {
  if (!enabled) return mixerDecibels

  // 初期値（100%）までは一定の補正、100〜200%では上方向の調整幅を広げる。
  const boostRatio = Math.min(1, Math.max(0, volume - 1))
  return (
    mixerDecibels +
    BASE_PLAYBACK_GAIN_DB +
    boostRatio * EXTRA_PLAYBACK_GAIN_AT_MAX_DB
  )
}
