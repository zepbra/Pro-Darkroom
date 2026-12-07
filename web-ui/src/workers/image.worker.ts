/// <reference lib="webworker" />
import init, {
  apply_ai_lens_blur,
  apply_ai_mask,
  apply_calibration_and_ca,
  apply_color_grading,
  apply_hsl_mixer,
  apply_local_brush,
  apply_tone_curve_and_fx,
  ColorAdjustments,
  crop_buffer,
  flip_buffer,
  Lut3D,
  perspective_transform_buffer,
  process_image,
  process_image_with_lut,
  resize_buffer_lanczos3,
  rotate_90_buffer
} from '../wasm/photo_engine';

let isWasmReady = false;

let basePixels: Uint8Array | null = null;
let baseWidth = 0;
let baseHeight = 0;
let baseMask: Uint8Array | null = null;

let originalPixels: Uint8Array | null = null;
let imageWidth = 0;
let imageHeight = 0;

let activeLut: Lut3D | null = null;
let activeMask: Uint8Array | null = null;
let brushMask: Uint8Array | null = null;

init().then(() => {
  isWasmReady = true;
  self.postMessage({ type: 'READY' });
});

self.onmessage = (e: MessageEvent) => {
  const { type, payload } = e.data;

  if (type === 'LOAD_IMAGE') {
    basePixels = new Uint8Array(payload.pixels);
    baseWidth = payload.width;
    baseHeight = payload.height;
    baseMask = null;

    originalPixels = new Uint8Array(basePixels);
    imageWidth = baseWidth;
    imageHeight = baseHeight;
    activeMask = null;
    brushMask = null;
    return;
  }

  if (type === 'SET_LUT') {
    if (!isWasmReady) return;
    if (activeLut) {
      activeLut.free();
      activeLut = null;
    }
    if (payload.cubeText) {
      try {
        activeLut = Lut3D.from_cube_str(payload.cubeText);
      } catch (err) {
        console.error('Failed to parse .cube LUT file:', err);
      }
    }
    return;
  }

  if (type === 'SET_MASK') {
    if (payload?.mask) {
      baseMask = new Uint8Array(payload.mask);
      activeMask = new Uint8Array(payload.mask);
    } else {
      baseMask = null;
      activeMask = null;
    }
    return;
  }

  if (type === 'SET_BRUSH_MASK') {
    brushMask = payload?.mask ? new Uint8Array(payload.mask) : null;
    return;
  }

  if (type === 'TRANSFORM_IMAGE') {
    if (!isWasmReady || !originalPixels || !basePixels) return;

    const { action } = payload;

    if (action === 'ROTATE_CW' || action === 'ROTATE_CCW') {
      const clockwise = action === 'ROTATE_CW';
      originalPixels = new Uint8Array(
        rotate_90_buffer(originalPixels, imageWidth, imageHeight, 4, clockwise)
      );
      basePixels = new Uint8Array(
        rotate_90_buffer(basePixels, baseWidth, baseHeight, 4, clockwise)
      );

      if (activeMask) {
        activeMask = new Uint8Array(
          rotate_90_buffer(activeMask, imageWidth, imageHeight, 1, clockwise)
        );
      }
      if (baseMask) {
        baseMask = new Uint8Array(
          rotate_90_buffer(baseMask, baseWidth, baseHeight, 1, clockwise)
        );
      }
      if (brushMask) {
        brushMask = new Uint8Array(
          rotate_90_buffer(brushMask, imageWidth, imageHeight, 1, clockwise)
        );
      }

      const oldW = imageWidth;
      imageWidth = imageHeight;
      imageHeight = oldW;

      const oldBaseW = baseWidth;
      baseWidth = baseHeight;
      baseHeight = oldBaseW;
    } else if (action === 'FLIP_H' || action === 'FLIP_V') {
      const horizontal = action === 'FLIP_H';
      originalPixels = new Uint8Array(
        flip_buffer(originalPixels, imageWidth, imageHeight, 4, horizontal)
      );
      basePixels = new Uint8Array(
        flip_buffer(basePixels, baseWidth, baseHeight, 4, horizontal)
      );

      if (activeMask) {
        activeMask = new Uint8Array(
          flip_buffer(activeMask, imageWidth, imageHeight, 1, horizontal)
        );
      }
      if (baseMask) {
        baseMask = new Uint8Array(
          flip_buffer(baseMask, baseWidth, baseHeight, 1, horizontal)
        );
      }
      if (brushMask) {
        brushMask = new Uint8Array(
          flip_buffer(brushMask, imageWidth, imageHeight, 1, horizontal)
        );
      }
    } else if (action === 'PERSPECTIVE') {
      const vertical = payload.vertical ?? 0;
      const horizontal = payload.horizontal ?? 0;
      const rotateDeg = payload.rotateDeg ?? 0;
      const scale = payload.scale ?? 100;

      const warped = new Uint8Array(basePixels);
      perspective_transform_buffer(
        warped,
        baseWidth,
        baseHeight,
        vertical,
        horizontal,
        rotateDeg,
        scale
      );
      originalPixels = warped;
      imageWidth = baseWidth;
      imageHeight = baseHeight;
    } else if (action === 'CROP') {
      const { x, y, width, height } = payload;
      originalPixels = new Uint8Array(
        crop_buffer(originalPixels, imageWidth, imageHeight, 4, x, y, width, height)
      );
      basePixels = new Uint8Array(originalPixels);

      if (activeMask) {
        activeMask = new Uint8Array(
          crop_buffer(activeMask, imageWidth, imageHeight, 1, x, y, width, height)
        );
        baseMask = new Uint8Array(activeMask);
      }
      if (brushMask) {
        brushMask = new Uint8Array(
          crop_buffer(brushMask, imageWidth, imageHeight, 1, x, y, width, height)
        );
      }

      imageWidth = width;
      imageHeight = height;
      baseWidth = width;
      baseHeight = height;
    } else if (action === 'RESIZE') {
      const targetW = Math.max(16, Math.round(payload.width));
      const targetH = Math.max(16, Math.round(payload.height));
      originalPixels = new Uint8Array(
        resize_buffer_lanczos3(originalPixels, imageWidth, imageHeight, 4, targetW, targetH)
      );
      basePixels = new Uint8Array(originalPixels);

      if (activeMask) {
        activeMask = new Uint8Array(
          resize_buffer_lanczos3(activeMask, imageWidth, imageHeight, 1, targetW, targetH)
        );
        baseMask = new Uint8Array(activeMask);
      }
      if (brushMask) {
        brushMask = new Uint8Array(
          resize_buffer_lanczos3(brushMask, imageWidth, imageHeight, 1, targetW, targetH)
        );
      }

      imageWidth = targetW;
      imageHeight = targetH;
      baseWidth = targetW;
      baseHeight = targetH;
    } else if (action === 'RESET_GEOMETRY') {
      originalPixels = new Uint8Array(basePixels);
      imageWidth = baseWidth;
      imageHeight = baseHeight;
      activeMask = baseMask ? new Uint8Array(baseMask) : null;
      brushMask = null;
    }

    const copyForMain = new Uint8Array(originalPixels);
    self.postMessage(
      {
        type: 'GEOMETRY_UPDATED',
        payload: {
          width: imageWidth,
          height: imageHeight,
          originalPixels: copyForMain.buffer,
        },
      },
      [copyForMain.buffer]
    );
    return;
  }

  if (type === 'PROCESS') {
    if (!isWasmReady || !originalPixels) return;

    const startTime = performance.now();
    const workingPixels = new Uint8Array(originalPixels);
    const a = payload.adjustments;

    // 1. White Balance, Exposure, Contrast, Tone, Vibrance/Sat & 3D LUT
    const adj = new ColorAdjustments();
    adj.exposure = a.exposure;
    adj.contrast = a.contrast;
    adj.highlights = a.highlights;
    adj.shadows = a.shadows;
    adj.whites = a.whites;
    adj.blacks = a.blacks;
    adj.temperature = a.temperature;
    adj.tint = a.tint;
    adj.vibrance = a.vibrance;
    adj.saturation = a.saturation;

    const histogram = activeLut
      ? process_image_with_lut(workingPixels, adj, activeLut, payload.lutIntensity / 100)
      : process_image(workingPixels, adj);

    adj.free();

    // 2. 8-Band HSL Color Mixer
    if (payload.hslParams && payload.hslParams.length >= 24) {
      apply_hsl_mixer(workingPixels, payload.hslParams);
    }

    // 2.5. 3-Way Color Grading Wheels (Shadows / Midtones / Highlights)
    if (payload.cgParams && payload.cgParams.length >= 11) {
      apply_color_grading(workingPixels, payload.cgParams);
    }

    // 2.6. Camera Calibration (RGB Primary) & Chromatic Aberration Defringe
    const cal = payload.calibration ?? {};
    apply_calibration_and_ca(
      workingPixels,
      imageWidth,
      imageHeight,
      cal.redHue ?? 0,
      cal.redSat ?? 0,
      cal.greenHue ?? 0,
      cal.greenSat ?? 0,
      cal.blueHue ?? 0,
      cal.blueSat ?? 0,
      a.defringePurple ?? 0,
      a.defringeGreen ?? 0
    );

    // 3. Tone Curve & Detail/Effects (Dehaze, Clarity, Sharpen, Fade, Vignette, Grain)
    const curveLut: Uint8Array = payload.curveLut || new Uint8Array(0);
    apply_tone_curve_and_fx(
      workingPixels,
      imageWidth,
      imageHeight,
      curveLut,
      a.dehaze ?? 0,
      a.fade ?? 0,
      a.clarity ?? 0,
      a.sharpen ?? 0,
      a.vignette ?? 0,
      a.grain ?? 0
    );

    // 4. Local Adjustment Brush (Chỉnh sáng, tương phản, nhiệt độ, độ nét cục bộ theo nét cọ)
    if (brushMask && payload.brushOptions?.enabled) {
      const b = payload.brushOptions;
      apply_local_brush(
        workingPixels,
        imageWidth,
        imageHeight,
        brushMask,
        b.exposure ?? 0,
        b.contrast ?? 0,
        b.saturation ?? 0,
        b.temperature ?? 0,
        b.clarity ?? 0
      );
    }

    // 5. AI Mask: Xóa phông nền HOẶC Giả lập ống kính xóa phông Bokeh (bgMode === 2)
    if (activeMask && payload.maskOptions?.enabled) {
      const {
        feather = 5,
        bgMode = 0,
        bgColor = '#ffffff',
        lensBlur = 0,
        bokehBoost = 25,
      } = payload.maskOptions;

      if (bgMode === 2) {
        apply_ai_lens_blur(
          workingPixels,
          imageWidth,
          imageHeight,
          activeMask,
          lensBlur,
          bokehBoost
        );
      } else {
        const cleanHex = bgColor.replace('#', '');
        const r = parseInt(cleanHex.slice(0, 2), 16) || 255;
        const g = parseInt(cleanHex.slice(2, 4), 16) || 255;
        const b = parseInt(cleanHex.slice(4, 6), 16) || 255;

        apply_ai_mask(workingPixels, activeMask, feather, bgMode, r, g, b);
      }
    }

    const renderTime = performance.now() - startTime;

    self.postMessage(
      {
        type: 'RENDER_DONE',
        payload: {
          pixels: workingPixels.buffer,
          width: imageWidth,
          height: imageHeight,
          histogram,
          renderTime,
        },
      },
      [workingPixels.buffer]
    );
  }
};