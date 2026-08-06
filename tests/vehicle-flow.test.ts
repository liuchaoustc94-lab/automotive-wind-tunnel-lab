import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { CAR_PRESETS, getFlowFacingYaw, type ModelForwardAxis } from '../src/lib/aero.ts'
import {
  AIRFLOW_FILAMENT_COUNT,
  AIRFLOW_RIBBON_COUNT,
  getAirflowFilamentProfile,
  getAirflowPulse,
  getAirflowRibbonProfile,
} from '../src/lib/airflowEffect.ts'
import { FlowField } from '../src/lib/flowField.ts'

function axisVector(axis: ModelForwardAxis): THREE.Vector3 {
  if (axis === '+x') return new THREE.Vector3(1, 0, 0)
  if (axis === '-x') return new THREE.Vector3(-1, 0, 0)
  if (axis === '+z') return new THREE.Vector3(0, 0, 1)
  return new THREE.Vector3(0, 0, -1)
}

test('all built-in car models face the airflow inlet after normalization', () => {
  const airflowFacing = new THREE.Vector3(-1, 0, 0)

  for (const preset of Object.values(CAR_PRESETS)) {
    const sourceForward = axisVector(preset.model.forwardAxis)
    sourceForward.applyAxisAngle(new THREE.Vector3(0, 1, 0), getFlowFacingYaw(preset.model))

    assert.ok(
      sourceForward.distanceTo(airflowFacing) < 1e-6,
      `${preset.key} should face -X, got ${sourceForward.toArray().join(',')}`,
    )
  }
})

test('the far-field flow contains a bounded time-varying gust', () => {
  const field = new FlowField({
    windSpeed: 20,
    yawAngle: 0,
    rideHeightOffset: 0,
    preset: CAR_PRESETS.model3,
  })
  const first = new THREE.Vector3()
  const later = new THREE.Vector3()

  field.sample(-10, 2, 1.2, 0, first)
  field.sample(-10, 2, 1.2, 1.2, later)

  assert.ok(first.distanceTo(later) > 1e-3, 'flow should change as simulation time advances')
  assert.ok(first.length() < 22, 'gust should remain a small perturbation of the base wind')
  assert.ok(later.length() < 22, 'gust should remain a small perturbation of the base wind')
})

test('the airflow effect lays out layered ribbons with a moving pulse', () => {
  const profiles = Array.from({ length: AIRFLOW_RIBBON_COUNT }, (_, index) =>
    getAirflowRibbonProfile(index, AIRFLOW_RIBBON_COUNT),
  )
  const uniqueHeights = new Set(profiles.map((profile) => profile.y.toFixed(3)))
  const uniqueDepths = new Set(profiles.map((profile) => profile.z.toFixed(3)))

  assert.equal(profiles.length, AIRFLOW_RIBBON_COUNT)
  assert.ok(uniqueHeights.size >= 4, 'airflow ribbons should cover multiple tunnel heights')
  assert.ok(uniqueDepths.size >= 4, 'airflow ribbons should cover multiple tunnel depths')

  const firstPulse = getAirflowPulse(0, 30, profiles[0].phase)
  const laterPulse = getAirflowPulse(0.8, 30, profiles[0].phase)
  assert.notEqual(firstPulse, laterPulse, 'airflow pulse should travel as simulation time advances')
  assert.ok(firstPulse >= 0 && firstPulse <= 1)
  assert.ok(laterPulse >= 0 && laterPulse <= 1)
})

test('the airflow effect fills the tunnel cross-section with dense fine filaments', () => {
  assert.ok(AIRFLOW_RIBBON_COUNT >= 18, 'broad airflow layers should be visibly dense')
  assert.ok(AIRFLOW_FILAMENT_COUNT >= 72, 'fine airflow filaments should fill the field')

  const profiles = Array.from({ length: AIRFLOW_FILAMENT_COUNT }, (_, index) =>
    getAirflowFilamentProfile(index, AIRFLOW_FILAMENT_COUNT),
  )
  const heights = profiles.map((profile) => profile.y)
  const depths = profiles.map((profile) => profile.z)
  const uniqueHeights = new Set(heights.map((height) => height.toFixed(2)))
  const uniqueDepths = new Set(depths.map((depth) => depth.toFixed(2)))

  assert.ok(uniqueHeights.size >= 8, 'fine filaments should span many vertical levels')
  assert.ok(uniqueDepths.size >= 10, 'fine filaments should span many depth levels')
  assert.ok(Math.max(...heights) - Math.min(...heights) > 4.5, 'filaments should span the tunnel height')
  assert.ok(Math.max(...depths) - Math.min(...depths) > 7, 'filaments should span the tunnel width')
})
