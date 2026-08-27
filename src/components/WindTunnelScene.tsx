import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { resolvePreset, type SimParams } from '../lib/aero'
import { loadCustomCar, loadRealCar, type RealCar } from '../lib/gltfCar'
import { buildSpoiler } from '../lib/carModel'
import { FlowField } from '../lib/flowField'
import {
  AIRFLOW_FILAMENT_COUNT,
  AIRFLOW_RIBBON_COUNT,
  getAirflowFilamentProfile,
  getAirflowPulse,
  getAirflowRibbonProfile,
} from '../lib/airflowEffect'

// 风洞域尺寸
const INLET_X = -14
const OUTLET_X = 22
const TUNNEL_H = 6
const TUNNEL_W = 10
const PARTICLE_COUNT = 8000
const AIRFLOW_SAMPLE_COUNT = 72
const AIRFLOW_FILAMENT_SAMPLE_COUNT = 180

// 相机预设视角（复用向量对象，避免动画循环内每帧分配）
const CAMERA_PRESETS = {
  side: new THREE.Vector3(0, 1.6, 13.5),
  top: new THREE.Vector3(0.5, 16, 0.01),
  rear: new THREE.Vector3(11, 2.6, 4),
  front34: new THREE.Vector3(-9, 3.4, 8.5),
} satisfies Record<Exclude<ViewPreset, 'free'>, THREE.Vector3>
const CAMERA_FOCUS = new THREE.Vector3(0, 1, 0)

export type ViewPreset = 'free' | 'side' | 'top' | 'rear' | 'front34'

interface Props {
  params: SimParams
  view: ViewPreset
  onLoadingChange?: (loading: boolean) => void
  customBuffer?: ArrayBuffer | null
}

// 速度 → 颜色（蓝→青→绿→黄→红）
const tmpColor = new THREE.Color()
function speedColor(speed: number, U: number, target: Float32Array, idx: number) {
  const t = Math.min(1.25, speed / Math.max(1, U)) / 1.25
  const hue = (1 - t) * 0.68 // 0.68=蓝 → 0=红
  tmpColor.setHSL(hue, 0.95, 0.42 + t * 0.16)
  target[idx] = tmpColor.r
  target[idx + 1] = tmpColor.g
  target[idx + 2] = tmpColor.b
}

function buildAirflowGeometry(): THREE.BufferGeometry {
  const vertexCount = AIRFLOW_RIBBON_COUNT * AIRFLOW_SAMPLE_COUNT * 2
  const positions = new Float32Array(vertexCount * 3)
  const uvs = new Float32Array(vertexCount * 2)
  const phases = new Float32Array(vertexCount)
  const indices: number[] = []
  let vertexPtr = 0

  for (let ribbonIndex = 0; ribbonIndex < AIRFLOW_RIBBON_COUNT; ribbonIndex++) {
    const profile = getAirflowRibbonProfile(ribbonIndex, AIRFLOW_RIBBON_COUNT)
    for (let step = 0; step < AIRFLOW_SAMPLE_COUNT; step++) {
      const progress = step / (AIRFLOW_SAMPLE_COUNT - 1)
      const x = INLET_X + 0.35 + progress * (OUTLET_X - INLET_X - 0.7)
      const centerY = profile.y + Math.sin(x * 0.38 + profile.phase) * 0.06
      const centerZ = profile.z + Math.sin(x * 0.24 + profile.phase) * 0.18
      const halfWidth = profile.width * (0.86 + Math.sin(x * 0.16 + profile.phase) * 0.12)
      const left = vertexPtr
      const right = vertexPtr + 1

      positions.set([x, centerY - halfWidth, centerZ], vertexPtr * 3)
      positions.set([x, centerY + halfWidth, centerZ], (vertexPtr + 1) * 3)
      uvs.set([progress, 0], vertexPtr * 2)
      uvs.set([progress, 1], (vertexPtr + 1) * 2)
      phases[vertexPtr] = profile.phase
      phases[vertexPtr + 1] = profile.phase
      vertexPtr += 2

      if (step > 0) {
        const previousLeft = left - 2
        const previousRight = right - 2
        indices.push(previousLeft, previousRight, left, previousRight, right, left)
      }
    }
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1))
  geometry.setIndex(indices)
  return geometry
}

