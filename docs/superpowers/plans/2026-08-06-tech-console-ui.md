# Tech Console UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox ( - [ ] ) syntax for tracking.

**Goal:** Upgrade the existing automotive wind-tunnel interface into a cohesive aerospace/HUD-style control console without changing the 3D scene, airflow calculations, or existing control behavior.

**Architecture:** Keep Home.tsx as the screen-level composition layer. Add small semantic helpers such as PanelHeading and status metadata inside that file. Put the reusable visual language in index.css as tokenized tech-* classes and pseudo-element layers; keep Three.js code untouched. Validate with the existing TypeScript/lint/build checks plus browser interactions and screenshots.

**Tech Stack:** React 19, TypeScript, Tailwind CSS 3, lucide-react, Radix-based existing controls, Vite, Three.js scene, Node test runner.

## Global Constraints

- Preserve the existing full-screen 3D scene, left control stack, right field legend, bottom view bar, and five aerodynamic metric cards.
- Do not modify src/components/WindTunnelScene.tsx, src/lib/aero.ts, src/lib/flowField.ts, or src/lib/airflowEffect.ts.
- Do not add a new UI dependency; use the existing Tailwind, lucide, and Radix stack.
- Decorative overlays must use pointer-events: none and must not intercept orbit controls, wheel zoom, or panel buttons.
- Use the approved palette: base #050914/#081321, primary cyan #35D7FF, blue #4D8DFF, violet #8D7CFF, online green #36E0A0, paused amber #FFB84D.
- Respect prefers-reduced-motion: reduce by disabling scanline movement and breathing animations while retaining state colors and structure.
- Keep all existing Chinese labels and accessible button names; new English HUD labels are secondary metadata.

---

## File Map

- Modify: src/pages/Home.tsx — add HUD metadata, status chips, panel headings, active-state attributes, and field-status content while preserving state updates and callbacks.
- Modify: src/index.css — define tech-console tokens, reusable panel/control/stat classes, decorative layers, focus states, responsive rules, and reduced-motion overrides.
- Do not modify: src/App.css — src/main.tsx imports index.css only, so the unused Vite starter styles are not part of the rendered surface.
- Verify unchanged: tests/vehicle-flow.test.ts — prove the visual-only work does not regress vehicle orientation or airflow behavior.
- Verify in browser: http://127.0.0.1:4173/ at desktop and narrow viewports.

## Task 1: Establish the reusable HUD visual language

Files:
- Modify: src/index.css

Interfaces:
- Produces CSS classes consumed by Home.tsx: tech-shell, tech-topbar, tech-panel, tech-panel__header, tech-eyebrow, tech-status, tech-status-dot, tech-button, tech-button--active, tech-stat-card, tech-field-status, and tech-viewbar.
- Does not change component props or application state.

- [ ] Step 1: Capture the current baseline before styling changes.

Use the current browser page at http://127.0.0.1:4173/ and record a screenshot at 1198x794 with the default Model 3 view. Record a narrow viewport screenshot after confirming that the left panel scrolls. These are comparison evidence only and must not be committed as new assets yet.

- [ ] Step 2: Add explicit CSS tokens and the full-screen shell.

Add a :root token block in src/index.css with the approved colors, panel opacity, border alpha, glow shadow, and HUD spacing. Add tech-shell for the page-level radial/vignette treatment and tech-shell::before for a non-interactive scanline/grid overlay.

The overlay must follow this behavior:

~~~css
.tech-shell::before {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  opacity: 0.22;
  background-image: linear-gradient(...), linear-gradient(...);
}
~~~

- [ ] Step 3: Add reusable panel and state classes.

Implement tech-panel with a translucent background, backdrop-filter, cyan-tinted border, inner highlight, and pseudo-element corner brackets. Add tech-panel::after for a low-opacity top scanline. Add tech-panel--green for enabled spoiler/status treatment.

Implement tech-eyebrow for uppercase/letter-spaced metadata, tech-status and tech-status-dot for online/paused states, and tech-status-dot--online/tech-status-dot--paused for the two approved tones.

- [ ] Step 4: Add control, metric, and focus styling.

Add tech-button, tech-button--active, tech-viewbar, tech-stat-card, tech-stat-card__index, tech-stat-card__value, and tech-field-status. Use :focus-visible with a 2px cyan outline and visible offset. Do not override Radix Slider/Switch interaction; style their existing wrapper classes from Home.tsx.

