import { describe, expect, it } from 'vitest'

import { applyMasterPlaybackGainDb } from './masterPlaybackGain'

describe('applyMasterPlaybackGainDb', () => {
  it.each([
    [0, -Infinity],
    [0.5, -6.02],
    [1, 0],
    [1.5, 3],
    [2, 6],
  ])('フラグOFFならマスター音量 %s で補正しない', (volume, mixerDb) => {
    expect(applyMasterPlaybackGainDb(volume, mixerDb, false)).toBe(mixerDb)
  })

  it('マスター音量100%までは一定の補正をかける', () => {
    const defaultGain = applyMasterPlaybackGainDb(1, 0, true)

    expect(defaultGain).toBeGreaterThan(0)
    expect(applyMasterPlaybackGainDb(0.5, -6.02, true)).toBeCloseTo(
      -6.02 + defaultGain
    )
  })

  it('100%から200%の間で上方向の調整幅を広げる', () => {
    const defaultGain = applyMasterPlaybackGainDb(1, 0, true)
    const maximumGain = applyMasterPlaybackGainDb(2, 6, true)

    expect(maximumGain - defaultGain).toBeGreaterThan(6)
    expect(applyMasterPlaybackGainDb(1.5, 3, true)).toBeCloseTo(
      (defaultGain + maximumGain) / 2
    )
    expect(applyMasterPlaybackGainDb(3, 6, true)).toBe(maximumGain)
  })

  it('マスター音量0%は無音のまま', () => {
    expect(applyMasterPlaybackGainDb(0, -Infinity, true)).toBe(-Infinity)
  })
})
