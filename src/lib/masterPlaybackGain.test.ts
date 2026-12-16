import { describe, expect, it } from 'vitest'

import { applyMasterPlaybackGainDb } from './masterPlaybackGain'

describe('applyMasterPlaybackGainDb', () => {
  it('マスター音量100%までは一定の補正をかける', () => {
    const defaultGain = applyMasterPlaybackGainDb(1, 0)

    expect(defaultGain).toBe(1)
    expect(applyMasterPlaybackGainDb(0.5, -6.02)).toBeCloseTo(
      -6.02 + defaultGain
    )
  })

  it('100%から200%の間で上方向の調整幅を広げる', () => {
    const defaultGain = applyMasterPlaybackGainDb(1, 0)
    const maximumGain = applyMasterPlaybackGainDb(2, 6)

    expect(maximumGain).toBe(8)
    expect(maximumGain - defaultGain).toBeGreaterThan(6)
    expect(applyMasterPlaybackGainDb(1.5, 3)).toBeCloseTo(
      (defaultGain + maximumGain) / 2
    )
    expect(applyMasterPlaybackGainDb(3, 6)).toBe(maximumGain)
  })

  it('マスター音量0%は無音のまま', () => {
    expect(applyMasterPlaybackGainDb(0, -Infinity)).toBe(-Infinity)
  })
})
