# 汽车风洞模拟实验室

Interactive Automotive Wind Tunnel 是一个基于 React、Three.js 和 Vite 的交互式汽车风洞可视化项目。它使用解析流场近似模拟气流绕过车身、车顶加速和尾流扰动，适合做概念演示、车型对比和前端 3D 交互实验。

> 这不是替代真实 CFD 或实体风洞的工程仿真工具。气动力数据用于趋势展示和交互演示。

## 效果预览

### 气流效果

蓝紫色连续气流带沿风洞方向推进，带有时变脉冲和轻微空间扰动，用于表现气流主体。

![气流效果](docs/screenshots/airflow-effect.png)

### 动态粒子流

粒子从入口进入，根据车身绕流和尾流场实时更新位置与颜色。

![动态粒子流](docs/screenshots/particle-flow.png)

### 静态流线

流线展示气流经过车身时的偏转、车顶加速和尾部扰动结构。

![静态流线](docs/screenshots/streamlines.png)

## 主要功能

- 支持 Model 3、Ferrari、概念轿跑和 Cybertruck 四个内置车型。
- 所有内置车型统一将车头朝向气流入口；不同 GLB 坐标轴通过显式前向轴映射归一化。
- 支持上传自包含的 `.glb` 车型模型，并在页面内估算尺寸和 Cd。
- 支持动态粒子流、静态流线和气流效果三种可视化模式。
- 支持风速、侧风偏航角、离地间隙、车漆、尾翼、视角和运行/暂停控制。
- 流场包含车身绕流、地面边界层、车顶加速、尾流速度亏损和时变湍流扰动。

## 复现过程

### 1. 准备环境

- Node.js 22 或更高版本
- npm
- 支持 WebGL 的现代浏览器

### 2. 获取代码并安装依赖

```bash
git clone https://github.com/liuchaoustc94-lab/automotive-wind-tunnel-lab.git
cd automotive-wind-tunnel-lab
npm install
```

### 3. 启动开发服务器

```bash
npm run dev
```

打开终端输出的本地地址，通常是 [http://localhost:3000](http://localhost:3000)（端口在 `vite.config.ts` 中配置）。开发服务器支持热更新。

### 4. 操作页面

1. 在“测试车辆”面板选择车型，或上传一个自包含的 `.glb` 文件。
2. 在“试验工况”面板调整风速、偏航角和离地间隙。
3. 在“可视化”面板选择“气流效果”查看连续气流带；也可以切换到“动态粒子流”或“静态流线”。
4. 使用底部视角按钮观察前 45°、侧视、俯视和尾部效果。
5. 点击右上角“暂停/运行”控制模拟时间；暂停后气流脉冲和粒子会保持当前状态。

## 验证过程

在仓库根目录下执行：

```bash
# 单元测试：车辆朝向、时变流场和气流带动画布局
npm test

# 代码检查
npm run lint

# TypeScript 检查和生产构建
npm run build

# 本地预览生产构建
npm run preview
```

当前测试覆盖：

- 四个内置车型经过归一化后均朝向 `-X` 气流入口。
- 远场气流会随模拟时间变化，并保持在有界扰动范围内。
- 气流带会覆盖多个风洞高度/深度层，并随模拟时间推进脉冲。

## 实现概要

- `src/lib/flowField.ts`：基于车身 SDF 的解析流场、绕流偏转、边界层和尾流模型。
- `src/components/WindTunnelScene.tsx`：Three.js 场景、粒子、流线、连续气流带、车辆和相机控制。
- `src/lib/airflowEffect.ts`：气流带的分层布局和确定性动画脉冲计算。
- `src/lib/aero.ts`：车型参数、GLB 前向轴归一化和气动力估算。
- `public/models/`：内置 GLB 车型资源。
- `tests/vehicle-flow.test.ts`：Node 内置测试。

## 项目结构

```text
├─ public/
│  ├─ models/             # 内置车型 GLB
│  └─ draco/              # Draco 解码资源
├─ src/
│  ├─ components/         # Three.js 场景和 UI 组件
│  ├─ lib/                # 流场、车型和气动力逻辑
│  └─ pages/              # 页面入口
├─ tests/                 # 自动化测试
└─ docs/screenshots/      # README 效果图
```

## 说明

本项目中的流场和气动力结果是面向交互演示的近似模型，不能用于替代真实车辆设计、认证或工程决策。不同车型的 GLB 资源可能包含不同的坐标轴约定，因此自定义模型必要时仍需使用页面中的“翻转车头”进行校正。
