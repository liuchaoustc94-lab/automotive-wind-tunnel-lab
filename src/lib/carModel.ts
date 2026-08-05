import * as THREE from 'three'
import type { CarPreset } from './aero'

// 程序化汽车模型：侧轮廓拉伸 + 座舱 + 车轮 + 可选尾翼
// 车长方向沿 X 轴（车头朝 -X），宽度沿 Z 轴

export interface CarBuildResult {
  group: THREE.Group
  wheels: THREE.Group[]
  spoiler: THREE.Group
  bodyMaterial: THREE.MeshPhysicalMaterial
}

function sideProfileShape(p: CarPreset): THREE.Shape {
  // 侧视图轮廓（车头在左 = -X）
  const L = p.length / 2
  const h = p.rideHeight
  const bodyTop = h + p.bodyHeight
  const hoodEnd = -L + p.hoodLength * p.length // 机舱盖后端

  const pts: THREE.Vector2[] = [
    new THREE.Vector2(-L + 0.06, h + 0.18), // 前保险杠下沿
    new THREE.Vector2(-L, h + 0.32), // 车头最前点
    new THREE.Vector2(-L + 0.04, bodyTop - 0.06), // 机舱盖前缘
    new THREE.Vector2(hoodEnd, bodyTop), // 机舱盖后缘 / 风挡起点
    new THREE.Vector2(L - 0.55, bodyTop + 0.02), // 车尾盖上缘
    new THREE.Vector2(L, bodyTop - 0.1), // 尾部
    new THREE.Vector2(L - 0.02, h + 0.16), // 后保险杠下沿
    new THREE.Vector2(L - 0.3, h + 0.02),
    new THREE.Vector2(-L + 0.3, h + 0.02),
  ]
  const shape = new THREE.Shape()
  shape.moveTo(pts[0].x, pts[0].y)
  shape.splineThru(pts.slice(1))
  shape.closePath()
  return shape
}

function cabinProfileShape(p: CarPreset): THREE.Shape {
  const L = p.length / 2
  const bodyTop = p.rideHeight + p.bodyHeight
  const x0 = -L + p.cabinStart * p.length
  const x1 = -L + p.cabinEnd * p.length
  const roof = p.roofHeight

  const pts: THREE.Vector2[] = [
    new THREE.Vector2(x0 - 0.28, bodyTop - 0.02), // 风挡底部
    new THREE.Vector2(x0 + 0.12, roof - 0.04), // 风挡顶 / 车顶前缘
    new THREE.Vector2(x1 - 0.25, roof), // 车顶后缘
    new THREE.Vector2(x1 + 0.25, bodyTop + 0.01), // 后窗底部
  ]
  const shape = new THREE.Shape()
  shape.moveTo(pts[0].x, pts[0].y)
  shape.splineThru(pts.slice(1))
  shape.lineTo(pts[0].x, pts[0].y)
  shape.closePath()
  return shape
}

function extrudeProfile(shape: THREE.Shape, width: number): THREE.ExtrudeGeometry {
  const bevel = Math.min(0.22, width * 0.14)
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel * 0.9,
    bevelSegments: 5,
    curveSegments: 24,
  })
  geo.translate(0, 0, -(width - bevel * 2) / 2)
  return geo
}

function buildWheel(p: CarPreset): THREE.Group {
  const g = new THREE.Group()
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1e, roughness: 0.9 })
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xb8bcc4,
    roughness: 0.25,
    metalness: 0.9,
  })
  const r = p.wheelRadius
  const tire = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.24, 28), tireMat)
  tire.rotation.x = Math.PI / 2
  g.add(tire)
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.62, r * 0.62, 0.26, 20), rimMat)
  rim.rotation.x = Math.PI / 2
  g.add(rim)
  // Model 3 标志性低风阻轮毂盖（封闭涡轮盘）
  if (p.key === 'model3') {
    const coverMat = new THREE.MeshStandardMaterial({
      color: 0x2e3138,
      roughness: 0.45,
      metalness: 0.6,
    })
    for (const side of [-1, 1]) {
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.94, r * 0.94, 0.02, 28), coverMat)
      disc.rotation.x = Math.PI / 2
      disc.position.z = side * 0.13
      g.add(disc)
      // 涡轮扇叶纹理
      for (let i = 0; i < 7; i++) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(r * 0.55, r * 0.14, 0.025), rimMat)
        const a = (i / 7) * Math.PI * 2
        blade.position.set(Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5, side * 0.145)
        blade.rotation.z = a + 0.5
        g.add(blade)
      }
    }
  }
  // 轮辐
  for (let i = 0; i < 5; i++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(r * 1.05, 0.05, 0.27), rimMat)
    spoke.rotation.z = (i / 5) * Math.PI * 2
    g.add(spoke)
  }
  return g
}

