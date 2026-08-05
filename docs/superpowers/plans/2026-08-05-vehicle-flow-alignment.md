# Vehicle Flow Alignment and Airflow Visualization Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make every built-in and uploaded vehicle use an explicit flow-facing orientation and make the browser wind visualization visibly richer while preserving the existing side-wind control.

**Architecture:** Keep the tunnel coordinate system unchanged: air travels along world `+X`, so a zero-yaw vehicle front must point toward `-X`/the inlet. Add one pure orientation helper driven by each asset's declared forward axis, use it in GLB normalization, and cover all presets with a Node test. Extend `FlowField.sample()` with a deterministic, time-varying gust field and animate dashed streamline flow in the Three.js loop; do not introduce a CFD solver or new runtime dependency.

**Tech Stack:** React 19, TypeScript 5.9, Vite, Three.js, Node built-in test runner, the in-app browser.

## Global Constraints

- The tunnel inlet remains at negative X and the freestream remains positive X.
- At zero yaw, all built-in and custom default vehicles face the inlet; the yaw slider remains available for side-wind/relative-yaw scenarios.
- Airflow remains an explanatory engineering visualization, not a replacement for CFD or wind-tunnel measurements.
- Do not add a runtime dependency solely for testing.
- The existing custom GLB upload and flip-head workflow must continue to work.

---

### Task 1: Add failing orientation and airflow tests

**Files:**
- Create: `tests/vehicle-flow.test.ts`
- Test: `src/lib/aero.ts` and `src/lib/flowField.ts`

**Interfaces:**
- Consumes: `CAR_PRESETS`, `FlowField`, `getFlowFacingYaw`, and the model `forwardAxis` metadata that will be added in Task 2.
- Produces: deterministic red tests for orientation and time-varying airflow.

- [x] **Step 1: Write the failing test**

```ts
import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { CAR_PRESETS, getFlowFacingYaw } from '../src/lib/aero.ts'
import { FlowField } from '../src/lib/flowField.ts'

function rotateForward(axis: string, yaw: number): [number, number] {
  const source: Record<string, [number, number]> = {
    '+x': [1, 0],
    '-x': [-1, 0],
    '+z': [0, 1],
    '-z': [0, -1],
  }
  const [x, z] = source[axis]
  return [x * Math.cos(yaw) + z * Math.sin(yaw), -x * Math.sin(yaw) + z * Math.cos(yaw)]
}

test('all built-in vehicles face the inlet at zero yaw', () => {
  for (const preset of Object.values(CAR_PRESETS)) {
    const yaw = getFlowFacingYaw(preset.model)
    const [x, z] = rotateForward(preset.model.forwardAxis, yaw)
    assert.ok(Math.abs(x + 1) < 1e-6, `${preset.name} is not facing -X: ${x}`)
    assert.ok(Math.abs(z) < 1e-6, `${preset.name} is not aligned with X: ${z}`)
  }
})

test('flow field changes over time outside the wake', () => {
  const flow = new FlowField({
    windSpeed: 30,
    yawAngle: 0,
    rideHeightOffset: 0,
    preset: CAR_PRESETS.model3,
  })
  const atT0 = new THREE.Vector3()
  const atT1 = new THREE.Vector3()
  flow.sample(-10, 2, 1.2, 0, atT0)
  flow.sample(-10, 2, 1.2, 1.2, atT1)
  assert.notDeepEqual(atT0.toArray(), atT1.toArray())
  assert.ok(Math.abs(atT1.y) + Math.abs(atT1.z) > 0.01)
})
```

- [x] **Step 2: Run the tests to verify they fail for the missing behavior**

Run from `app/`:

```powershell
& 'C:\Users\chao.liu\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe' --experimental-strip-types --test tests/vehicle-flow.test.ts
```

Expected: FAIL because `forwardAxis`/`getFlowFacingYaw` do not exist and the current far-field flow is time-invariant.

---

### Task 2: Make model orientation explicit and flow-facing

**Files:**
- Modify: `src/lib/aero.ts:22-30,33-128,205-254`
- Modify: `src/lib/gltfCar.ts:59-90`
- Test: `tests/vehicle-flow.test.ts`

**Interfaces:**
- Consumes: existing `axisHint` and `rotationY` asset normalization settings.
- Produces: `ModelForwardAxis`, `forwardAxis` on every preset, and `getFlowFacingYaw(model)`.

- [x] **Step 1: Add explicit forward-axis metadata and the pure helper**

