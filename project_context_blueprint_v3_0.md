# CONTEXT.md — Rust + Wasm AI Photo Studio (Full Technical & Architectural Blueprint · v3.1)

## 1. Project Overview & Runtime Environment
- **App name:** Rust + Wasm AI Photo Studio (`Pro Darkroom · Studio v3.0` / Futuristic Cyber-Optical HUD UI)
- **Author:** Zepbra
- **Product goal:** Open-source (MIT) Lightroom-style standalone cross-platform desktop photo editor (packaged via **Tauri v2** for **Windows `.exe`/`.msi`**, **macOS `.dmg`/`.app`**, and **Linux `.AppImage`/`.deb`**, with zero web hosting or custom domain deployment) built for GitHub Releases with 60fps Rust + WebAssembly processing plus dual-mode AI Agent (BYOK API Key + Local MCP Server) integration.
- **Root path:** `F:\rust-ai-photo-editor` *(USB Drive `F:` — always set `CARGO_TARGET_DIR=C:\tauri-build-cache` when compiling Tauri Rust binaries to prevent USB I/O drops and Windows Defender file locks)*
- **Dev environment:**
  - OS: Windows (`10.0.26100.4770`)
  - Engine: Rust (`edition = "2021"`), `wasm-bindgen = "0.2"`, built via `wasm-pack`
  - Frontend & AI: React 18 + TypeScript + Vite (`web-ui`), `@huggingface/transformers` (WebGPU / Wasm)
  - Desktop Wrapper: **Tauri v2** (`web-ui/src-tauri/`, `identifier: "com.zepbra.pro-darkroom"`, default window `1440x900`, min `1024x680`, bundle targets `"all"` for Windows, macOS & Linux)
  - MCP Bridge Server: Node.js ESM (`mcp-server/`), `@modelcontextprotocol/sdk`, `ws` (`ws://localhost:3333`), `zod`
- **Core architecture principles:**
  - **100% local-first desktop app (zero external server):** Image decoding, pixel math, neural inference, and file encoding run locally on the user's machine without uploading photos to external servers unless the user explicitly enables cloud AI Agent access with their own API key (`localStorage`) or connects a local MCP client.
  - **Three isolated UI/Worker threads + Local MCP process:**
    1. **Main thread (`App.tsx` + UI components):** Renders Pro Darkroom Futuristic Cyber-Optical HUD UI, 5-tab Inspector (`Edit`, `Optics`, `Mask`, `AI`, `Batch`), bottom Session Filmstrip, main canvas, local brush layer (`LocalBrushOverlay`), pointer/keyboard events, `Undo/Redo` stack, crop overlay, export modal, `AiAssistantPanel` (BYOK + MCP setup), `McpBridge`, and `window.__STUDIO_API__`.
    2. **Image Worker (`image.worker.ts` + `Rust Wasm`):** Runs color pipeline, camera primary calibration, chromatic aberration defringe, 3-way color grading, optical filters, geometry transforms, and multi-channel resampling off-thread using `Transferable ArrayBuffer` (zero-copy) for 60fps responsiveness.
    3. **AI Worker (`ai.worker.ts` + `Transformers.js`):** Downloads, caches, and runs `briaai/RMBG-1.4` background segmentation off the UI thread.
    4. **Local MCP Server (`mcp-server/server.js`):** Stdio MCP server bridging external AI agents (Claude Desktop, Cursor, Cline, Windsurf) to the live Studio over `ws://localhost:3333`.

---

