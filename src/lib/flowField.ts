import * as THREE from 'three'
import type { CarPreset } from './aero.ts'

// Wind travels from the inlet at -X toward the outlet at +X.

export interface FlowConfig {
  windSpeed: number
  yawAngle: number
  rideHeightOffset: number
  preset: CarPreset
}

const INFLUENCE = 1.5

function ellipsoidSDF(
  px: number,
  py: number,
  pz: number,
  cx: number,
  cy: number,
  cz: number,
  rx: number,
  ry: number,
  rz: number,
): number {
  const k0x = (px - cx) / rx
  const k0y = (py - cy) / ry
  const k0z = (pz - cz) / rz
  const k0 = Math.sqrt(k0x * k0x + k0y * k0y + k0z * k0z)
  if (k0 < 1e-6) return -Math.min(rx, Math.min(ry, rz))

  const k1x = (px - cx) / (rx * rx)
  const k1y = (py - cy) / (ry * ry)
  const k1z = (pz - cz) / (rz * rz)
  const k1 = Math.sqrt(k1x * k1x + k1y * k1y + k1z * k1z)
  return (k0 * (k0 - 1)) / k1
}

function smin(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k
  return Math.min(a, b) - h * h * k * 0.25
}

export class FlowField {
  private cfg: FlowConfig
  private cosYaw = 1
  private sinYaw = 0
  private body = { cx: 0, cy: 0, cz: 0, rx: 1, ry: 1, rz: 1 }
  private cabin = { cx: 0, cy: 0, cz: 0, rx: 1, ry: 1, rz: 1 }
  private rearX = 0
  private bodyTop = 0
  private halfWidth = 0

  constructor(cfg: FlowConfig) {
    this.cfg = cfg
    this.update(cfg)
  }

  update(cfg: FlowConfig): void {
    this.cfg = cfg
    const yawRad = (cfg.yawAngle * Math.PI) / 180
    this.cosYaw = Math.cos(yawRad)
    this.sinYaw = Math.sin(yawRad)

    const p = cfg.preset
    const halfLength = p.length / 2
    const rideHeight = p.rideHeight + cfg.rideHeightOffset
    this.rearX = halfLength
    this.halfWidth = p.width / 2
    this.bodyTop = rideHeight + p.bodyHeight
    this.body = {
      cx: 0,
      cy: rideHeight + p.bodyHeight * 0.55,
      cz: 0,
      rx: halfLength * 1.02,
      ry: p.bodyHeight * 0.72,
      rz: p.width * 0.6,
    }

    const cabinCenter = -halfLength + ((p.cabinStart + p.cabinEnd) / 2) * p.length
    this.cabin = {
      cx: cabinCenter,
      cy: (this.bodyTop + p.roofHeight) / 2,
      cz: 0,
      rx: ((p.cabinEnd - p.cabinStart) * p.length) / 2 + 0.4,
      ry: Math.max(0.05, (p.roofHeight - this.bodyTop) * 0.72),
      rz: p.width * 0.5,
    }
  }

  private toLocal(x: number, z: number): [number, number] {
    return [x * this.cosYaw - z * this.sinYaw, x * this.sinYaw + z * this.cosYaw]
  }

  carSDF(x: number, y: number, z: number): number {
    const [localX, localZ] = this.toLocal(x, z)
    const bodyDistance = ellipsoidSDF(
      localX,
      y,
      localZ,
      this.body.cx,
      this.body.cy,
      this.body.cz,
      this.body.rx,
      this.body.ry,
      this.body.rz,
    )
    const cabinDistance = ellipsoidSDF(
      localX,
      y,
      localZ,
      this.cabin.cx,
      this.cabin.cy,
      this.cabin.cz,
      this.cabin.rx,
      this.cabin.ry,
      this.cabin.rz,
    )
    return smin(bodyDistance, cabinDistance, 0.45)
  }

  sample(x: number, y: number, z: number, t: number, out: THREE.Vector3): void {
    const U = this.cfg.windSpeed
    out.set(U, 0, 0)

    // A deterministic, low-amplitude gust keeps the streamlines alive while
    // leaving the base wind direction and magnitude dominant.
    const spatial = x * 0.32 + y * 1.1 + z * 0.7
    const gust = Math.sin(spatial + t * 2.2)
    const crossGust = Math.cos(x * 0.18 - z * 0.45 + t * 1.7)
    const verticalGust = Math.sin(z * 0.85 + t * 2.8 + y * 0.4)
    out.x += U * 0.025 * gust
    out.y += U * 0.045 * verticalGust
    out.z += U * 0.05 * crossGust

    // Ground boundary layer.
    if (y < 0.35) {
      const groundFactor = Math.max(0.25, y / 0.35)
      out.x *= groundFactor
    }

    const distance = this.carSDF(x, y, z)
    if (distance < INFLUENCE) {
      const e = 0.06
      const gx = this.carSDF(x + e, y, z) - this.carSDF(x - e, y, z)
      const gy = this.carSDF(x, y + e, z) - this.carSDF(x, y - e, z)
      const gz = this.carSDF(x, y, z + e) - this.carSDF(x, y, z - e)
      const gradientLength = Math.sqrt(gx * gx + gy * gy + gz * gz) + 1e-6

      const influence = 1 - Math.max(0, distance) / INFLUENCE
      const influenceSquared = influence * influence
      const push = U * 1.35 * influenceSquared
      out.x += (gx / gradientLength) * push
      out.y += (gy / gradientLength) * push
      out.z += (gz / gradientLength) * push

      if (distance > 0 && y > this.bodyTop * 0.7) {
        out.x += U * 0.32 * influenceSquared
      }

      if (distance < 0) {
        const eject = Math.min(1, -distance * 3)
        out.x += (gx / gradientLength) * U * 4 * eject
        out.y += (gy / gradientLength) * U * 4 * eject
        out.z += (gz / gradientLength) * U * 4 * eject
      }
    }

    // Wake: velocity deficit plus time-varying three-dimensional turbulence.
    const [localX, localZ] = this.toLocal(x, z)
    if (localX > this.rearX - 0.5) {
      const behind = localX - this.rearX
      const wakeRadius = this.halfWidth * (1 + behind * 0.22)
      const wakeHeight = this.bodyTop * (1 + behind * 0.1)
      const lateralFalloff = Math.exp(-(localZ * localZ) / (wakeRadius * wakeRadius * 0.8))
      const verticalFalloff = Math.exp(-Math.pow(y - this.bodyTop * 0.55, 2) / (wakeHeight * wakeHeight))
      const distanceFalloff = Math.exp(-behind * 0.16)
      const wake = lateralFalloff * verticalFalloff * distanceFalloff

      if (wake > 0.02) {
        out.x *= 1 - 0.68 * wake
        const turbulence = U * 0.42 * wake
        const k = 2.2
        out.x += turbulence * 0.5 * Math.sin(y * k * 1.7 + t * 6.1 + z * 1.3) * Math.cos(z * k + t * 4.7)
        out.y += turbulence * Math.sin(z * k * 1.3 + t * 5.3 + x * 0.9) * Math.cos(x * k * 0.7 + t * 6.7)
        out.z += turbulence * Math.sin(x * k * 0.8 + t * 5.9 + y * 1.5) * Math.cos(y * k * 1.1 + t * 4.3)
      }
    }
  }
}