```ts
export type ModelForwardAxis = '+x' | '-x' | '+z' | '-z'

export function getFlowFacingYaw(model: Pick<CarPreset['model'], 'forwardAxis' | 'rotationY'>): number {
  const baseYaw: Record<ModelForwardAxis, number> = {
    '+x': Math.PI,
    '-x': 0,
    '+z': -Math.PI / 2,
    '-z': Math.PI / 2,
  }
  return baseYaw[model.forwardAxis] + model.rotationY
}
```

Declare the actual source forward axes as `+z` for Model 3, `-z` for Ferrari, and `+z` for the concept car and Cybertruck. The helper maps each source axis to the `-X` inlet. For custom uploads, default the declared axis to `-x`/`-z` according to the detected long axis, preserving the existing manual flip button.

- [x] **Step 2: Use the helper in `normalizeCar()`**

Replace the two independent rotation assignments with:

```ts
inner.rotation.y = getFlowFacingYaw(p.model)
```

This makes the final alignment rule shared by built-in and custom models rather than relying on scattered axis/rotation logic.

- [x] **Step 3: Run the orientation test**

Run the focused Node test again. Expected: the orientation assertion passes; the time-varying airflow assertion remains red until Task 3.

---

### Task 3: Add stronger time-varying airflow and animated streamlines

**Files:**
- Modify: `src/lib/flowField.ts:90-159`
- Modify: `src/components/WindTunnelScene.tsx:203-279,329-430`
- Test: `tests/vehicle-flow.test.ts`

**Interfaces:**
- Consumes: existing `FlowField.sample()` and particle/streamline buffers.
- Produces: deterministic gust variation, stronger wake motion, and moving dashed streamlines.

- [x] **Step 1: Add a bounded deterministic gust field**

Add small sinusoidal velocity components before SDF deflection, scaled by `windSpeed`, so distant particles visibly move without changing the average inlet direction. Keep the gust bounded below 10% of freestream speed and leave the existing SDF/wake logic intact.

- [x] **Step 2: Increase wake readability without changing the metric model**

Keep the existing wake loss formula but increase the visual turbulence contribution modestly and preserve the existing speed-based blue-to-red color mapping.

- [x] **Step 3: Convert static streamline material to dashed animated material**

Use `THREE.LineDashedMaterial`, call `computeLineDistances()` after building each `LineSegments`, keep the existing streamlines toggle, and update `dashOffset` from `simTime` in the render loop.

- [x] **Step 4: Run the focused tests**

Run the Node test command from Task 1. Expected: both tests pass.

---

### Task 4: Repair current JSX and React lifecycle issues

**Files:**
- Modify: `src/pages/Home.tsx:204-300`
- Modify: `src/components/WindTunnelScene.tsx:106-128`

**Interfaces:**
- Consumes: current custom upload panel and Three.js scene state.
- Produces: compilable JSX and lint-compliant ref synchronization without changing user-visible controls.

- [x] **Step 1: Remove the extra early panel closing tag**

Keep the car-color block inside the first left-panel card so the card has one opening and one closing `<div>`.

- [x] **Step 2: Move ref writes into effects**

Synchronize `paramsRef`, `viewRef`, `onLoadingRef`, and `customBufferRef` inside effects declared before the one-time scene effect; do not mutate refs during render.

- [x] **Step 3: Run TypeScript and lint**

```powershell
& 'C:\Users\chao.liu\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe' '.\node_modules\typescript\bin\tsc' -b
& 'C:\Users\chao.liu\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe' '.\node_modules\eslint\bin\eslint.js' .
```

Expected: TypeScript exits 0; lint has no errors from the project files. Existing generated shadcn UI rules will be fixed only if they remain part of the lint command's failure set.

---

### Task 5: Browser smoke test and production build

**Files:**
- Modify: `package.json` only if a reproducible `test` script is needed after the direct Node test is verified.

- [x] **Step 1: Start the Vite dev server**

Run `vite` on port 3000 using the bundled Node executable and keep the process alive for browser testing.

- [x] **Step 2: Inspect the app in the in-app browser**

Navigate to `http://localhost:3000/`, reload after code changes, and verify:

1. The Model 3, Ferrari, concept, and Cybertruck all present their front toward the inlet/left side at zero yaw.
2. Particle mode shows continuous movement and visible colored velocity variation.
3. Streamline mode shows moving dashes and a visible wake behind the vehicle.
4. Pause/resume, vehicle switching, yaw, spoiler, and view presets remain interactive.

- [x] **Step 3: Run the production build**

Run the direct Vite build command after TypeScript/lint pass and record any remaining plugin/dependency issue separately from source failures.

- [x] **Step 4: Preserve validation artifacts**

Keep `tests/vehicle-flow.test.ts` and the plan document. Do not commit `node_modules`, generated build output, or browser screenshots unless explicitly requested.