export function buildSpoiler(p: CarPreset): THREE.Group {
  const g = new THREE.Group()
  const mat = new THREE.MeshPhysicalMaterial({
    color: 0x15161c,
    roughness: 0.35,
    metalness: 0.4,
  })
  const L = p.length / 2
  const bodyTop = p.rideHeight + p.bodyHeight
  const wingY = bodyTop + 0.32
  const wingW = p.width * 0.82

  const wing = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.045, wingW), mat)
  wing.position.set(L - 0.35, wingY, 0)
  wing.rotation.z = -0.18 // 攻角
  g.add(wing)

  for (const side of [-1, 1]) {
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.3, 0.05), mat)
    strut.position.set(L - 0.32, bodyTop + 0.15, (side * wingW) / 2.6)
    strut.rotation.z = -0.1
    g.add(strut)
  }
  return g
}

export function buildCar(p: CarPreset): CarBuildResult {
  const group = new THREE.Group()

  const bodyMaterial = new THREE.MeshPhysicalMaterial({
    color: 0xc22525,
    roughness: 0.28,
    metalness: 0.55,
    clearcoat: 1,
    clearcoatRoughness: 0.08,
  })

  // 车身
  const bodyGeo = extrudeProfile(sideProfileShape(p), p.width)
  const body = new THREE.Mesh(bodyGeo, bodyMaterial)
  body.castShadow = true
  group.add(body)

  // 座舱（玻璃）
  const cabinGeo = extrudeProfile(cabinProfileShape(p), p.width * 0.82)
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x1c2634,
    roughness: 0.08,
    metalness: 0.15,
    clearcoat: 1,
    transparent: true,
    opacity: 0.92,
  })
  const cabin = new THREE.Mesh(cabinGeo, glassMat)
  cabin.castShadow = true
  group.add(cabin)

  // 车轮
  const wheels: THREE.Group[] = []
  const L = p.length / 2
  const axleX = L - 0.72
  const track = p.width / 2 - 0.02
  const wheelY = p.wheelRadius
  const positions: [number, number][] = [
    [-axleX, track],
    [-axleX, -track],
    [axleX, track],
    [axleX, -track],
  ]
  for (const [x, z] of positions) {
    const w = buildWheel(p)
    w.position.set(x, wheelY, z)
    group.add(w)
    wheels.push(w)
  }

  // 尾翼
  const spoiler = buildSpoiler(p)
  group.add(spoiler)

  // 车灯
  const lightMat = new THREE.MeshStandardMaterial({
    color: 0xfff2c8,
    emissive: 0xffe9a8,
    emissiveIntensity: 1.6,
  })
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0x660000,
    emissive: 0xff2222,
    emissiveIntensity: 1.2,
  })
  const bodyTop = p.rideHeight + p.bodyHeight
  for (const side of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.09, 0.32), lightMat)
    hl.position.set(-L + 0.02, bodyTop - 0.16, (side * (p.width / 2 - 0.34)))
    group.add(hl)
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.09, 0.3), tailMat)
    tl.position.set(L - 0.01, bodyTop - 0.18, (side * (p.width / 2 - 0.32)))
    group.add(tl)
  }

  // 后视镜
  const mirrorMat = new THREE.MeshStandardMaterial({ color: 0x15161c, roughness: 0.4 })
  const mirrorX = -L + p.cabinStart * p.length + 0.1
  for (const side of [-1, 1]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 0.1), mirrorMat)
    m.position.set(mirrorX, p.roofHeight - 0.32, (side * (p.width / 2 + 0.08)))
    group.add(m)
  }

  return { group, wheels, spoiler, bodyMaterial }
}