function buildAirflowFilamentGeometry(flow: FlowField): THREE.BufferGeometry {
  const positions: number[] = []
  const phases: number[] = []
  const progresses: number[] = []
  const intensities: number[] = []
  const velocity = new THREE.Vector3()
  const stepLen = 0.18

  for (let filamentIndex = 0; filamentIndex < AIRFLOW_FILAMENT_COUNT; filamentIndex++) {
    const profile = getAirflowFilamentProfile(filamentIndex, AIRFLOW_FILAMENT_COUNT)
    let x = INLET_X + 0.25
    let y = profile.y
    let z = profile.z

    for (let step = 0; step < AIRFLOW_FILAMENT_SAMPLE_COUNT - 1; step++) {
      flow.sample(x, y, z, 0, velocity)
      const speed = velocity.length()
      if (speed < 1e-4) break

      const nx = x + (velocity.x / speed) * stepLen
      const ny = THREE.MathUtils.clamp(
        y + (velocity.y / speed) * stepLen,
        0.08,
        TUNNEL_H - 0.08,
      )
      const nz = THREE.MathUtils.clamp(
        z + (velocity.z / speed) * stepLen,
        -TUNNEL_W / 2 + 0.08,
        TUNNEL_W / 2 - 0.08,
      )
      const progress = step / (AIRFLOW_FILAMENT_SAMPLE_COUNT - 1)
      const intensity = Math.min(1.3, Math.max(0.3, speed / 30)) * profile.intensity

      if (flow.carSDF(x, y, z) >= 0.02 && flow.carSDF(nx, ny, nz) >= 0.02) {
        positions.push(x, y, z, nx, ny, nz)
        phases.push(profile.phase, profile.phase)
        progresses.push(progress, progress + 1 / (AIRFLOW_FILAMENT_SAMPLE_COUNT - 1))
        intensities.push(intensity, intensity)
      }

      x = nx
      y = ny
      z = nz
      if (x > OUTLET_X) break
    }
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('aPhase', new THREE.Float32BufferAttribute(phases, 1))
  geometry.setAttribute('aProgress', new THREE.Float32BufferAttribute(progresses, 1))
  geometry.setAttribute('aIntensity', new THREE.Float32BufferAttribute(intensities, 1))
  return geometry
}

function buildTunnel(scene: THREE.Scene): THREE.Group {
  const g = new THREE.Group()

  // 地面
  const floorMat = new THREE.MeshStandardMaterial({ color: 0x14161c, roughness: 0.85, metalness: 0.2 })
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, TUNNEL_W + 8), floorMat)
  floor.rotation.x = -Math.PI / 2
  floor.position.set(4, 0, 0)
  floor.receiveShadow = true
  g.add(floor)

  // 地面网格
  const grid = new THREE.GridHelper(48, 48, 0x2a4a6a, 0x1c2433)
  grid.position.set(4, 0.01, 0)
  ;(grid.material as THREE.Material).transparent = true
  ;(grid.material as THREE.Material).opacity = 0.55
  g.add(grid)

  // 侧墙（半透明）
  const wallMat = new THREE.MeshPhysicalMaterial({
    color: 0x2a3547,
    transparent: true,
    opacity: 0.08,
    roughness: 0.1,
    metalness: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  })
  for (const side of [-1, 1]) {
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(48, TUNNEL_H), wallMat)
    wall.rotation.y = Math.PI / 2
    wall.position.set(4, TUNNEL_H / 2, (side * TUNNEL_W) / 2)
    g.add(wall)
  }

  // 入口/出口框架
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x3a4a63,
    roughness: 0.4,
    metalness: 0.7,
    emissive: 0x1a2a40,
    emissiveIntensity: 0.4,
  })
  for (const fx of [INLET_X, OUTLET_X]) {
    const frame = new THREE.Group()
    const mkBar = (w: number, h: number, d: number, x: number, y: number, z: number) => {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), frameMat)
      bar.position.set(x, y, z)
      frame.add(bar)
    }
    mkBar(0.25, 0.25, TUNNEL_W + 0.5, 0, TUNNEL_H, 0) // 顶梁
    mkBar(0.25, TUNNEL_H, 0.25, 0, TUNNEL_H / 2, TUNNEL_W / 2)
    mkBar(0.25, TUNNEL_H, 0.25, 0, TUNNEL_H / 2, -TUNNEL_W / 2)
    frame.position.x = fx
    g.add(frame)
  }

  // 风速方向指示箭头（入口处）
  const arrowMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.7 })
  for (let i = -1; i <= 1; i++) {
    const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.6, 8), arrowMat)
    arrow.rotation.z = -Math.PI / 2
    arrow.position.set(INLET_X - 1.2, 2.5 + i * 1.2, -TUNNEL_W / 2 - 0.8)
    g.add(arrow)
  }

  scene.add(g)
  return g
}