- [ ] Step 5: Add motion and responsive rules.

Add low-frequency tech-pulse and tech-scan keyframes. Under @media (prefers-reduced-motion: reduce), disable the scanline/status animation and remove continuous transitions. Add a breakpoint around 900px so tech-sidebar remains scrollable, tech-field-status stays inside the scene, and tech-metrics becomes a horizontally scrollable strip rather than compressing five cards.

- [ ] Step 6: Run checks and commit the styling layer.

Run the following from the app directory:

~~~powershell
$nodeExe = 'C:\Users\chao.liu\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe'
& $nodeExe .\node_modules\typescript\bin\tsc -b
& $nodeExe .\node_modules\eslint\bin\eslint.js .
~~~

Expected: both commands exit 0. Commit with:

~~~powershell
git add src/index.css
git commit -m "style: add tech console HUD primitives"
~~~

## Task 2: Add semantic topbar and panel metadata

Files:
- Modify: src/pages/Home.tsx

Interfaces:
- Add a local PanelHeading helper accepting icon, title, code, and optional status and rendering the existing icon/title plus tech-eyebrow metadata.
- Add vizLabels: Record<SimParams['vizMode'], string> with PARTICLE TRACE, STATIC STREAMLINES, and AIRFLOW FIELD.
- Derive status values from params.running; do not add a second source of truth.

- [ ] Step 1: Add the failing semantic contract check.

Before changing JSX, use the browser DOM snapshot to target these expected labels:

~~~text
WIND TUNNEL ONLINE
WT-03 / LIVE
FIELD STATUS
FLOW FIELD ACTIVE
~~~

The current page must not contain them, proving the contract is not already satisfied.

- [ ] Step 2: Implement the topbar status cluster.

Add a right-aligned status cluster beside the existing info and run/pause buttons. Render WIND TUNNEL ONLINE and WT-03 / LIVE while running; render SIMULATION PAUSED and the amber tone while paused. Keep the existing pause/play callback exactly patch({ running: !params.running }). Add aria-live="polite" to the status text.

- [ ] Step 3: Replace repeated section title markup with PanelHeading.

Use the helper for the three left panels with codes TEST VEHICLE / 01, TEST CONDITIONS / 02, and VISUALIZATION / 03. Keep the existing Chinese titles and icons. Apply tech-panel to the three wrappers and tech-panel__header to heading rows.

- [ ] Step 4: Add active-state attributes without changing callbacks.

For vehicle, visualization, and view buttons, add aria-pressed and data-active alongside the existing conditional classes. Keep the same patch, setView, file-upload, and flip handlers.

- [ ] Step 5: Run the semantic contract check and compile.

Reload the browser and verify the metadata strings appear in the DOM snapshot. Run the TypeScript build; expected exit code is 0. Commit:

~~~powershell
git add src/pages/Home.tsx
git commit -m "feat: add wind tunnel HUD status metadata"
~~~

## Task 3: Restyle controls and visualization modes

Files:
- Modify: src/pages/Home.tsx
- Modify: src/index.css only for selector adjustments required by the markup.

Interfaces:
- Consumes the tech-panel, tech-button, tech-button--active, and focus classes from Task 1.
- Preserves Slider, Switch, toast, file input, and state callback interfaces.

- [ ] Step 1: Add browser interaction assertions.

From a fresh browser state, target these controls:

~~~text
特斯拉 Model 3: aria-pressed=true
气流效果: aria-pressed=false initially, then true after click
暂停: button text changes to 运行 after click
~~~

This confirms the test exercises real controls rather than a static screenshot.

- [ ] Step 2: Apply HUD button classes to vehicle and visualization buttons.

Use tech-button as the base class and tech-button--active only when selected. Keep the emerald custom-car variant as a data tone. Keep Chinese labels, grid dimensions, and click handlers unchanged.

- [ ] Step 3: Style upload, color, slider, and spoiler controls.

Add tech-upload-button to the GLB upload button, tech-color-swatch to paint buttons, and tech-control-row to slider labels/value rows. Preserve color values and title attributes. Add a green border/status class to the spoiler row only when params.spoiler is true.

- [ ] Step 4: Run the interaction assertions.

