// 空气动力学参数与估算模型（工程近似，用于实时交互演示）

export type BuiltinPresetKey = 'model3' | 'ferrari' | 'concept' | 'cybertruck'
export type CarPresetKey = BuiltinPresetKey | 'custom'
export type ModelForwardAxis = '+x' | '-x' | '+z' | '-z'

export interface CarModelConfig {
  url: string
  rotationY: number
  axisHint: 'x' | 'z'
  forwardAxis: ModelForwardAxis
  keepNodes?: RegExp
  paintMaterial: RegExp
  wheelNodes: RegExp
}

export interface CarPreset {
  key: CarPresetKey
  name: string
  baseCd: number
  frontalArea: number // m²
  baseCl: number // 升力系数（正=升力，负=下压力）
  // 车身几何参数（米）——用于流场近似
  length: number
  width: number
  bodyHeight: number
  roofHeight: number
  rideHeight: number
  hoodLength: number
  cabinStart: number // 相对车长 0~1
  cabinEnd: number
  wheelRadius: number
  // GLB 模型配置
  model: CarModelConfig
  /*
    url: string
    rotationY: number // 将车头对齐到 -X 所需的 Y 轴旋转（弧度）
    axisHint: 'x' | 'z' // 车长方向所在轴
    keepNodes?: RegExp // 仅保留匹配的顶层节点（过滤场景杂物）
    paintMaterial: RegExp // 车漆材质名匹配
    wheelNodes: RegExp // 车轮节点名匹配
  }
*/
}

export const CAR_PRESETS: Record<BuiltinPresetKey, CarPreset> = {
  model3: {
    key: 'model3',
    name: '特斯拉 Model 3',
    baseCd: 0.23,
    frontalArea: 2.22,
    baseCl: 0.08,
    length: 4.69,
    width: 1.85,
    bodyHeight: 0.58,
    roofHeight: 1.44,
    rideHeight: 0.14,
    hoodLength: 0.28,
    cabinStart: 0.27,
    cabinEnd: 0.78, // 溜背：座舱后窗延伸至车尾
    wheelRadius: 0.33,
    model: {
      url: '/models/model3_scene.glb',
      rotationY: 0,
      axisHint: 'z',
      forwardAxis: '+z',
      keepNodes: /^Sketchfab_model$/,
      paintMaterial: /car.?paint/i,
      wheelNodes: /^wheel(\.\d+)?$/,
    },
  },
  ferrari: {
    key: 'ferrari',
    name: '法拉利 跑车',
    baseCd: 0.36,
    frontalArea: 1.9,
    baseCl: -0.08,
    length: 4.48,
    width: 1.98,
    bodyHeight: 0.5,
    roofHeight: 1.12,
    rideHeight: 0.1,
    hoodLength: 0.36,
    cabinStart: 0.36,
    cabinEnd: 0.68,
    wheelRadius: 0.33,
    model: {
      url: '/models/ferrari.glb',
      rotationY: 0,
      axisHint: 'z',
      forwardAxis: '-z',
      paintMaterial: /body|paint|main/i,
      wheelNodes: /^wheel_(rr|rl|fr|fl)$/i,
    },
  },
  concept: {
    key: 'concept',
    name: '概念轿跑',
    baseCd: 0.25,
    frontalArea: 2.0,
    baseCl: -0.02,
    length: 4.36,
    width: 1.95,
    bodyHeight: 0.52,
    roofHeight: 1.15,
    rideHeight: 0.11,
    hoodLength: 0.3,
    cabinStart: 0.3,
    cabinEnd: 0.72,
    wheelRadius: 0.35,
    model: {
      url: '/models/carconcept.glb',
      rotationY: 0,
      axisHint: 'z',
      forwardAxis: '+z',
      paintMaterial: /paint/i,
      wheelNodes: /^Wheel(Front|Rear)[LR]$/,
    },
  },
  cybertruck: {
    key: 'cybertruck',
    name: '特斯拉 Cybertruck',
    baseCd: 0.39,
    frontalArea: 2.95,
    baseCl: 0.15,
    length: 5.69,
    width: 2.03,
    bodyHeight: 0.9,
    roofHeight: 1.79,
    rideHeight: 0.35,
    hoodLength: 0.22,
    cabinStart: 0.22,
    cabinEnd: 0.75,
    wheelRadius: 0.42,
    model: {
      url: '/models/cybertruck_scene.glb',
      rotationY: 0,
      axisHint: 'z',
      forwardAxis: '+z',
      keepNodes: /^tesla_ct/i,
      paintMaterial: /body|steel|paint/i,
      wheelNodes: /(?!x)x/, // 该模型四轮为单节点且原点在车身中心，不做旋转
    },
  },
}

const flowFacingYaw: Record<ModelForwardAxis, number> = {
  '+x': Math.PI,
  '-x': 0,
  '+z': -Math.PI / 2,
  '-z': Math.PI / 2,
}

/** Return the Y rotation that makes the model's forward axis face the -X inlet. */
export function getFlowFacingYaw(model: Pick<CarModelConfig, 'forwardAxis' | 'rotationY'>): number {
  return flowFacingYaw[model.forwardAxis] + model.rotationY
}

