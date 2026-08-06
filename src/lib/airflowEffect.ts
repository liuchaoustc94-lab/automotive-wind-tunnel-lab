export const AIRFLOW_RIBBON_COUNT = 9

export interface AirflowRibbonProfile {
  y: number
  z: number
  width: number
  phase: number
}

export function getAirflowRibbonProfile(index: number, count = AIRFLOW_RIBBON_COUNT): AirflowRibbonProfile {
  const safeCount = Math.max(1, Math.floor(count))
  const safeIndex = Math.min(Math.max(0, Math.floor(index)), safeCount - 1)
  const verticalProgress = safeCount === 1 ? 0.5 : (safeIndex + 0.5) / safeCount
  const depthProgress = safeCount === 1 ? 0 : safeIndex / (safeCount - 1)
  const lane = depthProgress * 2 - 1

  return {
    y: 0.32 + verticalProgress * 5.1,
    z: lane * 3.8,
    width: 0.08 + (1 - Math.abs(lane)) * 0.06,
    phase: safeIndex * 0.73,
  }
}

export function getAirflowPulse(time: number, windSpeed: number, phase = 0): number {
  const cyclesPerSecond = Math.max(0.2, Math.abs(windSpeed) * 0.08)
  const raw = (time * cyclesPerSecond + phase / (Math.PI * 2)) % 1
  return raw < 0 ? raw + 1 : raw
}