Click Model 3, 气流效果, the run/pause button, one slider, and the spoiler switch. Verify selected borders/status colors change and DOM state remains correct. Check tab.dev.logs({levels: ["error", "warning", "warn"]}) returns an empty list.

- [ ] Step 5: Commit the control styling.

~~~powershell
git add src/pages/Home.tsx src/index.css
git commit -m "style: apply HUD states to wind tunnel controls"
~~~

## Task 4: Upgrade field status, view bar, and metric cards

Files:
- Modify: src/pages/Home.tsx
- Modify: src/index.css

Interfaces:
- StatCard keeps label, value, unit, and accent inputs and gains only optional display metadata such as an index string. Computed values continue to come from computeAero(params).
- The field status panel reads params.vizMode, params.windSpeed, and params.running; it introduces no duplicated simulation state.

- [ ] Step 1: Add DOM assertions for field status and metric metadata.

After selecting each visualization mode, assert this mapping:

~~~text
particles   -> PARTICLE TRACE
streamlines -> STATIC STREAMLINES
airflow     -> AIRFLOW FIELD
~~~

Also assert the five metric labels and values remain present.

- [ ] Step 2: Replace the right legend wrapper with FIELD STATUS markup.

Keep the speed gradient bar and Chinese endpoint labels. Add FIELD STATUS / LIVE, a state row showing FLOW FIELD ACTIVE while running or FLOW FIELD PAUSED while paused, and the current vizLabels[params.vizMode]. Keep the panel non-interactive so it cannot interfere with the scene.

- [ ] Step 3: Add metric indexes and data hierarchy.

Render indexes A1 through A5, keep current Chinese labels, computed values, units, and accent colors. Apply tech-stat-card and tech-stat-card__value. Do not change computeAero or number formatting.

- [ ] Step 4: Restyle the view bar and metrics container responsively.

Apply tech-viewbar to the view selector and data-active/aria-pressed to its buttons. Apply tech-metrics to the bottom grid. At narrow widths, keep cards at a readable minimum width and allow horizontal scrolling without covering the left controls.

- [ ] Step 5: Run browser visual checks and inspect screenshots.

Capture a fresh 1198x794 screenshot in airflow mode and a narrow screenshot after selecting 侧视. Confirm vehicle, dense airflow, field status, view bar, and all five metrics remain visible. Inspect saved screenshots before accepting them.

- [ ] Step 6: Commit the field and metrics upgrade.

~~~powershell
git add src/pages/Home.tsx src/index.css
git commit -m "style: upgrade field status and aero metrics"
~~~

## Task 5: Full regression, reduced-motion check, and handoff

Files:
- Verify: src/pages/Home.tsx, src/index.css, tests/vehicle-flow.test.ts

- [ ] Step 1: Run the complete local check suite.

~~~powershell
$nodeExe = 'C:\Users\chao.liu\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe'
& $nodeExe --experimental-strip-types --test tests/vehicle-flow.test.ts
& $nodeExe .\node_modules\typescript\bin\tsc -b
& $nodeExe .\node_modules\eslint\bin\eslint.js .
& $nodeExe node_modules\vite\bin\vite.js build
~~~

Expected: all commands exit 0. The Vite build may retain the existing chunk-size advisory; it is not a failure.

- [ ] Step 2: Exercise every built-in vehicle in the browser.

With 气流效果 selected, click 法拉利 跑车, 概念轿跑, 特斯拉 Cybertruck, and 特斯拉 Model 3. Wait for each model to load, verify the tech HUD remains stable, and confirm browser error/warning logs are empty after the cycle.

- [ ] Step 3: Check pause and reduced-motion behavior.

Click the run/pause button and verify the status chip changes to amber. Emulate prefers-reduced-motion: reduce through browser/CDP and confirm scanline/status animations stop while panels and state colors remain visible.

- [ ] Step 4: Inspect final diffs and screenshots.

Run git diff --check, verify no generated temporary files or unrelated files are staged, and inspect final desktop/narrow screenshots for overlap, clipping, unreadable labels, or decorative layers covering the car.

- [ ] Step 5: Prepare publication.

After checks pass, push agent/tech-console-ui, open a pull request targeting main, and merge only after browser evidence and local checks are clean. Then fast-forward local main to origin/main and report the final commit and validation results.