export default function WindTunnelScene({ params, view, onLoadingChange, customBuffer }: Props) {
  const mountRef = useRef<HTMLDivElement>(null)
  const paramsRef = useRef(params)
  const viewRef = useRef(view)

  const onLoadingRef = useRef(onLoadingChange)

  const customBufferRef = useRef(customBuffer)

  useEffect(() => {
    paramsRef.current = params
  }, [params])

  useEffect(() => {
    viewRef.current = view
  }, [view])

  useEffect(() => {
    onLoadingRef.current = onLoadingChange
  }, [onLoadingChange])

  useEffect(() => {
    customBufferRef.current = customBuffer
  }, [customBuffer])

  const sceneStateRef = useRef<{
    car: RealCar | null
    spoiler: THREE.Group | null
    flow: FlowField
    rebuildCar: () => void
    rebuildStreamlines: () => void
    rebuildAirflowFilaments: () => void
  } | null>(null)

  // 主场景：只初始化一次
  useEffect(() => {
    const mount = mountRef.current
    if (!mount) return

    const renderer = new THREE.WebGLRenderer({ antialias: true })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.setSize(mount.clientWidth, mount.clientHeight)
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFShadowMap
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.1
    mount.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    scene.background = new THREE.Color(0x0a0c12)
    scene.fog = new THREE.Fog(0x0a0c12, 30, 75)

    const camera = new THREE.PerspectiveCamera(50, mount.clientWidth / mount.clientHeight, 0.1, 200)
    camera.position.set(-8, 4.5, 10)

    const controls = new OrbitControls(camera, renderer.domElement)
    controls.target.set(0, 1, 0)
    controls.enableDamping = true
    controls.dampingFactor = 0.06
    controls.maxPolarAngle = Math.PI / 2 + 0.05
    controls.minDistance = 4
    controls.maxDistance = 45

    // 灯光
    scene.add(new THREE.HemisphereLight(0x8fb8dd, 0x14161c, 0.85))
    const dirLight = new THREE.DirectionalLight(0xffffff, 1.6)
    dirLight.position.set(-6, 12, 8)
    dirLight.castShadow = true
    dirLight.shadow.mapSize.set(2048, 2048)
    dirLight.shadow.camera.left = -12
    dirLight.shadow.camera.right = 12
    dirLight.shadow.camera.top = 12
    dirLight.shadow.camera.bottom = -12
    scene.add(dirLight)
    const rim = new THREE.DirectionalLight(0x66aaff, 0.7)
    rim.position.set(10, 6, -10)
    scene.add(rim)

    buildTunnel(scene)

    // ---- 流场 ----
    const mkFlowCfg = (p: SimParams) => ({
      windSpeed: p.windSpeed,
      yawAngle: p.yawAngle,
      rideHeightOffset: p.rideHeight,
      preset: resolvePreset(p),
    })
    const flow = new FlowField(mkFlowCfg(paramsRef.current))

    // ---- 粒子流（拖尾线段）----
    const positions = new Float32Array(PARTICLE_COUNT * 2 * 3)
    const colors = new Float32Array(PARTICLE_COUNT * 2 * 3)
    const pPrev = new Float32Array(PARTICLE_COUNT * 3)
    const pCur = new Float32Array(PARTICLE_COUNT * 3)
    const pAge = new Float32Array(PARTICLE_COUNT)

    const spawn = (i: number, randomX = false) => {
      const x = randomX ? INLET_X + Math.random() * (OUTLET_X - INLET_X) : INLET_X + Math.random() * 0.5
      const y = 0.08 + Math.random() * (TUNNEL_H - 0.3)
      const z = (Math.random() - 0.5) * (TUNNEL_W - 0.6)
      pCur[i * 3] = x
      pCur[i * 3 + 1] = y
      pCur[i * 3 + 2] = z
      pPrev[i * 3] = x
      pPrev[i * 3 + 1] = y
      pPrev[i * 3 + 2] = z
      pAge[i] = 0
    }
    for (let i = 0; i < PARTICLE_COUNT; i++) spawn(i, true)

    const particleGeo = new THREE.BufferGeometry()
    particleGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    particleGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    const particleMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.6,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
    const particleLines = new THREE.LineSegments(particleGeo, particleMat)
    particleLines.frustumCulled = false
    scene.add(particleLines)

    // ---- 流线组 ----
    const streamlineGroup = new THREE.Group()
    let streamlineMaterial: THREE.LineDashedMaterial | null = null
    scene.add(streamlineGroup)

    // ---- 透光气流带：用连续的带状面表现气流主体，并以 shader 脉冲向出口推进 ----
    const airflowGeometry = buildAirflowGeometry()
    const airflowMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPulse: { value: 0 },
        uSpeed: { value: 1 },
        uOpacity: { value: 1 },
      },
      vertexShader: `
        uniform float uTime;
        uniform float uSpeed;
        attribute float aPhase;
        varying vec2 vUv;
        varying float vPhase;

        void main() {
          vUv = uv;
          vPhase = aPhase;
          vec3 p = position;
          p.y += sin(p.x * 0.42 + uTime * 0.32 * uSpeed + aPhase) * 0.04;
          p.z += cos(p.x * 0.25 + uTime * 0.24 * uSpeed + aPhase) * 0.035;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uPulse;
        uniform float uOpacity;
        varying vec2 vUv;
        varying float vPhase;

        void main() {
          float edge = 1.0 - smoothstep(0.16, 0.5, abs(vUv.y - 0.5));
          float pulse = 0.5 + 0.5 * sin((vUv.x - uPulse + vPhase * 0.08) * 26.0);
          float headFade = smoothstep(0.0, 0.08, vUv.x);
          float tailFade = 1.0 - smoothstep(0.84, 1.0, vUv.x);
          float alpha = (0.045 + 0.2 * pulse) * edge * headFade * tailFade * uOpacity;
          vec3 color = mix(vec3(0.12, 0.68, 1.0), vec3(0.48, 0.3, 1.0), vUv.y);
          gl_FragColor = vec4(color, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    })
    const airflowSurface = new THREE.Mesh(airflowGeometry, airflowMaterial)
    airflowSurface.frustumCulled = false
    let airflowFilamentGeometry = buildAirflowFilamentGeometry(flow)
    const airflowFilamentMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPulse: { value: 0 },
        uSpeed: { value: 1 },
        uOpacity: { value: 1 },
      },
      vertexShader: `
        uniform float uTime;
        uniform float uSpeed;
        attribute float aPhase;
        attribute float aProgress;
        attribute float aIntensity;
        varying float vPhase;
        varying float vProgress;
        varying float vIntensity;

        void main() {
          vPhase = aPhase;
          vProgress = aProgress;
          vIntensity = aIntensity;
          vec3 p = position;
          p.y += sin(p.x * 0.58 + uTime * 0.45 * uSpeed + aPhase) * 0.022;
          p.z += cos(p.x * 0.37 + uTime * 0.35 * uSpeed + aPhase) * 0.022;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uPulse;
        uniform float uOpacity;
        varying float vPhase;
        varying float vProgress;
        varying float vIntensity;

        void main() {
          float travel = fract(vProgress - uPulse + vPhase * 0.015);
          float pulse = exp(-pow(abs((travel - 0.08) / 0.12), 2.0));
          float shimmer = 0.55 + 0.45 * sin((vProgress - uPulse) * 36.0 + vPhase * 2.0);
          float alpha = (0.1 + 0.3 * pulse + 0.04 * shimmer) * vIntensity * uOpacity;
          vec3 color = mix(vec3(0.1, 0.62, 1.0), vec3(0.78, 0.94, 1.0), clamp(vIntensity - 0.55, 0.0, 0.6));
          gl_FragColor = vec4(color, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    const airflowFilaments = new THREE.LineSegments(airflowFilamentGeometry, airflowFilamentMaterial)
    airflowFilaments.frustumCulled = false
    airflowFilaments.renderOrder = 2
    const airflowFilamentGlowMaterial = new THREE.LineBasicMaterial({
      color: 0x55d9ff,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
    const airflowFilamentGlow = new THREE.LineSegments(airflowFilamentGeometry, airflowFilamentGlowMaterial)
    airflowFilamentGlow.frustumCulled = false
    airflowFilamentGlow.renderOrder = 1

    const rebuildAirflowFilaments = () => {
      flow.update(mkFlowCfg(paramsRef.current))
      const nextGeometry = buildAirflowFilamentGeometry(flow)
      const previousGeometry = airflowFilamentGeometry
      airflowFilamentGeometry = nextGeometry
      airflowFilaments.geometry = nextGeometry
      airflowFilamentGlow.geometry = nextGeometry
      previousGeometry.dispose()
    }

    const airflowGroup = new THREE.Group()
    airflowGroup.add(airflowFilamentGlow)
    airflowGroup.add(airflowSurface)
    airflowGroup.add(airflowFilaments)
    airflowGroup.visible = paramsRef.current.vizMode === 'airflow'
    scene.add(airflowGroup)

    const rebuildStreamlines = () => {
      for (const child of streamlineGroup.children) {
        if (child instanceof THREE.LineSegments) child.geometry.dispose()
      }
      streamlineMaterial?.dispose()
      streamlineGroup.clear()
      const p = paramsRef.current
      const U = Math.max(1, p.windSpeed)
      const seedsY = 10
      const seedsZ = 15
      const steps = 160
      const stepLen = 0.14
      const v = new THREE.Vector3()
      const linePos = new Float32Array(seedsY * seedsZ * (steps - 1) * 2 * 3)
      const lineCol = new Float32Array(seedsY * seedsZ * (steps - 1) * 2 * 3)
      let ptr = 0
      let cptr = 0
      for (let iy = 0; iy < seedsY; iy++) {
        for (let iz = 0; iz < seedsZ; iz++) {
          let x = INLET_X + 0.3
          let y = 0.25 + (iy / (seedsY - 1)) * (TUNNEL_H - 0.7)
          let z = -TUNNEL_W / 2 + 0.4 + (iz / (seedsZ - 1)) * (TUNNEL_W - 0.8)
          for (let s = 0; s < steps - 1; s++) {
            flow.sample(x, y, z, 0, v)
            const sp = v.length()
            if (sp < 1e-4) break
            const nx = x + (v.x / sp) * stepLen
            const ny = Math.max(0.02, y + (v.y / sp) * stepLen)
            const nz = z + (v.z / sp) * stepLen
            linePos[ptr++] = x
            linePos[ptr++] = y
            linePos[ptr++] = z
            linePos[ptr++] = nx
            linePos[ptr++] = ny
            linePos[ptr++] = nz
            speedColor(sp, U, lineCol, cptr)
            speedColor(sp, U, lineCol, cptr + 3)
            cptr += 6
            x = nx
            y = ny
            z = nz
            if (x > OUTLET_X || flow.carSDF(x, y, z) < 0.02) break // 到达出口或撞上车身则终止该流线
          }
        }
      }
      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.BufferAttribute(linePos.subarray(0, ptr), 3))
      geo.setAttribute('color', new THREE.BufferAttribute(lineCol.subarray(0, cptr), 3))
      const mat = new THREE.LineDashedMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        dashSize: 0.08,
        gapSize: 0.06,
      })
      const lines = new THREE.LineSegments(geo, mat)
      lines.computeLineDistances()
      lines.frustumCulled = false
      streamlineGroup.add(lines)
      streamlineMaterial = mat
    }

    // ---- 车辆（真实 GLB 模型，异步加载）----
    let car: RealCar | null = null
    let spoiler: THREE.Group | null = null
    let carLoadSeq = 0
    const rebuildCar = () => {
      const seq = ++carLoadSeq
      // 移除旧车
      if (car) scene.remove(car.group)
      if (spoiler) scene.remove(spoiler)
      car = null
      spoiler = null
      if (sceneStateRef.current) {
        sceneStateRef.current.car = null
        sceneStateRef.current.spoiler = null
      }
      onLoadingRef.current?.(true)

      const preset = resolvePreset(paramsRef.current)
      const loadPromise =
        preset.key === 'custom' && customBufferRef.current
          ? loadCustomCar(preset, customBufferRef.current)
          : loadRealCar(preset)
      loadPromise
        .then((realCar) => {
          if (seq !== carLoadSeq) return // 已被更新的请求取代
          car = realCar
          scene.add(car.group)
          spoiler = buildSpoiler(preset)
          scene.add(spoiler)
          const p = paramsRef.current
          for (const m of car.paintMaterials) m.color.set(p.carColor)
          lastPaintColor = p.carColor
          spoiler.visible = p.spoiler
          if (sceneStateRef.current) {
            sceneStateRef.current.car = car
            sceneStateRef.current.spoiler = spoiler
          }
          onLoadingRef.current?.(false)
        })
        .catch((err) => {
          console.error('车辆模型加载失败', err)
          if (seq === carLoadSeq) onLoadingRef.current?.(false)
        })
    }
    rebuildCar()
    rebuildStreamlines()

    sceneStateRef.current = {
      car: null,
      spoiler: null,
      flow,
      rebuildCar,
      rebuildStreamlines,
      rebuildAirflowFilaments,
    }

    // ---- 动画循环 ----
    const vel = new THREE.Vector3()
    let lastTime = performance.now()
    let simTime = 0
    let lastPaintColor = ''
    let raf = 0

    const animate = () => {
      raf = requestAnimationFrame(animate)
      const now = performance.now()
      const dt = Math.min(0.05, (now - lastTime) / 1000)
      lastTime = now
      const p = paramsRef.current

      // 同步流场与车辆状态
      flow.update(mkFlowCfg(p))
      if (car) {
        car.group.rotation.y = (p.yawAngle * Math.PI) / 180
        car.group.position.y = p.rideHeight
        if (spoiler) {
          spoiler.visible = p.spoiler
          spoiler.rotation.y = car.group.rotation.y
          spoiler.position.y = p.rideHeight
        }
        // 车漆色值解析有一定开销，仅在变化时应用
        if (p.carColor !== lastPaintColor) {
          lastPaintColor = p.carColor
          for (const m of car.paintMaterials) m.color.set(p.carColor)
        }
        // 风洞试验中车辆静止固定，轮胎不转动
      }

      const showParticles = p.vizMode === 'particles'
      const showStreamlines = p.vizMode === 'streamlines'
      const showAirflow = p.vizMode === 'airflow'
      particleLines.visible = showParticles
      streamlineGroup.visible = showStreamlines
      airflowGroup.visible = showAirflow
      if (streamlineMaterial) streamlineMaterial.dashOffset = -simTime * 0.85
      airflowMaterial.uniforms.uTime.value = simTime
      airflowMaterial.uniforms.uPulse.value = getAirflowPulse(simTime, p.windSpeed)
      airflowMaterial.uniforms.uSpeed.value = Math.max(0.2, p.windSpeed / 30)
      airflowFilamentMaterial.uniforms.uTime.value = simTime
      airflowFilamentMaterial.uniforms.uPulse.value = getAirflowPulse(simTime, p.windSpeed, 0.4)
      airflowFilamentMaterial.uniforms.uSpeed.value = Math.max(0.2, p.windSpeed / 30)
      airflowFilamentGlowMaterial.opacity = 0.28 + getAirflowPulse(simTime, p.windSpeed, 1.1) * 0.22

      if (p.running && showParticles) {
        simTime += dt
        const timeScale = 0.55 // 视觉时间缩放
        for (let i = 0; i < PARTICLE_COUNT; i++) {
          const ix = i * 3
          const x = pCur[ix]
          const y = pCur[ix + 1]
          const z = pCur[ix + 2]
          flow.sample(x, y, z, simTime, vel)
          pPrev[ix] = x
          pPrev[ix + 1] = y
          pPrev[ix + 2] = z
          const nx = x + vel.x * dt * timeScale
          const ny = y + vel.y * dt * timeScale
          const nz = z + vel.z * dt * timeScale
          pCur[ix] = nx
          pCur[ix + 1] = ny
          pCur[ix + 2] = nz
          pAge[i] += dt

          const sp = vel.length()
          const ci = i * 6
          speedColor(sp, Math.max(1, p.windSpeed), colors, ci)
          colors[ci + 3] = colors[ci]
          colors[ci + 4] = colors[ci + 1]
          colors[ci + 5] = colors[ci + 2]

          if (
            nx > OUTLET_X ||
            ny < -0.1 ||
            ny > TUNNEL_H + 0.5 ||
            Math.abs(nz) > TUNNEL_W / 2 + 0.5 ||
            pAge[i] > 25 ||
            flow.carSDF(nx, ny, nz) < -0.25
          ) {
            spawn(i)
          }

          const pi = i * 6
          positions[pi] = pPrev[ix]
          positions[pi + 1] = pPrev[ix + 1]
          positions[pi + 2] = pPrev[ix + 2]
          positions[pi + 3] = pCur[ix]
          positions[pi + 4] = pCur[ix + 1]
          positions[pi + 5] = pCur[ix + 2]
        }
        particleGeo.attributes.position.needsUpdate = true
        particleGeo.attributes.color.needsUpdate = true
      } else if (p.running && !showParticles) {
        simTime += dt
      }

      // 相机预设
      const v = viewRef.current
      if (v !== 'free') {
        const target = CAMERA_PRESETS[v]
        if (target) {
          camera.position.lerp(target, 0.08)
          controls.target.lerp(CAMERA_FOCUS, 0.1)
        }
      }

      controls.update()
      renderer.render(scene, camera)
    }
    animate()

    const onResize = () => {
      const w = mount.clientWidth
      const h = mount.clientHeight
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setSize(w, h)
    }
    const ro = new ResizeObserver(onResize)
    ro.observe(mount)

    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      controls.dispose()
      renderer.dispose()
      particleGeo.dispose()
      particleMat.dispose()
      for (const child of streamlineGroup.children) {
        if (child instanceof THREE.LineSegments) child.geometry.dispose()
      }
      streamlineMaterial?.dispose()
      airflowGeometry.dispose()
      airflowMaterial.dispose()
      airflowFilamentGeometry.dispose()
      airflowFilamentMaterial.dispose()
      airflowFilamentGlowMaterial.dispose()
      mount.removeChild(renderer.domElement)
      sceneStateRef.current = null
    }
  }, [])

  // 车型变化 → 重建车辆与流线（含自定义车型的翻转/重传信号）
  useEffect(() => {
    const s = sceneStateRef.current
    if (!s) return
    s.rebuildCar()
    s.rebuildStreamlines()
    s.rebuildAirflowFilaments()
  }, [params.preset, params.customVersion])

  // 影响流线的参数变化 → 重算流线
  useEffect(() => {
    const s = sceneStateRef.current
    if (!s) return
    const t = setTimeout(() => {
      s.rebuildStreamlines()
      s.rebuildAirflowFilaments()
    }, 120)
    return () => clearTimeout(t)
  }, [params.yawAngle, params.rideHeight, params.windSpeed, params.vizMode])

  return <div ref={mountRef} className="h-full w-full" />
}