## 2. Directory Layout & File Roles (v3.1)

    F:\rust-ai-photo-editor\
    ├── .github\
    │   └── workflows\
    │       └── release.yml                     # [NEXT] Multi-OS GitHub Actions CI/CD (Windows, macOS, Linux Tauri builds)
    ├── .gitignore                              # Excludes target/, node_modules/, web-ui/dist/, .env*
    ├── LICENSE                                 # MIT License © 2026 Zepbra
    ├── README.md                               # Open-source GitHub documentation & quick-start guide
    ├── context.md                              # Technical blueprint, architecture & working rules (v3.1)
    ├── start.bat                               # Builds Wasm and starts local dev server
    ├── photo-engine\                           # Rust Wasm image processing crate
    │   ├── Cargo.toml                          # crate-type = ["cdylib", "rlib"], wasm-bindgen = "0.2"
    │   └── src\
    │       └── lib.rs                          # Wasm core: Color Pipeline, Camera Calibration (RGB Primary Hue/Sat), Chromatic Aberration Defringe (Purple/Green), 3D LUT, 8-Band HSL, 3-Way Color Grading, Tone Curve, FX, Local Brush, AI Lens Blur, Lanczos-3, Geometry, Luma + YCbCr Chroma Denoise & Spot Healing
    ├── mcp-server\                             # Local Model Context Protocol (MCP) server
    │   ├── package.json                        # Dependencies: @modelcontextprotocol/sdk, ws, zod ("type": "module")
    │   └── server.js                           # Stdio MCP server + WebSocket server (port 3333) exposing Studio tools
    └── web-ui\                                 # React + TypeScript + Vite Studio UI + Tauri v2 shell
        ├── package.json                        # Dependencies: react, @huggingface/transformers, vite, @tauri-apps/cli@^2...
        ├── src-tauri\                          # Tauri v2 native desktop shell (Windows, macOS, Linux)
        │   ├── .taurignore                     # Ignores `target` folder to prevent EBUSY file-watcher lock
        │   ├── Cargo.toml                      # Tauri v2 Rust crate manifest
        │   ├── tauri.conf.json                 # Product "Pro Darkroom" v3.0.0, 1440x900 window, targets: "all"
        │   ├── icons\                          # App icons (.ico, .icns, .png)
        │   └── src\                            # Tauri Rust entrypoint (main.rs / lib.rs)
        └── src\
            ├── App.tsx                         # Pure desktop Studio UI, 5-tab inspector, filmstrip, Auto Tone, history (with Calibration & CA), copy/paste settings, crop, export encoder, theme/i18n, AiAssistantPanel, McpBridge, __STUDIO_API__
            ├── App.css                         # Futuristic Cyber-Optical HUD & Frosted Holo-Lab Light themes (`backdrop-filter: blur(18px)`, Neon Cyan/Violet accents, HUD scope frames, glowing optical range sliders, filmstrip bar, 3-way color wheels, crop overlay, modals)
            ├── index.css                       # CSS reset, semantic color tokens, focus-visible ring & prefers-reduced-motion
            ├── i18n\
            │   └── translations.ts             # Localization strings (Vietnamese, English, etc.)
            ├── components\
            │   ├── EditableValueBadge.tsx      # Click-to-edit slider badge with Enter/Esc, step rounding, min/max clamping & history commit
            │   ├── Histogram.tsx               # Futuristic Optical Spectrum HUD (`hud-scope-card` with corner brackets, 4x3 grid, center reticle, glowing RGB spectrum & SHADOWS/MIDTONES/HIGHLIGHTS scale)
            │   ├── ToneCurve.tsx               # Laser Spline Tone Curve editor (`hud-curve-frame` with HUD grid, channel-colored glow RGB/R/G/B, area gradient & optical reticle control points)
            │   ├── HslMixer.tsx                # 8-band HSL mixer (Red, Orange, Yellow, Green, Aqua, Blue, Purple, Magenta)
            │   ├── ColorGradingWheels.tsx      # 3-Way Color Grading Wheels (Shadows / Midtones / Highlights) with Hue, Saturation & Luminance
            │   ├── CalibrationAndCaPanel.tsx   # Camera Calibration (Red/Green/Blue Primary Hue & Saturation) + Chromatic Aberration Defringe (Purple/Green) synced with __STUDIO_API__ & History
            │   ├── PerspectivePanel.tsx        # Perspective & Upright panel (Vertical, Horizontal, Rotate, Scale + Auto Crop presets, 100% English UI)
            │   ├── ExportWatermarkAndExif.tsx  # EXIF Metadata reader & Copyright Watermark canvas renderer/controls (100% English UI)
            │   ├── LocalBrushTool.tsx          # Local brush (LocalBrushOverlay radial feather canvas + LocalBrushPanel 5 sliders)
            │   ├── AiSuperResSpotPanel.tsx     # 2x Lanczos-3 upscale, edge-preserving Luma + YCbCr Color Denoise & Spot Heal via Wasm
            │   ├── BatchPresetPanel.tsx        # Preset (.json) save/load & multi-photo batch processor on a dedicated worker
            │   ├── AiAssistantPanel.tsx        # Dual-mode AI panel: (1) BYOK API Key (Gemini/OpenAI/Claude/Ollama) & (2) MCP setup (1-click server.js download/copy + client JSON config generator)
            │   └── McpBridge.tsx               # WebSocket client connecting Studio to ws://localhost:3333 and executing MCP commands via __STUDIO_API__
            ├── utils\
            │   ├── autoTone.ts                 # 1-Click Auto Tone & White Balance histogram analyzer
            │   └── lutPresets.ts             # Built-in 17x17x17 .cube 3D LUT generator (Cinematic, Film, Moody, Teal & Orange...)
            ├── wasm\                           # Direct wasm-pack output (--out-dir ../web-ui/src/wasm)
            │   ├── photo_engine.js
            │   ├── photo_engine.d.ts
            │   └── photo_engine_bg.wasm
            └── workers\
                ├── image.worker.ts             # Worker managing image/AI mask/brush mask buffers & calling Rust Wasm (including apply_calibration_and_ca)
                └── ai.worker.ts                # Worker running RMBG-1.4 background segmentation

