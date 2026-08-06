export const AIRFLOW_RIBBON_COUNT = 24
export const AIRFLOW_FILAMENT_COUNT = 192

export interface AirflowRibbonProfile {
  y: number
  z: number
  width: number
  phase: number
}

export interface AirflowFilamentProfile extends AirflowRibbonProfile {
  intensity: number
}

function getCrossSectionPosition(index: number, count: number) {
  const safeCount = Math.max(1, Math.floor(count))
  const safeIndex = Math.min(Math.max(0, Math.floor(index)), safeCount - 1)
  const columns = Math.max(1, Math.ceil(Math.sqrt(safeCount * 1.5)))
  const rows = Math.max(1, Math.ceil(safeCount / columns))
  const column = safeIndex % columns
  const row = Math.floor(safeIndex / columns)

  return {
    safeIndex,
    columns,
    rows,
    column,
    row,
    verticalProgress: rows === 1 ? 0.5 : (row + 0.5) / rows,
    depthProgress: columns === 1 ? 0.5 : (column + 0.5) / columns,
  }
}

export function getAirflowRibbonProfile(index: number, count = AIRFLOW_RIBBON_COUNT): AirflowRibbonProfile {
  const position = getCrossSectionPosition(index, count)
  const depth = position.depthProgress * 2 - 1

  return {
    y: 0.28 + position.verticalProgress * 5.25,
    z: depth * 4.3,
    width: 0.055 + (1 - Math.abs(depth)) * 0.025,
    phase: position.safeIndex * 0.47 + position.row * 0.13,
  }
}

export function getAirflowFilamentProfile(
  index: number,
  count = AIRFLOW_FILAMENT_COUNT,
): AirflowFilamentProfile {
  const position = getCrossSectionPosition(index, count)
  const depth = position.depthProgress * 2 - 1

  return {
    y: 0.28 + position.verticalProgress * 5.25,
    z: depth * 4.3,
    width: 0.012 + (1 - Math.abs(depth)) * 0.008,
    phase: position.safeIndex * 0.31 + position.row * 0.19,
    intensity: 0.74 + ((position.safeIndex * 17) % 11) / 42,
  }
}

export function getAirflowPulse(time: number, windSpeed: number, phase = 0): number {
  const cyclesPerSecond = Math.max(0.2, Math.abs(windSpeed) * 0.08)
  const raw = (time * cyclesPerSecond + phase / (Math.PI * 2)) % 1
  return raw < 0 ? raw + 1 : raw
}