export interface SimParams {
  preset: CarPresetKey
  windSpeed: number // m/s
  yawAngle: number // 度，偏航角
  rideHeight: number // 底盘离地间隙调节量 -0.06 ~ +0.10 m
  spoiler: boolean
  vizMode: 'particles' | 'streamlines' | 'airflow'
  carColor: string
  running: boolean
  // 自定义（上传）车型：preset === 'custom' 时生效
  customPreset: CarPreset | null
  customVersion: number // 版本号，翻转车头等重建信号
}

// 解析当前生效的车型预设（内置或自定义）
export function resolvePreset(p: Pick<SimParams, 'preset' | 'customPreset'>): CarPreset {
  if (p.preset !== 'custom') return CAR_PRESETS[p.preset]
  if (!p.customPreset) throw new Error('缺少自定义车型数据')
  return p.customPreset
}

export interface AeroResult {
  cd: number
  cl: number
  dragForce: number // N
  downforce: number // N（正=下压力）
  reynolds: number
  power: number // 克服阻力所需功率 kW
}

const RHO = 1.225 // kg/m³
const NU = 1.48e-5 // 运动粘度 m²/s

export function computeAero(p: SimParams): AeroResult {
  const preset = resolvePreset(p)
  // Cd 估算：基础值 + 偏航惩罚 + 尾翼 + 离地间隙
  const yawPenalty = 0.00055 * p.yawAngle * p.yawAngle
  const spoilerDrag = p.spoiler ? 0.025 : 0
  const ridePenalty = p.rideHeight * 0.35 // 升高底盘显著增加阻力
  const cd = Math.max(0.15, preset.baseCd + yawPenalty + spoilerDrag + ridePenalty)

  // Cl：尾翼产生下压力，偏航略微增加升力
  const spoilerLift = p.spoiler ? -0.32 : 0
  const cl = preset.baseCl + spoilerLift + Math.abs(p.yawAngle) * 0.002

  const v = p.windSpeed
  const q = 0.5 * RHO * v * v // 动压
  const dragForce = q * cd * preset.frontalArea
  const downforce = -q * cl * preset.frontalArea // 升力取反 → 下压力为正
  const reynolds = (v * preset.length) / NU
  const power = (dragForce * v) / 1000

  return { cd, cl, dragForce, downforce, reynolds, power }
}

export function formatReynolds(re: number): string {
  if (re >= 1e6) return (re / 1e6).toFixed(2) + ' ×10⁶'
  if (re >= 1e3) return (re / 1e3).toFixed(1) + ' ×10³'
  return re.toFixed(0)
}

// ---- 自定义（上传）车型的自动参数估算 ----

export interface BoxSize {
  x: number
  y: number
  z: number
}

export interface CustomCarEstimate {
  preset: CarPreset
  boxSize: BoxSize // 估算时使用的尺寸（若被归一化则为修正后的值）
  adjusted: boolean // 是否因尺寸量级异常被归一化到真实车长
}

// 从 GLB 包围盒尺寸估算完整车型参数（工程近似，单位：米）
export function estimateCustomPreset(name: string, rawSize: BoxSize): CustomCarEstimate {
  // 车长轴取包围盒最长边
  const zLong = rawSize.z > rawSize.x
  let length = zLong ? rawSize.z : rawSize.x
  let width = zLong ? rawSize.x : rawSize.z
  let totalHeight = rawSize.y
  let adjusted = false

  // 尺寸量级修正：若明显偏离真实车长（米），按 4.5m 车长归一化
  if (length < 1.2 || length > 12 || totalHeight < 0.3) {
    const s = 4.5 / length
    length = 4.5
    width *= s
    totalHeight *= s
    adjusted = true
  }

  // 经验比例（参考 Model 3 / Cybertruck 的量级）
  const wheelRadius = Math.max(0.18, totalHeight * 0.23)
  const rideHeight = wheelRadius * 0.4
  const bodyHeight = totalHeight * 0.45
  const roofHeight = Math.max(bodyHeight + 0.25, totalHeight - 0.02)

  const preset: CarPreset = {
    key: 'custom',
    name,
    baseCd: 0.3, // 默认 Cd（无风洞数据时按典型轿车取值）
    frontalArea: width * roofHeight * 0.8,
    baseCl: 0.03,
    length,
    width,
    bodyHeight,
    roofHeight,
    rideHeight,
    hoodLength: 0.3,
    cabinStart: 0.28,
    cabinEnd: 0.74,
    wheelRadius,
    model: {
      url: '',
      rotationY: 0, // 车头方向未知，默认假定朝 -X；可通过「翻转车头」修正
      axisHint: zLong ? 'z' : 'x',
      forwardAxis: zLong ? '-z' : '-x',
      paintMaterial: /paint|body/i,
      wheelNodes: /(?!)/, // 无法可靠识别车轮，不做车轮处理
    },
  }

  return { preset, boxSize: zLong ? { x: width, y: totalHeight, z: length } : { x: length, y: totalHeight, z: width }, adjusted }
}
