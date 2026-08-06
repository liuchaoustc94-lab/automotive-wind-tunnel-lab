import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js'
import { estimateCustomPreset, getFlowFacingYaw, type CarPreset } from './aero'

export interface RealCar {
  group: THREE.Group
  paintMaterials: THREE.MeshStandardMaterial[]
  wheels: THREE.Object3D[]
}

let dracoLoader: DRACOLoader | null = null
const gltfLoader = new GLTFLoader()
const cache = new Map<string, THREE.Group>()
// 自定义（上传）模型缓存：按 ArrayBuffer 引用缓存解析后的场景，避免翻转车头等重建时重复解析
const customSceneCache = new WeakMap<ArrayBuffer, THREE.Group>()

function getLoader(): GLTFLoader {
  if (!dracoLoader) {
    dracoLoader = new DRACOLoader()
    dracoLoader.setDecoderPath('/draco/gltf/')
    gltfLoader.setDRACOLoader(dracoLoader)
  }
  return gltfLoader
}

async function loadGLB(url: string): Promise<THREE.Group> {
  const cached = cache.get(url)
  if (cached) return cached
  const loader = getLoader()
  const gltf = await loader.loadAsync(url)
  cache.set(url, gltf.scene)
  return gltf.scene
}

// 加载真实车辆模型并归一化：车头朝 -X，车轮着地，车长匹配真实尺寸
export async function loadRealCar(p: CarPreset): Promise<RealCar> {
  const raw = (await loadGLB(p.model.url)).clone(true)
  return normalizeCar(raw, p)
}

// 从用户上传的 ArrayBuffer 解析 GLB 并归一化（按 buffer 缓存场景，翻转车头时复用）
export async function loadCustomCar(p: CarPreset, buffer: ArrayBuffer): Promise<RealCar> {
  const cached = customSceneCache.get(buffer)
  if (cached) return normalizeCar(cached.clone(true), p)
  const gltf = await getLoader().parseAsync(buffer, '')
  customSceneCache.set(buffer, gltf.scene)
  return normalizeCar(gltf.scene, p)
}

// 解析上传的 GLB，从包围盒估算车型参数（自动检测车长轴）
export async function buildCustomPresetFromBuffer(name: string, buffer: ArrayBuffer) {
  const loader = getLoader()
  const gltf = await loader.parseAsync(buffer, '')
  customSceneCache.set(buffer, gltf.scene)
  const box = new THREE.Box3().setFromObject(gltf.scene)
  const size = new THREE.Vector3()
  box.getSize(size)
  if (size.x < 1e-3 || size.y < 1e-3 || size.z < 1e-3) {
    throw new Error('模型为空或尺寸异常，无法估算参数')
  }
  return estimateCustomPreset(name, { x: size.x, y: size.y, z: size.z })
}

// 公共归一化流程：过滤杂物 → 旋转对齐长轴到 X → 缩放/居中/落地 → 收集车漆材质与车轮
function normalizeCar(raw: THREE.Group, p: CarPreset): RealCar {
  // 过滤场景杂物（如 Cybertruck 模型里的仙人掌、长椅）
  const inner = new THREE.Group()
  const keep = p.model.keepNodes
  raw.traverse((obj) => {
    if (obj.parent === raw) {
      if (!keep || keep.test(obj.name)) inner.add(obj.clone(true))
    }
  })
  if (inner.children.length === 0) inner.add(raw)

  // 归一化：旋转使车长轴对齐 X
  const wrapper = new THREE.Group()
  wrapper.add(inner)
  inner.rotation.y = getFlowFacingYaw(p.model)

  // 计算包围盒 → 缩放/居中/落地
  const box = new THREE.Box3().setFromObject(inner)
  const size = new THREE.Vector3()
  box.getSize(size)
  const scale = p.length / size.x
  inner.scale.setScalar(scale)

  const box2 = new THREE.Box3().setFromObject(inner)
  const center = new THREE.Vector3()
  box2.getCenter(center)
  inner.position.x -= center.x
  inner.position.z -= center.z
  inner.position.y -= box2.min.y

  // 收集车漆材质与车轮
  const paintMaterials: THREE.MeshStandardMaterial[] = []
  const wheelNodes: THREE.Object3D[] = []
  const seenMats = new Set<string>()
  inner.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = true
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
      for (const m of mats) {
        if (
          m instanceof THREE.MeshStandardMaterial &&
          p.model.paintMaterial.test(m.name) &&
          !seenMats.has(m.uuid)
        ) {
          seenMats.add(m.uuid)
          paintMaterials.push(m)
          // 增强车漆质感
          const pm = m as THREE.MeshPhysicalMaterial
          if ('clearcoat' in pm) {
            pm.clearcoat = 0.9
            pm.clearcoatRoughness = 0.12
          }
          m.metalness = Math.min(m.metalness, 0.6)
          m.roughness = Math.min(m.roughness, 0.4)
        }
      }
    }
    if (p.model.wheelNodes.test(obj.name)) wheelNodes.push(obj)
  })

  // 为每个车轮创建以其几何中心为原点的枢轴，保证自转而非公转
  wrapper.updateMatrixWorld(true)
  const wheels: THREE.Object3D[] = []
  const wBox = new THREE.Box3()
  const wCenter = new THREE.Vector3()
  for (const w of wheelNodes) {
    const parent = w.parent
    if (!parent) continue
    wBox.setFromObject(w)
    if (wBox.isEmpty()) continue
    wBox.getCenter(wCenter)

    // 刹车卡钳/刹车片固定在车架上，不随轮转动——从轮组中移回父级
    const fixedParts = w.children.filter((c) => /brake(?!disc)|caliper|brakepad/i.test(c.name))
    for (const fp of fixedParts) parent.attach(fp)

    const pivot = new THREE.Group()
    // 枢轴位置需转换到父节点的局部坐标系
    pivot.position.copy(parent.worldToLocal(wCenter.clone()))
    parent.add(pivot)
    pivot.attach(w) // attach 保留车轮的世界变换
    wheels.push(pivot)
  }

  return { group: wrapper, paintMaterials, wheels }
}