---

## 3. Completed Features & Technical Details (v1.0 -> v3.1)

### 3.1 Build & Desktop Run Commands
- **Standard Wasm build command:**
  `cd /d F:\rust-ai-photo-editor\photo-engine && wasm-pack build --target web --out-dir ../web-ui/src/wasm`
  *(Always output directly to `../web-ui/src/wasm` to avoid nested output folders and keep `../web-ui/src/wasm/photo_engine` + `photo_engine.d.ts` in sync).*
- **Frontend production check:**
  `cd /d F:\rust-ai-photo-editor\web-ui && npm run build`
- **Tauri v2 Desktop Dev & Release Build (USB `F:` Safe Mode):**
  Because `F:` is a removable USB drive, always redirect Cargo's target directory to internal SSD `C:\tauri-build-cache` (or ensure Defender exclusion if building on `F:`) and pass `--no-watch` during dev:
  
      F:
      cd F:\rust-ai-photo-editor\web-ui
      set CARGO_TARGET_DIR=C:\tauri-build-cache
      npx tauri dev --no-watch

  For local Windows release installer (`.exe` & `.msi` output to `C:\tauri-build-cache\release\bundle\` or `src-tauri\target\release\bundle\`):
  
      F:
      cd F:\rust-ai-photo-editor\web-ui
      set CARGO_TARGET_DIR=C:\tauri-build-cache
      npx tauri build

- **MCP Server install & run command:**
  `cd /d F:\rust-ai-photo-editor\mcp-server && npm install`
- **Frame dropping prevention (`App.tsx`):** `isProcessingRef` and `pendingPayloadRef` coalesce rapid slider/brush/wheel updates so the worker renders only the latest parameter payload after `RENDER_DONE`.

### 3.2 Pixel Pipeline Execution Order in `photo-engine/src/lib.rs` (Per `PROCESS`)
1. **`run_pipeline` (16 Basic Adjustments + 3D LUT + Histogram):**
  - `White Balance`: Shifts R/B by `temperature` and R/G/B by `tint`.
  - `Exposure`: Linear gain `2^(exposure / 50.0)`.
  - `Shadows & Highlights`: Quadratic Rec.709 luma weights (`L = 0.2126*R + 0.7152*G + 0.0722*B`).
  - `Blacks & Whites`: Quartic weights targeting deep shadows and bright highlights without crushing midtones.
  - `Contrast`: Standard contrast curve around `0.5`.
  - `Vibrance & Saturation`: Protects already-saturated pixels (`1.0 - current_sat`) before applying overall saturation.
  - `3D LUT (.cube)`: Parses `LUT_3D_SIZE` `.cube` files, applies trilinear interpolation over 8 lattice corners, and blends by `lut_intensity`.
  - `Histogram`: Computes 1024 bins (`0..255` Red, `256..511` Green, `512..767` Blue, `768..1023` Luma) in a single pass.
2. **`apply_hsl_mixer` (8-Band HSL Color Mixer):**
  - Converts `RGB <-> HSL` per pixel (skips near-neutral pixels with `s < 0.015`).
  - Smoothstep interpolation (`t * t * (3.0 - 2.0 * t)`) across 8 hue centers: `Red (0 deg)`, `Orange (30 deg)`, `Yellow (60 deg)`, `Green (120 deg)`, `Aqua (180 deg)`, `Blue (240 deg)`, `Purple (275 deg)`, `Magenta (320 deg)`.
3. **`apply_color_grading` (3-Way Color Grading Wheels — Shadows / Midtones / Highlights):**
  - Computes Rec.709 luma `L` and smooth tonal masks: `w_shadow = (1 - L)^2`, `w_highlight = L^2`, `w_midtone = 4 * L * (1 - L)`.
  - Applies wheel tint `(hue, saturation)` and luminance shift per tonal zone (`shadow_h/s/l`, `midtone_h/s/l`, `highlight_h/s/l`) controlled interactively via `ColorGradingWheels.tsx`.
4. **`apply_calibration_and_ca` (Camera Calibration & Chromatic Aberration Defringe):**
  - `Camera Primary Calibration`: Shifts Red, Green, and Blue primary hues (`redHue`, `greenHue`, `blueHue`) and saturations (`redSat`, `greenSat`, `blueSat`) across the RGB basis matrix (Lightroom-style camera color profile calibration).
  - `Chromatic Aberration Defringe`: Suppresses high-contrast edge color fringing for Purple/Magenta (`defringePurple`) and Green (`defringeGreen`) halos.
  - Controlled via `CalibrationAndCaPanel.tsx` (two-way synced via `studio-state-sync` event + `window.__STUDIO_API__`, integrated with History Undo/Redo, Reset All, and Copy/Paste Settings).
5. **`apply_tone_curve_and_fx` (Tone Curve & Optical FX):**
  - Applies 1024-byte `curve_lut` (per-channel `R/G/B` first, then master `RGB`).
  - `Dehaze`, `Clarity` (midtone micro-contrast), `Sharpen` (4-neighbor average `* 0.25`), `Fade (Film Matte)`, `Vignette` (radial falloff exponent `1.35`), and `Film Grain` (deterministic LCG `747796405`).
6. **`apply_local_brush` (Local Adjustment Brush):**
  - `LocalBrushOverlay` paints soft radial-gradient feather dabs (`alpha = min(1, (brushOpacity / 100) * 0.85)`, eraser via `destination-out`, red overlay `showMaskOverlay`) into `brushMaskCanvasRef` and syncs the mask to the worker.
  - Rust `apply_local_brush` shapes `raw_alpha` via `alpha = (raw_alpha * 1.45).min(1.0).powf(0.75)` and applies `exposure / 36.0`, `contrast * 1.25`, `saturation * 1.35`, `temperature * 0.006`, and `clarity * 1.35`.
7. **AI Mask (`apply_ai_mask` or `apply_ai_lens_blur`):**
  - Runs `briaai/RMBG-1.4` in `ai.worker.ts` (WebGPU / Wasm).
  - `bgMode = 0`: Transparent alpha; `bgMode = 1`: Solid color (`bgColor`) + `feather`; `bgMode = 2`: **AI Lens Blur / Bokeh (Specular Bokeh Bloom)** using 3-pass separable box blur with pre-blur highlight expansion and post-blur specular bloom.

### 3.3 Geometry, Resampling, Auto Tone, Luma/Chroma Denoise & Spot Healing (`photo-engine/src/lib.rs`)
- `rotate_90_buffer`, `flip_buffer`, `straighten_buffer`, `crop_buffer`.
- `resize_buffer_lanczos3`: Separable 2D Lanczos-3 resampling for custom resize and **AI Upscale 2x (HD+)** (capped at 8K `8192px`).
- `spot_heal_and_denoise(pixels, width, height, denoise_strength, color_denoise_strength, heal_x, heal_y, heal_radius)`:
  1. **Edge-Preserving Luma Denoise:** 3x3 bilateral-style filter weighted by Rec.709 luminance difference.
  2. **YCbCr Chroma (Color) Denoise:** Converts RGB to BT.601 YCbCr, smooths `(Cb, Cr)` channels over a 5x5 Gaussian-spatial + luma-edge-preserving kernel while keeping original `y0` intact so fine detail stays sharp.
  3. **Radial Patch Healing:** Blends surrounding ring samples into `(heal_x, heal_y, heal_radius)`.
- **Auto Tone (1-Click):** Analyzes the luma histogram percentiles (`p5`, `p50`, `p95`) to automatically balance `exposure`, `contrast`, `highlights`, `shadows`, `whites`, and `blacks`.

### 3.4 Phase 3 — Dual-Mode AI Agent & Local MCP Integration (`AiAssistantPanel.tsx` + `McpBridge.tsx` + `mcp-server/`)
- **In-App BYOK AI Color Assistant (`AiAssistantPanel.tsx`, Tab `AI`):**
  - **Option 1 (`🔑 API Key`):** Supports user-supplied keys stored locally in `localStorage` for **Google Gemini (`gemini-2.5-flash`)**, **OpenAI (`gpt-4o-mini`)**, **Anthropic Claude (`claude-sonnet-4-20250514`)**, and local **Ollama (`http://localhost:11434`)**. Captures a 512px JPEG preview + current state, requests structured JSON adjustments, and applies them via `window.__STUDIO_API__`. Includes 4 quick style presets.
  - **Option 2 (`🔌 MCP`):** Built-in self-service setup guide allowing end users to download or copy standalone `server.js` in 1 click, view the `npm i @modelcontextprotocol/sdk ws zod` command, select their MCP client (**Claude Desktop**, **Cursor IDE**, **Cline / Windsurf**), customize the `server.js` path, and copy the ready-to-paste `mcpServers` JSON config.
- **Local MCP Server (`mcp-server/server.js`) & Browser Bridge (`McpBridge.tsx`):**
  - Connects external MCP clients over `stdio` to the Studio over WebSocket (`ws://localhost:3333`) with live status badge (`MCP: Connected` / `MCP: Standby`) in the canvas status bar.
  - Exposed MCP Tools:
    - `get_current_image_and_state`: Returns current Studio parameters + 640px JPEG base64 preview image.
    - `set_color_adjustments`: Applies 16 basic adjustments, `selectedLutId`, and `lutIntensity`, then triggers Wasm re-render.
    - `export_edited_image`: Triggers file export in `jpeg`, `png`, or `webp`.

### 3.5 Futuristic Cyber-Optical HUD UI & Studio Utilities (`App.tsx` + `App.css` + Components)
- **Futuristic Cyber-Optical HUD Theme (`App.css`, `Histogram.tsx`, `ToneCurve.tsx`):**
  - Frosted glass surfaces (`backdrop-filter: blur(18px)`), laser cyan (`#38bdf8`) & violet (`#a855f7`) glow tokens in Dark Mode, plus a Frosted Holo-Lab Light Mode.
  - **Optical Spectrum HUD (`Histogram.tsx`):** Deep radial-gradient optical scope card with corner HUD brackets, 4x3 grid, center reticle, glowing RGB spectrum curves, and `SHADOWS · MIDTONES · HIGHLIGHTS` footer.
  - **Laser Spline Tone Curve (`ToneCurve.tsx`):** HUD coordinate frame with channel-colored laser glow (`RGB`, `R`, `G`, `B`), area gradient fill, and optical reticle control points.
  - **Futuristic Optical Sliders (`App.css`):** Center-notched tracks, glowing cyan core thumbs, and vibrant cinematic spectrum gradients on `Temperature`, `Tint`, `Vibrance`, and `Saturation`.
- **5-Tab Vertical Inspector Rail:** Organizes tools into **Edit** (Tone, Color, Tone Curve, HSL Color Mixer, 3-Way Color Grading, Camera Calibration & CA), **Optics** (Transform, Aspect Crop, Lanczos Resize, Straighten, Detail & FX), **Mask** (AI Subject Cutout/Bokeh, Local Brush), **AI** (BYOK AI Color Assistant, MCP Setup, 2x Upscale, Luma & Color Denoise, Spot Heal), and **Batch** (Batch Presets).
- **Session Filmstrip & Copy/Paste Settings:** Bottom filmstrip for multi-photo sessions with active indicator, edited badge, quick navigation, and `Ctrl+Shift+C / V` settings copy/paste (including `calibration`).
- **Editable Value Badges (`EditableValueBadge.tsx`), Undo/Redo Stack (`MAX_HISTORY = 50`), Before/After Split Compare + `\` Peek, Export Modal (`JPEG`, `PNG`, `WebP`, `TIFF 300 DPI`, `AVIF`), Theme (`System / Light / Dark`), i18n, Clipboard paste (`Ctrl+V`).**

---

## 4. Message Protocol & Extension Bridge

### `Main Thread (App.tsx)` -> `image.worker.ts`
- `LOAD_IMAGE`: `{ pixels: ArrayBuffer, width: number, height: number }`
- `SET_LUT`: `{ cubeText: string | null }`
- `SET_MASK`: `{ mask: ArrayBuffer | null }`
- `SET_BRUSH_MASK`: `{ mask: ArrayBuffer | null }`
- `TRANSFORM_IMAGE`: `{ action: 'ROTATE_CW' | 'ROTATE_CCW' | 'FLIP_H' | 'FLIP_V' | 'STRAIGHTEN' | 'CROP' | 'RESIZE' | 'RESET_GEOMETRY', angle?: number, x?: number, y?: number, width?: number, height?: number }`
- `PROCESS`: `{ adjustments: Adjustments, hslParams: Float32Array, cgParams: Float32Array, curveLut: Uint8Array, calibration: CalibrationState, lutIntensity: number, maskOptions: MaskOptions, brushOptions: BrushOptions }`

### `image.worker.ts` -> `Main Thread (App.tsx)`
- `READY` | `GEOMETRY_UPDATED`: `{ width, height, originalPixels }` | `RENDER_DONE`: `{ pixels, width, height, histogram, renderTime }`

### `Main Thread` <-> `ai.worker.ts`
- Sends `REMOVE_BG`: `{ pixels, width, height }` -> Receives `AI_STATUS` & `MASK_DONE`: `{ mask, inferenceTime }`.

### `mcp-server/server.js` <-> `McpBridge.tsx` (`ws://localhost:3333`)
- `GET_IMAGE_AND_STATE` -> `{ state, previewBase64 }`
- `SET_COLOR_ADJUSTMENTS` -> `{ adjustments?, selectedLutId?, lutIntensity? }` -> `{ renderTime }`
- `EXPORT_IMAGE` -> `{ format, quality, fileName }` -> `{ fileName, width, height }`

### Extension Bridge Without Editing `App.tsx` (`window.__STUDIO_API__`)
- `window.__STUDIO_API__.getState()`: Returns `{ adjustments, hsl, colorGrading, curves, calibration, selectedLutId, lutIntensity, maskOptions, brushOptions }`.
- `window.__STUDIO_API__.applyPresetState(preset)`: Applies preset/parameter state (including `calibration` and `defringePurple`/`defringeGreen`) to the studio.
- `window.__STUDIO_API__.triggerRender()`: Triggers a Rust Wasm render pass.
- `window.__STUDIO_API__.getOriginalImage()`: Returns `{ data: Uint8ClampedArray, width: number, height: number }`.
- `window.__STUDIO_API__.loadProcessedBuffer(buffer: ArrayBuffer, width: number, height: number)`: Loads processed Wasm image buffer into canvas and worker.

---

## 5. Roadmap: Completed Phases & Next Steps (Phase 4 — Multi-OS Desktop App + GitHub Release)

1. **Phases 1, 2 & 3 — COMPLETED:**
  - 5-Tab Inspector, Gradient Sliders, Filmstrip + `Ctrl+Shift+C/V`, Auto Tone (1-Click), 3-Way Color Grading Wheels, Camera Calibration (RGB Primary Hue/Sat) & Chromatic Aberration Defringe (`CalibrationAndCaPanel.tsx` + `apply_calibration_and_ca`), Luma + YCbCr Color Noise Reduction, Dual-Mode AI Assistant (`BYOK API Key` + `MCP` self-service setup UI), and Local MCP Server (`mcp-server/` + `McpBridge.tsx`).
2. **Phase 4 — Cross-Platform Desktop App (Windows, macOS, Linux via Tauri v2) & Open-Source GitHub Release (IN PROGRESS):**
  - **Done (Step 1):** Removed legacy Desktop/PWA download button and modal from `web-ui/src/App.tsx`; verified clean `npm run build`.
  - **Done (Step 2):** Initialized **Tauri v2** (`web-ui/src-tauri/`), configured `tauri.conf.json` (`1440x900`, `identifier: "com.zepbra.pro-darkroom"`, `targets: "all"` for Windows/macOS/Linux), added `src-tauri/.taurignore`, and compiled all 346 Rust crates cleanly.
  - **Done (Step 3):** Upgraded UI to **Futuristic Cyber-Optical HUD** (`Histogram.tsx`, `ToneCurve.tsx`, `App.css`) with frosted glass panels, optical scope HUD, laser spline curves, and glowing optical sliders.
  - **Done (Step 4):** Wired **Camera Calibration & Chromatic Aberration Defringe** (`CalibrationAndCaPanel.tsx`, `App.tsx`, `image.worker.ts`, `photo_engine`) end-to-end with History (`Undo/Redo`), Reset All, and Copy/Paste Settings.
  - **Done (Step 5):** Launched & tested live Tauri v2 Windows desktop window (`Pro Darkroom`), cleaned all remaining Vietnamese labels/tooltips in `PerspectivePanel.tsx` (Vertical, Horizontal, Rotate, Scale + presets) and `ExportWatermarkAndExif.tsx` (EXIF empty state + Copyright Watermark controls) to 100% English UI.
  - **Step 6 (ACTIVE NOW — Local Release Build & GitHub Actions CI/CD):**
    1. **Currently running:** Local Windows release build (`npx tauri build` in `F:\rust-ai-photo-editor\web-ui`) to generate the standalone `.exe` / `.msi` installer (`target\release\bundle\nsis\`).
    2. *(Optional)* Extend `BatchPresetPanel.tsx`, `AiAssistantPanel.tsx`, and `McpBridge.tsx` to read/apply `calibration` in batch presets and AI/MCP commands.
    3. Create `.github/workflows/release.yml` using `tauri-apps/tauri-action` to automatically compile & attach **Windows (`.exe`/`.msi`)**, **macOS (`.dmg`)**, and **Linux (`.AppImage`/`.deb`)** binaries to GitHub Releases.
    4. Push repository + release tag (`v3.0.0`) to GitHub (`github.com/zepbra/rust-ai-photo-editor`).

---

## 6. Mandatory Engineering & Pacing Rules for AI Assistant in Future Chats

1. **Slow, Step-by-Step Pacing Rule (CRITICAL — Hướng dẫn chậm rãi, từng bước một):**
  - **DO NOT** dump edits across multiple files in a single response.
  - Break every feature into **small, single-file steps** (1 file per turn whenever possible: e.g., Turn 1 = Rust `lib.rs` + build check -> wait for user confirmation -> Turn 2 = Worker/Component -> wait -> Turn 3 = UI hook/CSS).
  - Clearly state **exact file path**, **exact anchor lines to search**, and **exact code to insert/replace** so the user can follow calmly without getting overwhelmed.
2. **Markdown / Code Fence Rule for Docs (`context.md`):**
  - **NEVER** nest triple backticks (```) inside a ```markdown ... ``` block (use 4-space indentation for directory trees instead of ```text).
3. **Frontend Edit Rule (`web-ui`):**
  - `App.tsx` is over 1,400 lines. Prefer creating standalone components in `web-ui/src/components/` communicating via `window.__STUDIO_API__` or minimal 2-3 line hooks in `App.tsx` rather than asking to replace the entire `App.tsx`.
4. **Rust Edit Rule (`photo-engine/src/lib.rs`):**
  - When appending new functions to `lib.rs`, provide the new code block to append plus `wasm-pack build --target web --out-dir ../web-ui/src/wasm`.
5. **USB Drive `F:` Build Rule:**
  - Always remind the user to switch drive (`F:`) first in Windows CMD and set `CARGO_TARGET_DIR=C:\tauri-build-cache` (or keep existing `src-tauri\target` cache) before `npx tauri dev` or `npx tauri build` because the workspace resides on removable USB drive `F:`.

---

## 7. Mandatory Agent Skills Activation Rules

In subsequent turns, check and invoke relevant available skills whenever context matches:

- **UI / UX / Layout / Styling (`ui-ux-pro-max`):** New UI designs, layout changes, CSS/tokens, darkroom themes, UX, accessibility, responsive fixes, or visual bugs.
- **Coding / Bugfixes / Refactoring (`ponytail`):** Writing or editing Rust/TypeScript code, bugfixes, refactors, performance, or dependency choices — keep changes minimal, clean, and concise.
- **Codebase Exploration / Skill Routing (`graphify` / `using-agent-skills`):** Analyzing repo structure, file relationships, or selecting skills for a task.
- **Architecture Trade-offs (`get-more-perspectives`):** Comparing technical options (such as Tauri v2 vs Electron, WebGPU vs Wasm SIMD, or image algorithms).
- **Feature Ideation (`generate-fresh-ideas`):** Brainstorming creative photo editing features, color styles, or AI workflows.
- **Prioritization / Pacing (`focus-my-energy`):** Breaking down roadmap tasks or choosing what to build next when feeling overloaded.
- **Skill Authoring (`skill-creator` / `skill-updater` / `writing-skills`):** Creating or updating reusable skills (such as Wasm build + UI verification).
- **Other Domain Skills When Applicable:** Use `sound-synthesis-sampling` for beat/synth/audio topics, `business_financial_analyst` for cost/pricing/revenue math, `wellness_coach` / `health-reasoning` for health/fitness topics, `prep-for-meetings` / `match-my-writing-style` for writing/style tasks, and `caveman` when ultra-terse token-saving output is requested.