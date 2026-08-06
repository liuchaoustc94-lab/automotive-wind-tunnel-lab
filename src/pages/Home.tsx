import { useMemo, useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import {
  Play,
  Pause,
  Wind,
  Gauge,
  ArrowDownToLine,
  Move3d,
  Car,
  Palette,
  Eye,
  RotateCw,
  Info,
  Upload,
  FlipHorizontal2,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { toast } from 'sonner'
import {
  CAR_PRESETS,
  computeAero,
  formatReynolds,
  type BuiltinPresetKey,
  type CarPreset,
  type SimParams,
} from '@/lib/aero'
import { buildCustomPresetFromBuffer } from '@/lib/gltfCar'
import WindTunnelScene, { type ViewPreset } from '@/components/WindTunnelScene'

const CAR_COLORS = [
  { name: '竞速红', value: '#c22525' },
  { name: '电光蓝', value: '#1e5fd4' },
  { name: '珍珠白', value: '#dde2e8' },
  { name: '曜石黑', value: '#1b1d24' },
  { name: '熔岩橙', value: '#e0651a' },
  { name: '薄荷绿', value: '#2fa37c' },
]

const VIEW_BUTTONS: { key: ViewPreset; label: string }[] = [
  { key: 'free', label: '自由视角' },
  { key: 'front34', label: '前 45°' },
  { key: 'side', label: '侧视' },
  { key: 'top', label: '俯视' },
  { key: 'rear', label: '尾部' },
]

const vizLabels: Record<SimParams['vizMode'], string> = {
  particles: 'PARTICLE TRACE',
  streamlines: 'STATIC STREAMLINES',
  airflow: 'AIRFLOW FIELD',
}

function StatCard({
  index,
  label,
  value,
  unit,
  accent,
}: {
  index?: string
  label: string
  value: string
  unit: string
  accent: string
}) {
  return (
    <div className="tech-stat-card rounded-xl">
      <div className="flex items-center justify-between gap-2">
        <div className="text-[11px] tracking-wider text-slate-400">{label}</div>
        {index && <span className="tech-stat-card__index">{index}</span>}
      </div>
      <div className="mt-1 flex items-baseline gap-1.5">
        <span className={`tech-stat-card__value font-bold ${accent}`}>{value}</span>
        <span className="text-xs text-slate-400">{unit}</span>
      </div>
    </div>
  )
}

function PanelHeading({
  icon,
  title,
  code,
  status,
}: {
  icon: ReactNode
  title: string
  code: string
  status?: string
}) {
  return (
    <div className="tech-panel__header">
      <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-slate-300">
        {icon}
        <span>{title}</span>
      </div>
      <div className="text-right">
        <div className="tech-eyebrow">{code}</div>
        {status && <div className="mt-1 text-[10px] text-slate-400">{status}</div>}
      </div>
    </div>
  )
}

export default function Home() {
  const [params, setParams] = useState<SimParams>({
    preset: 'model3',
    windSpeed: 30,
    yawAngle: 0,
    rideHeight: 0,
    spoiler: false,
    vizMode: 'particles',
    carColor: '#c22525',
    running: true,
    customPreset: null,
    customVersion: 0,
  })
  const [view, setView] = useState<ViewPreset>('front34')
  const [showInfo, setShowInfo] = useState(false)
  const [carLoading, setCarLoading] = useState(true)
  const [customPreset, setCustomPreset] = useState<CarPreset | null>(null)
  const [customBuffer, setCustomBuffer] = useState<ArrayBuffer | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const aero = useMemo(() => computeAero(params), [params])
  const patch = (p: Partial<SimParams>) => setParams((prev) => ({ ...prev, ...p }))
  const kmh = Math.round(params.windSpeed * 3.6)

  // 上传 GLB 模型：解析 → 包围盒估算参数 → 切换到自定义车型
  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = '' // 允许重复选择同一文件
    if (!file) return
    if (!/\.glb$/i.test(file.name)) {
      toast.error('仅支持 .glb 格式的模型文件')
      return
    }
    const name = file.name.replace(/\.glb$/i, '')
    try {
      const buffer = await file.arrayBuffer()
      const { preset, adjusted } = await buildCustomPresetFromBuffer(name, buffer)
      setCustomPreset(preset)
      setCustomBuffer(buffer)
      patch({
        preset: 'custom',
        customPreset: preset,
        customVersion: params.customVersion + 1,
      })
      toast.success(
        adjusted
          ? `「${name}」尺寸量级异常，已按车长 4.5 m 归一化`
          : `已加载「${name}」，车长约 ${preset.length.toFixed(2)} m，开始风洞测试`,
      )
    } catch (err) {
      console.error('模型加载失败', err)
      toast.error(
        err instanceof Error
          ? `模型解析失败：${err.message}`
          : '模型解析失败',
        { description: '请确认是自包含的 .glb 文件（不含外部纹理/bin 引用）' },
      )
    }
  }

  // 翻转车头方向（无法自动判断车头朝向时手动修正）
  const flipCustomCar = () => {
    if (!customPreset) return
    const flipped: CarPreset = {
      ...customPreset,
      model: { ...customPreset.model, rotationY: customPreset.model.rotationY + Math.PI },
    }
    setCustomPreset(flipped)
    patch({ customPreset: flipped, customVersion: params.customVersion + 1 })
  }

  return (
    <div className="tech-shell flex h-screen w-full flex-col overflow-hidden bg-[#0a0c12] text-slate-100">
      {/* 顶栏 */}
      <header className="tech-topbar z-10">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-sky-500 to-blue-700">
            <Wind className="h-5 w-5 text-white" />
          </div>
          <div>
            <h1 className="text-base font-bold tracking-wide">汽车风洞模拟实验室</h1>
            <p className="text-[11px] text-slate-400">Interactive Automotive Wind Tunnel</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="mr-2 flex flex-col items-end">
            <span
              className={`tech-status ${
                params.running ? 'text-[var(--tech-online)]' : 'text-[var(--tech-paused)]'
              }`}
            >
              <span
                className={`tech-status-dot ${
                  params.running ? 'tech-status-dot--online' : 'tech-status-dot--paused'
                }`}
              />
              <span aria-live="polite">
                {params.running ? 'WIND TUNNEL ONLINE' : 'SIMULATION PAUSED'}
              </span>
            </span>
            <span className="tech-eyebrow text-sky-300" aria-live="polite">
              {params.windSpeed.toFixed(1)} M/S
            </span>
            {params.running && <span className="tech-eyebrow text-[var(--tech-online)]">WT-03 / LIVE</span>}
          </div>
          <Button
            variant="outline"
            size="sm"
            className="border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800"
            onClick={() => setShowInfo((s) => !s)}
          >
            <Info className="mr-1.5 h-4 w-4" />
            说明
          </Button>
          <Button
            size="sm"
            className={
              params.running
                ? 'bg-amber-600 text-white hover:bg-amber-500'
                : 'bg-emerald-600 text-white hover:bg-emerald-500'
            }
            onClick={() => patch({ running: !params.running })}
          >
            {params.running ? (
              <>
                <Pause className="mr-1.5 h-4 w-4" /> 暂停
              </>
            ) : (
              <>
                <Play className="mr-1.5 h-4 w-4" /> 运行
              </>
            )}
          </Button>
        </div>
      </header>

      <div className="relative flex min-h-0 flex-1">
        {/* 3D 视口 */}
        <div className="absolute inset-0">
          <WindTunnelScene
            params={params}
            view={view}
            onLoadingChange={setCarLoading}
            customBuffer={customBuffer}
          />
        </div>

        {/* 模型加载提示 */}
        {carLoading && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-950/40 backdrop-blur-[2px]">
            <div className="flex flex-col items-center gap-3 rounded-xl border border-slate-700 bg-slate-950/90 px-8 py-6">
              <div className="h-8 w-8 animate-spin rounded-full border-2 border-sky-500 border-t-transparent" />
              <div className="text-sm text-slate-300">正在加载真实车辆模型…</div>
            </div>
          </div>
        )}

        {/* 左侧面板 */}
        <aside className="tech-sidebar pointer-events-none absolute inset-y-0 left-0 z-10 flex w-72 flex-col gap-3 overflow-y-auto p-4">
          <div className="tech-panel pointer-events-auto rounded-xl">
            <PanelHeading
              icon={<Car className="h-4 w-4 text-sky-400" />}
              title="测试车辆"
              code="TEST VEHICLE / 01"
            />

            {/* 上传自定义模型 */}
            <button
              onClick={() => fileInputRef.current?.click()}
              className="tech-upload-button mb-3 flex w-full items-center justify-center gap-2 rounded-lg px-2 py-2.5 text-xs transition"
            >
              <Upload className="h-4 w-4" />
              <span>上传 GLB 车型模型</span>
              <span className="tech-upload-button__meta" aria-hidden="true">
                UPLOAD / GLB
              </span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".glb,model/gltf-binary"
              className="hidden"
              onChange={handleFileUpload}
            />

            <div className="grid grid-cols-2 gap-2">
              {(Object.keys(CAR_PRESETS) as BuiltinPresetKey[]).map((k) => (
                <button
                  key={k}
                  onClick={() => patch({ preset: k })}
                  aria-pressed={params.preset === k}
                  data-active={params.preset === k}
                  className={`tech-button w-full rounded-lg px-2 py-2 text-xs ${
                    params.preset === k ? 'tech-button--active' : ''
                  }`}
                >
                  {CAR_PRESETS[k].name}
                </button>
              ))}
              {customPreset && (
                <button
                  onClick={() => patch({ preset: 'custom' })}
                  aria-pressed={params.preset === 'custom'}
                  data-active={params.preset === 'custom'}
                  className={`tech-button w-full rounded-lg px-2 py-2 text-xs ${
                    params.preset === 'custom' ? 'tech-button--active' : ''
                  }`}
                  data-tone="emerald"
                  title={customPreset.name}
                >
                  {customPreset.name.length > 6 ? customPreset.name.slice(0, 6) + '…' : customPreset.name}
                </button>
              )}
            </div>

            {/* 自定义车型：翻转车头 + 估算尺寸 */}
            {customPreset && params.preset === 'custom' && (
              <div className="mt-3 rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[11px] leading-relaxed text-slate-300">
                    车长 ≈ {customPreset.length.toFixed(2)} m · 宽{' '}
                    {customPreset.width.toFixed(2)} m · 高 {customPreset.roofHeight.toFixed(2)} m
                  </div>
                  <button
                    onClick={flipCustomCar}
                    className="flex shrink-0 items-center gap-1 rounded-md border border-slate-600 bg-slate-900 px-2 py-1 text-[11px] text-slate-300 transition hover:border-slate-400"
                    title="模型车头朝向不对时点击翻转 180°"
                  >
                    <FlipHorizontal2 className="h-3.5 w-3.5" />
                    翻转车头
                  </button>
                </div>
                <div className="mt-1 text-[10px] text-slate-500">
                  Cd 按典型值 0.30 估算 · 流场为包围盒近似 · 车头朝向不对可翻转
                </div>
              </div>
            )}

            <div className="mt-4">
              <div className="mb-2 flex items-center gap-2 text-xs font-semibold tracking-wider text-slate-300">
                <Palette className="h-4 w-4 text-sky-400" /> 车漆
              </div>
              <div className="flex gap-2">
                {CAR_COLORS.map((c) => (
                  <button
                    key={c.value}
                    title={c.name}
                    onClick={() => patch({ carColor: c.value })}
                    aria-pressed={params.carColor === c.value}
                    data-active={params.carColor === c.value}
                    className={`tech-color-swatch h-7 w-7 rounded-full border-2 transition ${
                      params.carColor === c.value
                        ? 'scale-110 border-sky-400'
                        : 'border-slate-600 hover:border-slate-400'
                    }`}
                    style={{ backgroundColor: c.value }}
                  />
                ))}
              </div>
            </div>
          </div>

          <div className="tech-panel pointer-events-auto rounded-xl">
            <PanelHeading
              icon={<Gauge className="h-4 w-4 text-sky-400" />}
              title="试验工况"
              code="TEST CONDITIONS / 02"
            />

            <div className="space-y-4">
              <div>
                <div className="tech-control-row mb-1.5 flex justify-between text-xs">
                  <span id="wind-speed-label" className="text-slate-400">风速</span>
                  <span className="font-medium tabular-nums text-sky-300">
                    {params.windSpeed} m/s · {kmh} km/h
                  </span>
                </div>
                <Slider
                  id="wind-speed-slider"
                  aria-labelledby="wind-speed-label"
                  value={[params.windSpeed]}
                  min={5}
                  max={60}
                  step={1}
                  onValueChange={([v]) => patch({ windSpeed: v })}
                />
              </div>

              <div>
                <div className="tech-control-row mb-1.5 flex justify-between text-xs">
                  <span id="yaw-angle-label" className="text-slate-400">偏航角（侧风）</span>
                  <span className="font-medium tabular-nums text-sky-300">{params.yawAngle}°</span>
                </div>
                <Slider
                  id="yaw-angle-slider"
                  aria-labelledby="yaw-angle-label"
                  value={[params.yawAngle]}
                  min={-20}
                  max={20}
                  step={1}
                  onValueChange={([v]) => patch({ yawAngle: v })}
                />
              </div>

              <div>
                <div className="tech-control-row mb-1.5 flex justify-between text-xs">
                  <span id="ride-height-label" className="text-slate-400">离地间隙调节</span>
                  <span className="font-medium tabular-nums text-sky-300">
                    {params.rideHeight >= 0 ? '+' : ''}
                    {Math.round(params.rideHeight * 100)} cm
                  </span>
                </div>
                <Slider
                  id="ride-height-slider"
                  aria-labelledby="ride-height-label"
                  value={[params.rideHeight]}
                  min={-0.06}
                  max={0.12}
                  step={0.01}
                  onValueChange={([v]) => patch({ rideHeight: v })}
                />
              </div>

              <div
                className={`flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2.5 ${
                  params.spoiler ? 'tech-panel--green' : ''
                }`}
              >
                <span id="spoiler-label" className="text-xs text-slate-300">运动尾翼（增加下压力）</span>
                <Switch
                  id="spoiler-switch"
                  aria-labelledby="spoiler-label"
                  checked={params.spoiler}
                  onCheckedChange={(v) => patch({ spoiler: v })}
                />
              </div>
            </div>
          </div>

          <div className="tech-panel pointer-events-auto rounded-xl">
            <PanelHeading
              icon={<Eye className="h-4 w-4 text-sky-400" />}
              title="可视化"
              code="VISUALIZATION / 03"
              status={vizLabels[params.vizMode]}
            />
            <div className="grid grid-cols-3 gap-2">
              <button
                onClick={() => patch({ vizMode: 'particles' })}
                aria-pressed={params.vizMode === 'particles'}
                data-active={params.vizMode === 'particles'}
                className={`tech-button w-full rounded-lg px-2 py-2 text-xs ${
                  params.vizMode === 'particles' ? 'tech-button--active' : ''
                }`}
              >
                动态粒子流
              </button>
              <button
                onClick={() => patch({ vizMode: 'streamlines' })}
                aria-pressed={params.vizMode === 'streamlines'}
                data-active={params.vizMode === 'streamlines'}
                className={`tech-button w-full rounded-lg px-2 py-2 text-xs ${
                  params.vizMode === 'streamlines' ? 'tech-button--active' : ''
                }`}
              >
                静态流线
              </button>
              <button
                onClick={() => patch({ vizMode: 'airflow' })}
                aria-pressed={params.vizMode === 'airflow'}
                data-active={params.vizMode === 'airflow'}
                className={`tech-button w-full rounded-lg px-2 py-2 text-xs ${
                  params.vizMode === 'airflow' ? 'tech-button--active' : ''
                }`}
              >
                气流效果
              </button>
            </div>
          </div>
        </aside>

        {/* 右侧信息卡 */}
        {showInfo && (
          <div className="absolute right-4 top-4 z-20 w-80 rounded-xl border border-slate-700 bg-slate-950/95 p-4 text-xs leading-relaxed text-slate-300 backdrop-blur">
            <h3 className="mb-2 text-sm font-bold text-slate-100">关于本模拟</h3>
            <p>
              这是一个实时交互式风洞可视化：气流通过车身周围的解析流场（基于符号距离场的绕流偏转 +
              尾流亏损/湍流脉动模型）驱动 8000 个粒子，可直观观察气流分离、尾部涡流与侧风影响。
            </p>
            <p className="mt-2">
              气动力数据为工程估算：阻力 F<sub>d</sub> = ½ρv²·C<sub>d</sub>·A，其中 C<sub>d</sub>
              随车型、偏航角、离地间隙与尾翼状态变化。适用于概念演示与趋势对比，不替代真实 CFD/风洞试验。
            </p>
            <p className="mt-2">
              可上传自己的 <span className="text-sky-300">.glb</span> 车辆模型进行测试：几何参数自动从
              包围盒估算（默认 Cd=0.30），模型仅在本页内存中解析、不会上传服务器；车头朝向不对时点击「翻转车头」。
            </p>
            <p className="mt-2 text-slate-400">操作：拖拽旋转视角 · 滚轮缩放 · 右键平移</p>
          </div>
        )}

        {/* 底部仪表盘 */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex flex-col gap-3 p-4">
          <div className="tech-viewbar pointer-events-auto mx-auto rounded-xl">
            <div className="flex items-center gap-2 px-1">
              <RotateCw className="h-4 w-4 text-sky-400" />
              <span className="tech-eyebrow">VIEW PRESET / LIVE</span>
            </div>
            {VIEW_BUTTONS.map((b) => (
              <button
                key={b.key}
                onClick={() => setView(b.key)}
                aria-pressed={view === b.key}
                data-active={view === b.key}
                className={`tech-button min-h-0 rounded-lg px-3 py-1.5 text-xs ${
                  view === b.key ? 'tech-button--active' : ''
                }`}
              >
                {b.label}
              </button>
            ))}
          </div>

          <div className="tech-metrics pointer-events-auto mx-auto w-full max-w-4xl">
            <StatCard index="A1" label="风阻系数 Cd" value={aero.cd.toFixed(3)} unit="" accent="text-sky-300" />
            <StatCard
              index="A2"
              label="气动阻力"
              value={aero.dragForce.toFixed(0)}
              unit="N"
              accent="text-orange-300"
            />
            <StatCard
              index="A3"
              label={aero.downforce >= 0 ? '下压力' : '升力'}
              value={Math.abs(aero.downforce).toFixed(0)}
              unit="N"
              accent={aero.downforce >= 0 ? 'text-emerald-300' : 'text-red-300'}
            />
            <StatCard
              index="A4"
              label="雷诺数 Re"
              value={formatReynolds(aero.reynolds)}
              unit=""
              accent="text-violet-300"
            />
            <StatCard
              index="A5"
              label="克服阻力功率"
              value={aero.power.toFixed(1)}
              unit="kW"
              accent="text-amber-300"
            />
          </div>
        </div>

        {/* 图例 */}
        <div className="tech-field-status pointer-events-none absolute bottom-32 right-4 z-10 rounded-xl">
          <div className="tech-eyebrow">FIELD STATUS / LIVE</div>
          <div
            className={`mt-1 tech-status ${
              params.running ? 'text-[var(--tech-online)]' : 'text-[var(--tech-paused)]'
            }`}
          >
            <span
              className={`tech-status-dot ${
                params.running ? 'tech-status-dot--online' : 'tech-status-dot--paused'
              }`}
            />
            <span aria-live="polite">{params.running ? 'FLOW FIELD ACTIVE' : 'FLOW FIELD PAUSED'}</span>
          </div>
          <div className="mt-2 flex items-center justify-between gap-3 text-[11px] text-slate-400">
            <span className="tech-eyebrow text-slate-300">{vizLabels[params.vizMode]}</span>
            <span className="shrink-0 tabular-nums text-sky-300">{params.windSpeed.toFixed(1)} m/s</span>
          </div>
          <div className="mb-1.5 mt-1 flex items-center gap-2 text-[11px] text-slate-400">
            <Move3d className="h-3.5 w-3.5" /> 气流速度
          </div>
          <div
            className="h-2.5 w-40 rounded-full"
            style={{
              background:
                'linear-gradient(to right, #2563eb 0%, #22d3ee 40%, #fde047 70%, #ef4444 100%)',
            }}
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-500">
            <span>慢 · 尾流区</span>
            <span>快 · 加速区</span>
          </div>
          <div className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-400">
            <ArrowDownToLine className="h-3.5 w-3.5" /> 拖拽旋转 · 滚轮缩放
          </div>
        </div>
      </div>
    </div>
  )
}
