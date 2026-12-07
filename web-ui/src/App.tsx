import React, { useCallback, useEffect, useRef, useState } from 'react';
import './App.css';
import { AiAssistantPanel } from './components/AiAssistantPanel';
import { AiSuperResSpotPanel } from './components/AiSuperResSpotPanel';
import { BatchPresetPanel } from './components/BatchPresetPanel';
import {
  CalibrationAndCaPanel,
  type CalibrationState,
} from './components/CalibrationAndCaPanel';
import {
  type ColorGradingState,
  ColorGradingWheels,
  buildColorGradingFloatArray,
  cloneColorGrading,
  createDefaultColorGrading,
} from './components/ColorGradingWheels';
import { EditableValueBadge } from './components/EditableValueBadge';
import {
  DEFAULT_WATERMARK,
  ExportWatermarkAndExif,
  type WatermarkConfig,
  drawWatermarkOnCanvas,
} from './components/ExportWatermarkAndExif';
import { Filmstrip, type FilmstripItem } from './components/Filmstrip';
import { Histogram } from './components/Histogram';
import {
  HslMixer,
  type HslState,
  buildHslFloatArray,
  cloneHsl,
  createDefaultHsl,
} from './components/HslMixer';
import { type InspectorTabId } from './components/InspectorTabs';
import {
  type BrushOptions,
  DEFAULT_BRUSH_OPTIONS,
  LocalBrushOverlay,
  LocalBrushPanel,
} from './components/LocalBrushTool';
import { McpBridge } from './components/McpBridge';
import { PerspectivePanel } from './components/PerspectivePanel';
import {
  type CurveState,
  DEFAULT_CURVES,
  ToneCurve,
  buildFullCurveLut,
} from './components/ToneCurve';
import { getTranslation } from './i18n/translations';
import { computeAutoTone } from './utils/autoTone';
import { BUILTIN_LUTS } from './utils/lutPresets';

interface Adjustments {
  temperature: number;
  tint: number;
  exposure: number;
  contrast: number;
  highlights: number;
  shadows: number;
  whites: number;
  blacks: number;
  vibrance: number;
  saturation: number;
  clarity: number;
  dehaze: number;
  sharpen: number;
  vignette: number;
  fade: number;
  grain: number;
  defringePurple?: number;
  defringeGreen?: number;
}

interface MaskOptions {
  enabled: boolean;
  feather: number;
  bgMode: number; // 0 = Transparent, 1 = Solid Color, 2 = AI Lens Blur (Bokeh)
  bgColor: string;
  lensBlur: number;
  bokehBoost: number;
}

interface HistorySnapshot {
  label?: string;
  adjustments: Adjustments;
  hsl: HslState;
  colorGrading: ColorGradingState;
  curves: CurveState;
  calibration: CalibrationState;
  selectedLutId: string;
  customLutName: string;
  customLutText: string | null;
  lutIntensity: number;
  maskOptions: MaskOptions;
}

interface SessionPhoto extends FilmstripItem {
  snapshot: HistorySnapshot;
}

type StudioRightTab = InspectorTabId | 'ai';
type LeftDockTab = 'presets' | 'history' | 'info';
type ExportFormat = 'png' | 'jpeg' | 'webp' | 'tiff' | 'avif';
type ResizeMode = 'scale' | 'longEdge';
type AspectPreset = 'free' | '1:1' | '4:3' | '16:9' | '9:16';
type ThemeMode = 'system' | 'light' | 'dark';

interface CropBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

const DEFAULT_ADJUSTMENTS: Adjustments = {
  temperature: 0,
  tint: 0,
  exposure: 0,
  contrast: 0,
  highlights: 0,
  shadows: 0,
  whites: 0,
  blacks: 0,
  vibrance: 0,
  saturation: 0,
  clarity: 0,
  dehaze: 0,
  sharpen: 0,
  vignette: 0,
  fade: 0,
  grain: 0,
  defringePurple: 0,
  defringeGreen: 0,
};

const DEFAULT_CALIBRATION: CalibrationState = {
  redHue: 0,
  redSat: 0,
  greenHue: 0,
  greenSat: 0,
  blueHue: 0,
  blueSat: 0,
  defringePurple: 0,
  defringeGreen: 0,
};

const DEFAULT_MASK_OPTIONS: MaskOptions = {
  enabled: true,
  feather: 5,
  bgMode: 0,
  bgColor: '#ffffff',
  lensBlur: 45,
  bokehBoost: 25,
};

const MAX_HISTORY = 50;

function cloneCurves(c: CurveState): CurveState {
  return {
    rgb: c.rgb.map((p) => ({ ...p })),
    r: c.r.map((p) => ({ ...p })),
    g: c.g.map((p) => ({ ...p })),
    b: c.b.map((p) => ({ ...p })),
  };
}

function cloneSnapshot(s: HistorySnapshot): HistorySnapshot {
  return {
    label: s.label,
    adjustments: { ...s.adjustments },
    hsl: cloneHsl(s.hsl),
    colorGrading: cloneColorGrading(s.colorGrading),
    curves: cloneCurves(s.curves),
    calibration: { ...s.calibration },
    selectedLutId: s.selectedLutId,
    customLutName: s.customLutName,
    customLutText: s.customLutText,
    lutIntensity: s.lutIntensity,
    maskOptions: { ...s.maskOptions },
  };
}

function createInitialSnapshot(): HistorySnapshot {
  return {
    label: 'Original Import',
    adjustments: { ...DEFAULT_ADJUSTMENTS },
    hsl: createDefaultHsl(),
    colorGrading: createDefaultColorGrading(),
    curves: cloneCurves(DEFAULT_CURVES),
    calibration: { ...DEFAULT_CALIBRATION },
    selectedLutId: 'none',
    customLutName: '',
    customLutText: null,
    lutIntensity: 100,
    maskOptions: { ...DEFAULT_MASK_OPTIONS },
  };
}

function describeSnapshotDiff(prev: HistorySnapshot | undefined, next: HistorySnapshot): string {
  if (!prev) return 'Original Import';
  const adjKeys = Object.keys(next.adjustments) as (keyof Adjustments)[];
  for (const k of adjKeys) {
    if (prev.adjustments[k] !== next.adjustments[k]) {
      const title = k.charAt(0).toUpperCase() + k.slice(1);
      const val = next.adjustments[k] ?? 0;
      return `${title} (${val > 0 ? `+${val}` : val})`;
    }
  }
  if (JSON.stringify(prev.calibration) !== JSON.stringify(next.calibration)) {
    return 'Calibration & CA';
  }
  if (prev.selectedLutId !== next.selectedLutId || prev.lutIntensity !== next.lutIntensity) {
    return next.selectedLutId === 'none'
      ? 'Reset 3D LUT'
      : `LUT: ${next.customLutName || next.selectedLutId} (${next.lutIntensity}%)`;
  }
  if (JSON.stringify(prev.curves) !== JSON.stringify(next.curves)) return 'Tone Curve';
  if (JSON.stringify(prev.hsl) !== JSON.stringify(next.hsl)) return 'HSL Color Mixer';
  if (JSON.stringify(prev.colorGrading) !== JSON.stringify(next.colorGrading)) return 'Color Grading';
  if (JSON.stringify(prev.maskOptions) !== JSON.stringify(next.maskOptions)) return 'AI Mask Settings';
  return 'Adjustment Update';
}

function areSnapshotsEqual(a: HistorySnapshot, b: HistorySnapshot): boolean {
  return (
    a.selectedLutId === b.selectedLutId &&
    a.customLutName === b.customLutName &&
    a.lutIntensity === b.lutIntensity &&
    JSON.stringify(a.adjustments) === JSON.stringify(b.adjustments) &&
    JSON.stringify(a.hsl) === JSON.stringify(b.hsl) &&
    JSON.stringify(a.colorGrading) === JSON.stringify(b.colorGrading) &&
    JSON.stringify(a.curves) === JSON.stringify(b.curves) &&
    JSON.stringify(a.calibration) === JSON.stringify(b.calibration) &&
    JSON.stringify(a.maskOptions) === JSON.stringify(b.maskOptions)
  );
}

function isSnapshotModified(s: HistorySnapshot): boolean {
  return !areSnapshotsEqual(s, createInitialSnapshot());
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function encodeRgbaToTiffBlob(rgba: Uint8ClampedArray, width: number, height: number): Blob {
  const pixelBytes = width * height * 4;
  const headerSize = 8;
  const ifdEntryCount = 13;
  const ifdSize = 2 + ifdEntryCount * 12 + 4;
  const bpsOffset = headerSize + ifdSize;
  const xResOffset = bpsOffset + 8;
  const yResOffset = xResOffset + 8;
  const pixelDataOffset = yResOffset + 8;

  const totalSize = pixelDataOffset + pixelBytes;
  const buffer = new ArrayBuffer(totalSize);
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);

  view.setUint16(0, 0x4949, true);
  view.setUint16(2, 42, true);
  view.setUint32(4, headerSize, true);

  let pos = headerSize;
  view.setUint16(pos, ifdEntryCount, true);
  pos += 2;

  const writeTag = (tag: number, type: number, count: number, value: number) => {
    view.setUint16(pos, tag, true);
    view.setUint16(pos + 2, type, true);
    view.setUint32(pos + 4, count, true);
    view.setUint32(pos + 8, value, true);
    pos += 12;
  };

  writeTag(256, 4, 1, width);
  writeTag(257, 4, 1, height);
  writeTag(258, 3, 4, bpsOffset);
  writeTag(259, 3, 1, 1);
  writeTag(262, 3, 1, 2);
  writeTag(273, 4, 1, pixelDataOffset);
  writeTag(277, 3, 1, 4);
  writeTag(278, 4, 1, height);
  writeTag(279, 4, 1, pixelBytes);
  writeTag(282, 5, 1, xResOffset);
  writeTag(283, 5, 1, yResOffset);
  writeTag(296, 3, 1, 2);
  writeTag(338, 3, 1, 2);

  view.setUint32(pos, 0, true);

  for (let i = 0; i < 4; i++) {
    view.setUint16(bpsOffset + i * 2, 8, true);
  }
  view.setUint32(xResOffset, 300, true);
  view.setUint32(xResOffset + 4, 1, true);
  view.setUint32(yResOffset, 300, true);
  view.setUint32(yResOffset + 4, 1, true);

  bytes.set(rgba, pixelDataOffset);
  return new Blob([buffer], { type: 'image/tiff' });
}

function getAspectRatioValue(preset: AspectPreset): number | null {
  switch (preset) {
    case '1:1':
      return 1;
    case '4:3':
      return 4 / 3;
    case '16:9':
      return 16 / 9;
    case '9:16':
      return 9 / 16;
    default:
      return null;
  }
}

export function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const originalCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const brushMaskCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const compareStageRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = useRef<HTMLElement | null>(null);
  const imageWorkerRef = useRef<Worker | null>(null);
  const aiWorkerRef = useRef<Worker | null>(null);

  const originalImageDataRef = useRef<{
    data: Uint8ClampedArray;
    width: number;
    height: number;
  } | null>(null);

  const isProcessingRef = useRef(false);
  const pendingPayloadRef = useRef<{
    adjustments: Adjustments;
    hsl: HslState;
    colorGrading: ColorGradingState;
    curves: CurveState;
    calibration: CalibrationState;
    lutIntensity: number;
    maskOptions: MaskOptions;
    brushOptions: BrushOptions;
  } | null>(null);

  const latestParamsRef = useRef({
    adjustments: DEFAULT_ADJUSTMENTS,
    hsl: createDefaultHsl(),
    colorGrading: createDefaultColorGrading(),
    curves: DEFAULT_CURVES,
    calibration: DEFAULT_CALIBRATION,
    lutIntensity: 100,
    maskOptions: DEFAULT_MASK_OPTIONS,
    brushOptions: DEFAULT_BRUSH_OPTIONS,
  });

  const [themeMode, setThemeMode] = useState<ThemeMode>(() => {
    return (localStorage.getItem('studio_theme') as ThemeMode) || 'dark';
  });
  const [activeTab, setActiveTab] = useState<StudioRightTab>('edit');
  const [leftTab, setLeftTab] = useState<LeftDockTab>('presets');
  const [isLeftDockOpen, setIsLeftDockOpen] = useState<boolean>(true);
  const [isRightDockOpen, setIsRightDockOpen] = useState<boolean>(true);

  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isSpacePressed, setIsSpacePressed] = useState<boolean>(false);
  const [isPanning, setIsPanning] = useState<boolean>(false);
  const panStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);

  const [sessionPhotos, setSessionPhotos] = useState<SessionPhoto[]>([]);
  const [activePhotoId, setActivePhotoId] = useState<string | null>(null);

  type CopiedSettings = Pick<
    HistorySnapshot,
    | 'adjustments'
    | 'hsl'
    | 'colorGrading'
    | 'curves'
    | 'calibration'
    | 'selectedLutId'
    | 'customLutName'
    | 'customLutText'
    | 'lutIntensity'
  >;
  const [copiedSettings, setCopiedSettings] = useState<CopiedSettings | null>(null);

  const t = getTranslation();

  useEffect(() => {
    localStorage.setItem('studio_theme', themeMode);
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');

    const applyResolvedTheme = () => {
      const resolved =
        themeMode === 'system' ? (mediaQuery.matches ? 'dark' : 'light') : themeMode;
      document.documentElement.setAttribute('data-theme', resolved);
    };

    applyResolvedTheme();
    mediaQuery.addEventListener('change', applyResolvedTheme);
    return () => mediaQuery.removeEventListener('change', applyResolvedTheme);
  }, [themeMode]);

  const [isWasmReady, setIsWasmReady] = useState(false);
  const [hasImage, setHasImage] = useState(false);
  const [activeFileName, setActiveFileName] = useState<string>('');
  const [isDragging, setIsDragging] = useState(false);
  const [imageSize, setImageSize] = useState({ width: 0, height: 0 });
  const [renderTime, setRenderTime] = useState<number>(0);

  const [isBrushMode, setIsBrushMode] = useState(false);
  const [brushSize, setBrushSize] = useState(65);
  const [brushFeather, setBrushFeather] = useState(60);
  const [brushOpacity, setBrushOpacity] = useState(70);
  const [isBrushEraser, setIsBrushEraser] = useState(false);
  const [showBrushOverlay, setShowBrushOverlay] = useState(true);
  const [brushOptions, setBrushOptions] = useState<BrushOptions>(DEFAULT_BRUSH_OPTIONS);

  const [resizeW, setResizeW] = useState<number>(0);
  const [resizeH, setResizeH] = useState<number>(0);
  const [lockAspect, setLockAspect] = useState<boolean>(true);
  const [isResizeOpen, setIsResizeOpen] = useState<boolean>(false);

  const [isCompareMode, setIsCompareMode] = useState(false);
  const [splitPercent, setSplitPercent] = useState(50);
  const [isSlidingSplit, setIsSlidingSplit] = useState(false);
  const [isPeekingOriginal, setIsPeekingOriginal] = useState(false);

  const [straightenAngle, setStraightenAngle] = useState<number>(0);
  const [isCropMode, setIsCropMode] = useState<boolean>(false);
  const [aspectPreset, setAspectPreset] = useState<AspectPreset>('free');
  const [cropBox, setCropBox] = useState<CropBox>({ x: 0.1, y: 0.1, w: 0.8, h: 0.8 });
  const cropDragRef = useRef<{
    mode: 'move' | 'nw' | 'ne' | 'sw' | 'se';
    startX: number;
    startY: number;
    startBox: CropBox;
  } | null>(null);

  const [isExportOpen, setIsExportOpen] = useState(false);
  const [exportFileName, setExportFileName] = useState('pro-darkroom-export');
  const [exportFormat, setExportFormat] = useState<ExportFormat>('jpeg');
  const [exportQuality, setExportQuality] = useState<number>(92);
  const [exportMatteColor, setExportMatteColor] = useState<string>('#ffffff');
  const [resizeMode, setResizeMode] = useState<ResizeMode>('scale');
  const [exportScale, setExportScale] = useState<number>(1);
  const [exportLongEdge, setExportLongEdge] = useState<number>(2048);
  const [estimatedSize, setEstimatedSize] = useState<string>('');
  const [actualExportNote, setActualExportNote] = useState<string>('');
  const [watermark, setWatermark] = useState<WatermarkConfig>(DEFAULT_WATERMARK);

  const [adjustments, setAdjustments] = useState<Adjustments>(DEFAULT_ADJUSTMENTS);
  const [hsl, setHsl] = useState<HslState>(createDefaultHsl);
  const [colorGrading, setColorGrading] = useState<ColorGradingState>(createDefaultColorGrading);
  const [curves, setCurves] = useState<CurveState>(DEFAULT_CURVES);
  const [calibration, setCalibration] = useState<CalibrationState>(DEFAULT_CALIBRATION);
  const [selectedLutId, setSelectedLutId] = useState<string>('none');
  const [customLutName, setCustomLutName] = useState<string>('');
  const [customLutText, setCustomLutText] = useState<string | null>(null);
  const [lutIntensity, setLutIntensity] = useState<number>(100);
  const [histogram, setHistogram] = useState<Uint32Array | null>(null);

  const [history, setHistory] = useState<HistorySnapshot[]>(() => [createInitialSnapshot()]);
  const [historyIndex, setHistoryIndex] = useState<number>(0);
  const historyRef = useRef<{ list: HistorySnapshot[]; index: number }>({
    list: [createInitialSnapshot()],
    index: 0,
  });

  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    'White Balance': true,
    'Light & Tone': true,
    Presence: true,
    'Detail & Effects': true,
  });

  const [aiStatus, setAiStatus] = useState<{
    status: 'idle' | 'loading' | 'ready' | 'processing' | 'error';
    progress: number;
    message: string;
  }>({
    status: 'idle',
    progress: 0,
    message: '',
  });
  const [aiInferenceTime, setAiInferenceTime] = useState<number | null>(null);
  const [hasMask, setHasMask] = useState(false);
  const [maskOptions, setMaskOptions] = useState<MaskOptions>(DEFAULT_MASK_OPTIONS);

  const notifyCalibrationSync = useCallback(() => {
    window.dispatchEvent(new Event('studio-state-sync'));
  }, []);

  const resetZoomPan = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const setZoomClamped = useCallback((nextZoom: number) => {
    const clamped = Math.max(0.15, Math.min(8, Number(nextZoom.toFixed(2))));
    setZoom(clamped);
    if (clamped === 1) {
      setPan({ x: 0, y: 0 });
    }
  }, []);

  useEffect(() => {
    latestParamsRef.current = {
      adjustments,
      hsl,
      colorGrading,
      curves,
      calibration,
      lutIntensity,
      maskOptions,
      brushOptions,
    };
  }, [adjustments, hsl, colorGrading, curves, calibration, lutIntensity, maskOptions, brushOptions]);

  const buildCurrentSnapshot = useCallback(
    (): HistorySnapshot => ({
      adjustments: { ...adjustments },
      hsl: cloneHsl(hsl),
      colorGrading: cloneColorGrading(colorGrading),
      curves: cloneCurves(curves),
      calibration: { ...calibration },
      selectedLutId,
      customLutName,
      customLutText,
      lutIntensity,
      maskOptions: { ...maskOptions },
    }),
    [
      adjustments,
      hsl,
      colorGrading,
      curves,
      calibration,
      selectedLutId,
      customLutName,
      customLutText,
      lutIntensity,
      maskOptions,
    ]
  );

  useEffect(() => {
    if (!activePhotoId) return;
    const snap = buildCurrentSnapshot();
    const modified = isSnapshotModified(snap);
    setSessionPhotos((prev) =>
      prev.map((item) =>
        item.id === activePhotoId ? { ...item, snapshot: snap, hasEdits: modified } : item
      )
    );
  }, [activePhotoId, buildCurrentSnapshot]);

  const commitHistory = useCallback(
    (override?: Partial<HistorySnapshot>) => {
      const nextSnap: HistorySnapshot = {
        adjustments: override?.adjustments ? { ...override.adjustments } : { ...adjustments },
        hsl: override?.hsl ? cloneHsl(override.hsl) : cloneHsl(hsl),
        colorGrading: override?.colorGrading
          ? cloneColorGrading(override.colorGrading)
          : cloneColorGrading(colorGrading),
        curves: override?.curves ? cloneCurves(override.curves) : cloneCurves(curves),
        calibration: override?.calibration
          ? { ...override.calibration }
          : { ...calibration },
        selectedLutId: override?.selectedLutId ?? selectedLutId,
        customLutName: override?.customLutName ?? customLutName,
        customLutText:
          override?.customLutText !== undefined ? override.customLutText : customLutText,
        lutIntensity: override?.lutIntensity ?? lutIntensity,
        maskOptions: override?.maskOptions ? { ...override.maskOptions } : { ...maskOptions },
      };

      const { list, index } = historyRef.current;
      const currentSnap = list[index];
      if (currentSnap && areSnapshotsEqual(currentSnap, nextSnap)) return;

      nextSnap.label = override?.label || describeSnapshotDiff(currentSnap, nextSnap);

      const sliced = list.slice(0, index + 1);
      sliced.push(nextSnap);
      if (sliced.length > MAX_HISTORY) {
        sliced.shift();
      }
      const nextIndex = sliced.length - 1;
      historyRef.current = { list: sliced, index: nextIndex };
      setHistory(sliced);
      setHistoryIndex(nextIndex);
    },
    [
      adjustments,
      hsl,
      colorGrading,
      curves,
      calibration,
      selectedLutId,
      customLutName,
      customLutText,
      lutIntensity,
      maskOptions,
    ]
  );

  const applySnapshot = useCallback(
    (snap: HistorySnapshot) => {
      const nextCal = { ...DEFAULT_CALIBRATION, ...snap.calibration };
      setAdjustments({ ...snap.adjustments });
      setHsl(cloneHsl(snap.hsl));
      setColorGrading(cloneColorGrading(snap.colorGrading));
      setCurves(cloneCurves(snap.curves));
      setCalibration(nextCal);
      setSelectedLutId(snap.selectedLutId);
      setCustomLutName(snap.customLutName);
      setCustomLutText(snap.customLutText);
      setLutIntensity(snap.lutIntensity);
      setMaskOptions({ ...snap.maskOptions });
      notifyCalibrationSync();

      const cubeText =
        snap.selectedLutId === 'custom'
          ? snap.customLutText
          : BUILTIN_LUTS.find((p) => p.id === snap.selectedLutId)?.cubeText || null;

      imageWorkerRef.current?.postMessage({
        type: 'SET_LUT',
        payload: { cubeText },
      });
    },
    [notifyCalibrationSync]
  );

  const handleJumpHistory = useCallback(
    (targetIndex: number) => {
      const { list } = historyRef.current;
      if (targetIndex < 0 || targetIndex >= list.length) return;
      historyRef.current = { list, index: targetIndex };
      setHistoryIndex(targetIndex);
      applySnapshot(list[targetIndex]);
    },
    [applySnapshot]
  );

  const handleUndo = useCallback(() => {
    const { list, index } = historyRef.current;
    if (index <= 0) return;
    const nextIndex = index - 1;
    historyRef.current = { list, index: nextIndex };
    setHistoryIndex(nextIndex);
    applySnapshot(list[nextIndex]);
  }, [applySnapshot]);

  const handleRedo = useCallback(() => {
    const { list, index } = historyRef.current;
    if (index >= list.length - 1) return;
    const nextIndex = index + 1;
    historyRef.current = { list, index: nextIndex };
    setHistoryIndex(nextIndex);
    applySnapshot(list[nextIndex]);
  }, [applySnapshot]);

  const requestRender = useCallback(
    (
      adj: Adjustments,
      hslState: HslState,
      cgState: ColorGradingState,
      crv: CurveState,
      calState: CalibrationState,
      intensity: number,
      mOpts: MaskOptions,
      bOpts: BrushOptions
    ) => {
      if (!imageWorkerRef.current || !isWasmReady || !originalImageDataRef.current) return;

      if (isProcessingRef.current) {
        pendingPayloadRef.current = {
          adjustments: adj,
          hsl: hslState,
          colorGrading: cgState,
          curves: crv,
          calibration: calState,
          lutIntensity: intensity,
          maskOptions: mOpts,
          brushOptions: bOpts,
        };
        return;
      }

      isProcessingRef.current = true;
      const curveLut = buildFullCurveLut(crv);
      const hslParams = buildHslFloatArray(hslState);
      const cgParams = buildColorGradingFloatArray(cgState);

      imageWorkerRef.current.postMessage({
        type: 'PROCESS',
        payload: {
          adjustments: adj,
          hslParams,
          cgParams,
          curveLut,
          calibration: calState,
          lutIntensity: intensity,
          maskOptions: mOpts,
          brushOptions: bOpts,
        },
      });
    },
    [isWasmReady]
  );

  const syncBrushMaskToWorker = useCallback(() => {
    const mc = brushMaskCanvasRef.current;
    if (!mc || !imageWorkerRef.current || imageSize.width <= 0 || imageSize.height <= 0) return;
    const ctx = mc.getContext('2d');
    if (!ctx) return;

    const imgData = ctx.getImageData(0, 0, imageSize.width, imageSize.height).data;
    const count = imageSize.width * imageSize.height;
    const alphaMask = new Uint8Array(count);
    for (let i = 0; i < count; i++) {
      alphaMask[i] = imgData[i * 4 + 3];
    }

    imageWorkerRef.current.postMessage(
      { type: 'SET_BRUSH_MASK', payload: { mask: alphaMask.buffer } },
      [alphaMask.buffer]
    );
    const p = latestParamsRef.current;
    requestRender(
      p.adjustments,
      p.hsl,
      p.colorGrading,
      p.curves,
      p.calibration,
      p.lutIntensity,
      p.maskOptions,
      p.brushOptions
    );
  }, [imageSize.width, imageSize.height, requestRender]);

  const handleClearBrushMask = useCallback(() => {
    const mc = brushMaskCanvasRef.current;
    if (mc) {
      const ctx = mc.getContext('2d');
      ctx?.clearRect(0, 0, mc.width, mc.height);
    }
    setIsBrushMode(false);
    imageWorkerRef.current?.postMessage({ type: 'SET_BRUSH_MASK', payload: { mask: null } });
    const p = latestParamsRef.current;
    requestRender(
      p.adjustments,
      p.hsl,
      p.colorGrading,
      p.curves,
      p.calibration,
      p.lutIntensity,
      p.maskOptions,
      p.brushOptions
    );
  }, [requestRender]);

  useEffect(() => {
    (window as any).__STUDIO_API__ = {
      getState: () => ({
        adjustments,
        hsl,
        colorGrading,
        curves,
        calibration,
        selectedLutId,
        lutIntensity,
        maskOptions,
        brushOptions,
      }),
      applyPresetState: (
        preset: Partial<HistorySnapshot> & { calibration?: Partial<CalibrationState> }
      ) => {
        if (preset.adjustments) setAdjustments({ ...DEFAULT_ADJUSTMENTS, ...preset.adjustments });
        if (preset.hsl) setHsl(cloneHsl(preset.hsl));
        if (preset.colorGrading) setColorGrading(cloneColorGrading(preset.colorGrading));
        if (preset.curves) setCurves(cloneCurves(preset.curves));
        if (preset.calibration) {
          setCalibration((prev) => ({ ...prev, ...preset.calibration }));
        }
        if (preset.selectedLutId) handleLutChange(preset.selectedLutId);
        if (typeof preset.lutIntensity === 'number') setLutIntensity(preset.lutIntensity);
      },
      triggerRender: () => {
        const p = latestParamsRef.current;
        requestRender(
          p.adjustments,
          p.hsl,
          p.colorGrading,
          p.curves,
          p.calibration,
          p.lutIntensity,
          p.maskOptions,
          p.brushOptions
        );
      },
      getOriginalImage: () => originalImageDataRef.current,
      loadProcessedBuffer: (buffer: ArrayBuffer, width: number, height: number) => {
        const clamped = new Uint8ClampedArray(buffer.slice(0));
        originalImageDataRef.current = { data: clamped, width, height };
        setImageSize({ width, height });
        setResizeW(width);
        setResizeH(height);

        const canvas = canvasRef.current;
        const origCanvas = originalCanvasRef.current;
        if (canvas && origCanvas) {
          canvas.width = width;
          canvas.height = height;
          origCanvas.width = width;
          origCanvas.height = height;
          origCanvas.getContext('2d')?.putImageData(new ImageData(clamped, width, height), 0, 0);
        }

        imageWorkerRef.current?.postMessage(
          { type: 'LOAD_IMAGE', payload: { pixels: buffer, width, height } },
          [buffer]
        );
        const p = latestParamsRef.current;
        requestRender(
          p.adjustments,
          p.hsl,
          p.colorGrading,
          p.curves,
          p.calibration,
          p.lutIntensity,
          p.maskOptions,
          p.brushOptions
        );
      },
    };
  });

  useEffect(() => {
    const imgWorker = new Worker(new URL('./workers/image.worker.ts', import.meta.url), {
      type: 'module',
    });
    imageWorkerRef.current = imgWorker;

    imgWorker.onmessage = (e: MessageEvent) => {
      const { type, payload } = e.data;

      if (type === 'READY') {
        setIsWasmReady(true);
      } else if (type === 'GEOMETRY_UPDATED') {
        const { width, height, originalPixels } = payload as {
          width: number;
          height: number;
          originalPixels: ArrayBuffer;
        };

        const clamped = new Uint8ClampedArray(originalPixels);
        originalImageDataRef.current = {
          data: clamped,
          width,
          height,
        };
        setImageSize({ width, height });
        setResizeW(width);
        setResizeH(height);

        const canvas = canvasRef.current;
        const origCanvas = originalCanvasRef.current;
        if (canvas && origCanvas) {
          canvas.width = width;
          canvas.height = height;
          origCanvas.width = width;
          origCanvas.height = height;
          const origCtx = origCanvas.getContext('2d');
          if (origCtx) {
            origCtx.putImageData(new ImageData(clamped, width, height), 0, 0);
          }
        }

        const p = latestParamsRef.current;
        isProcessingRef.current = true;
        const curveLut = buildFullCurveLut(p.curves);
        const hslParams = buildHslFloatArray(p.hsl);
        const cgParams = buildColorGradingFloatArray(p.colorGrading);
        imgWorker.postMessage({
          type: 'PROCESS',
          payload: {
            adjustments: p.adjustments,
            hslParams,
            cgParams,
            curveLut,
            calibration: p.calibration,
            lutIntensity: p.lutIntensity,
            maskOptions: p.maskOptions,
            brushOptions: p.brushOptions,
          },
        });
      } else if (type === 'RENDER_DONE') {
        const canvas = canvasRef.current;
        if (canvas) {
          const w = payload.width || canvas.width;
          const h = payload.height || canvas.height;
          if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w;
            canvas.height = h;
          }
          const ctx = canvas.getContext('2d');
          if (ctx) {
            const clamped = new Uint8ClampedArray(payload.pixels);
            const imgData = new ImageData(clamped, w, h);
            ctx.putImageData(imgData, 0, 0);
          }
        }

        setHistogram(payload.histogram);
        setRenderTime(payload.renderTime);
        isProcessingRef.current = false;

        if (pendingPayloadRef.current) {
          const next = pendingPayloadRef.current;
          pendingPayloadRef.current = null;
          requestRender(
            next.adjustments,
            next.hsl,
            next.colorGrading,
            next.curves,
            next.calibration,
            next.lutIntensity,
            next.maskOptions,
            next.brushOptions
          );
        }
      }
    };

    const aiWorker = new Worker(new URL('./workers/ai.worker.ts', import.meta.url), {
      type: 'module',
    });
    aiWorkerRef.current = aiWorker;

    aiWorker.onmessage = (e: MessageEvent) => {
      const { type, payload } = e.data;

      if (type === 'AI_STATUS') {
        setAiStatus(payload);
      } else if (type === 'AI_ERROR') {
        setAiStatus({ status: 'error', progress: 0, message: payload });
      } else if (type === 'MASK_DONE') {
        const { mask, inferenceTime } = payload as {
          mask: ArrayBuffer;
          inferenceTime: number;
        };

        setAiInferenceTime(inferenceTime);
        setAiStatus({ status: 'ready', progress: 100, message: 'OK' });
        setHasMask(true);

        setMaskOptions((prev) => {
          const nextMaskOpts = { ...prev, enabled: true };
          commitHistory({ label: 'AI Background Mask', maskOptions: nextMaskOpts });
          return nextMaskOpts;
        });

        if (imageWorkerRef.current) {
          imageWorkerRef.current.postMessage(
            { type: 'SET_MASK', payload: { mask } },
            [mask]
          );
        }
      }
    };

    return () => {
      imgWorker.terminate();
      aiWorker.terminate();
    };
  }, []);

  useEffect(() => {
    if (hasImage && isWasmReady) {
      requestRender(
        adjustments,
        hsl,
        colorGrading,
        curves,
        calibration,
        lutIntensity,
        maskOptions,
        brushOptions
      );
    }
  }, [
    adjustments,
    hsl,
    colorGrading,
    curves,
    calibration,
    lutIntensity,
    maskOptions,
    brushOptions,
    hasMask,
    hasImage,
    isWasmReady,
    requestRender,
  ]);

  const openPhotoIntoStage = useCallback(
    (file: File, restoredSnapshot?: HistorySnapshot) => {
      if (!file.type.startsWith('image/')) return;
      const baseName = file.name.replace(/\.[^/.]+$/, '') || 'clipboard-photo';
      setActiveFileName(file.name || 'clipboard-photo.png');
      setExportFileName(`${baseName}-edited`);

      const img = new Image();
      img.onload = () => {
        const canvas = canvasRef.current;
        const origCanvas = originalCanvasRef.current;
        if (!canvas || !origCanvas) return;

        canvas.width = img.width;
        canvas.height = img.height;
        origCanvas.width = img.width;
        origCanvas.height = img.height;
        setImageSize({ width: img.width, height: img.height });
        setResizeW(img.width);
        setResizeH(img.height);
        resetZoomPan();

        const ctx = canvas.getContext('2d');
        const origCtx = origCanvas.getContext('2d');
        if (!ctx || !origCtx) return;

        ctx.drawImage(img, 0, 0);
        origCtx.drawImage(img, 0, 0);
        const imageData = ctx.getImageData(0, 0, img.width, img.height);

        originalImageDataRef.current = {
          data: new Uint8ClampedArray(imageData.data),
          width: img.width,
          height: img.height,
        };

        const initSnap = restoredSnapshot ? cloneSnapshot(restoredSnapshot) : createInitialSnapshot();
        initSnap.label = 'Original Import';
        historyRef.current = { list: [initSnap], index: 0 };
        setHistory([initSnap]);
        setHistoryIndex(0);

        setAdjustments(initSnap.adjustments);
        setHsl(initSnap.hsl);
        setColorGrading(initSnap.colorGrading);
        setCurves(initSnap.curves);
        setCalibration({ ...DEFAULT_CALIBRATION, ...initSnap.calibration });
        setSelectedLutId(initSnap.selectedLutId);
        setCustomLutName(initSnap.customLutName);
        setCustomLutText(initSnap.customLutText);
        setLutIntensity(initSnap.lutIntensity);
        setHasMask(false);
        setAiInferenceTime(null);
        setMaskOptions(initSnap.maskOptions);
        setBrushOptions(DEFAULT_BRUSH_OPTIONS);
        setIsBrushMode(false);
        setSplitPercent(50);
        setStraightenAngle(0);
        setIsCropMode(false);
        setIsResizeOpen(false);
        notifyCalibrationSync();

        const mc = brushMaskCanvasRef.current;
        if (mc) {
          mc.width = img.width;
          mc.height = img.height;
          mc.getContext('2d')?.clearRect(0, 0, img.width, img.height);
        }

        const cubeText =
          initSnap.selectedLutId === 'custom'
            ? initSnap.customLutText
            : BUILTIN_LUTS.find((p) => p.id === initSnap.selectedLutId)?.cubeText || null;

        imageWorkerRef.current?.postMessage({
          type: 'SET_LUT',
          payload: { cubeText },
        });
        imageWorkerRef.current?.postMessage({
          type: 'SET_MASK',
          payload: { mask: null },
        });
        imageWorkerRef.current?.postMessage({
          type: 'SET_BRUSH_MASK',
          payload: { mask: null },
        });

        const workerBuffer = new Uint8ClampedArray(imageData.data).buffer;
        imageWorkerRef.current?.postMessage(
          {
            type: 'LOAD_IMAGE',
            payload: { pixels: workerBuffer, width: img.width, height: img.height },
          },
          [workerBuffer]
        );

        setHasImage(true);
        requestRender(
          initSnap.adjustments,
          initSnap.hsl,
          initSnap.colorGrading,
          initSnap.curves,
          initSnap.calibration,
          initSnap.lutIntensity,
          initSnap.maskOptions,
          DEFAULT_BRUSH_OPTIONS
        );
        URL.revokeObjectURL(img.src);
      };
      img.src = URL.createObjectURL(file);
    },
    [requestRender, resetZoomPan, notifyCalibrationSync]
  );

  const addFilesToSession = useCallback(
    (files: FileList | File[]) => {
      const imageFiles = Array.from(files).filter((f) => f.type.startsWith('image/'));
      if (imageFiles.length === 0) return;

      const newItems: SessionPhoto[] = imageFiles.map((file, i) => ({
        id: `${Date.now()}-${i}-${Math.random().toString(36).slice(2, 7)}`,
        file,
        name: file.name || `photo-${i + 1}`,
        thumbUrl: URL.createObjectURL(file),
        hasEdits: false,
        snapshot: createInitialSnapshot(),
      }));

      setSessionPhotos((prev) => [...prev, ...newItems]);
      const first = newItems[0];
      setActivePhotoId(first.id);
      openPhotoIntoStage(first.file, first.snapshot);
    },
    [openPhotoIntoStage]
  );

  const handleSelectSessionPhoto = useCallback(
    (id: string) => {
      if (id === activePhotoId) return;
      const target = sessionPhotos.find((p) => p.id === id);
      if (!target) return;
      setActivePhotoId(target.id);
      openPhotoIntoStage(target.file, target.snapshot);
    },
    [activePhotoId, sessionPhotos, openPhotoIntoStage]
  );

  const handleRemoveSessionPhoto = useCallback(
    (id: string) => {
      setSessionPhotos((prev) => {
        const idx = prev.findIndex((p) => p.id === id);
        if (idx === -1) return prev;
        URL.revokeObjectURL(prev[idx].thumbUrl);
        const nextList = prev.filter((p) => p.id !== id);
        if (id === activePhotoId && nextList.length > 0) {
          const fallback = nextList[Math.min(idx, nextList.length - 1)];
          setActivePhotoId(fallback.id);
          openPhotoIntoStage(fallback.file, fallback.snapshot);
        }
        return nextList;
      });
    },
    [activePhotoId, openPhotoIntoStage]
  );

  const handleCopySettings = useCallback(() => {
    if (!hasImage) return;
    setCopiedSettings({
      adjustments: { ...adjustments },
      hsl: cloneHsl(hsl),
      colorGrading: cloneColorGrading(colorGrading),
      curves: cloneCurves(curves),
      calibration: { ...calibration },
      selectedLutId,
      customLutName,
      customLutText,
      lutIntensity,
    });
  }, [
    hasImage,
    adjustments,
    hsl,
    colorGrading,
    curves,
    calibration,
    selectedLutId,
    customLutName,
    customLutText,
    lutIntensity,
  ]);

  const handlePasteSettings = useCallback(() => {
    if (!hasImage || !copiedSettings) return;
    const nextCal = { ...DEFAULT_CALIBRATION, ...copiedSettings.calibration };
    setAdjustments({ ...copiedSettings.adjustments });
    setHsl(cloneHsl(copiedSettings.hsl));
    setColorGrading(cloneColorGrading(copiedSettings.colorGrading));
    setCurves(cloneCurves(copiedSettings.curves));
    setCalibration(nextCal);
    setSelectedLutId(copiedSettings.selectedLutId);
    setCustomLutName(copiedSettings.customLutName);
    setCustomLutText(copiedSettings.customLutText);
    setLutIntensity(copiedSettings.lutIntensity);
    notifyCalibrationSync();

    const cubeText =
      copiedSettings.selectedLutId === 'custom'
        ? copiedSettings.customLutText
        : BUILTIN_LUTS.find((p) => p.id === copiedSettings.selectedLutId)?.cubeText || null;

    imageWorkerRef.current?.postMessage({
      type: 'SET_LUT',
      payload: { cubeText },
    });
    commitHistory({
      ...copiedSettings,
      calibration: nextCal,
      label: 'Paste Settings',
    });
  }, [hasImage, copiedSettings, commitHistory, notifyCalibrationSync]);

  const handleStepPhoto = useCallback(
    (delta: -1 | 1) => {
      if (sessionPhotos.length <= 1) return;
      const curIdx = sessionPhotos.findIndex((p) => p.id === activePhotoId);
      if (curIdx === -1) return;
      const nextIdx = (curIdx + delta + sessionPhotos.length) % sessionPhotos.length;
      handleSelectSessionPhoto(sessionPhotos[nextIdx].id);
    },
    [sessionPhotos, activePhotoId, handleSelectSessionPhoto]
  );

  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      const pastedFiles: File[] = [];
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) pastedFiles.push(file);
        }
      }
      if (pastedFiles.length > 0) addFilesToSession(pastedFiles);
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [addFilesToSession]);

  useEffect(() => {
    if (!isPanning) return;
    const onMove = (e: PointerEvent) => {
      const start = panStartRef.current;
      if (!start) return;
      setPan({
        x: start.panX + (e.clientX - start.x),
        y: start.panY + (e.clientY - start.y),
      });
    };
    const onUp = () => {
      setIsPanning(false);
      panStartRef.current = null;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [isPanning]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const targetTag = (e.target as HTMLElement)?.tagName;
      const isTyping = targetTag === 'INPUT' || targetTag === 'SELECT' || targetTag === 'TEXTAREA';

      if (e.code === 'Space' && !isTyping && !e.repeat) {
        e.preventDefault();
        setIsSpacePressed(true);
        return;
      }

      if (e.key === 'Escape') {
        if (isExportOpen) setIsExportOpen(false);
        if (isCropMode) setIsCropMode(false);
        if (isBrushMode) setIsBrushMode(false);
        return;
      }

      if (isExportOpen) return;

      if (!isTyping && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (e.key === 'Tab') {
          e.preventDefault();
          setIsLeftDockOpen((prev) => !prev);
          return;
        }
        if (e.key === '1') {
          setIsRightDockOpen(true);
          setActiveTab('edit');
          return;
        }
        if (e.key === '2') {
          setIsRightDockOpen(true);
          setActiveTab('optics');
          return;
        }
        if (e.key === '3') {
          setIsRightDockOpen(true);
          setActiveTab('masking');
          return;
        }
        if (e.key === '4') {
          setIsRightDockOpen(true);
          setActiveTab('ai');
          return;
        }
        if (e.key === '5') {
          setIsRightDockOpen(true);
          setActiveTab('detail');
          return;
        }
        if (e.key === '0' && hasImage) {
          resetZoomPan();
          return;
        }
        if ((e.key === '=' || e.key === '+') && hasImage) {
          setZoomClamped(zoom + 0.25);
          return;
        }
        if (e.key === '-' && hasImage) {
          setZoomClamped(zoom - 0.25);
          return;
        }
        if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && sessionPhotos.length > 1) {
          const curIdx = sessionPhotos.findIndex((p) => p.id === activePhotoId);
          if (curIdx !== -1) {
            e.preventDefault();
            const delta = e.key === 'ArrowRight' ? 1 : -1;
            const nextIdx = (curIdx + delta + sessionPhotos.length) % sessionPhotos.length;
            handleSelectSessionPhoto(sessionPhotos[nextIdx].id);
            return;
          }
        }
      }

      if (!hasImage) return;

      if (e.key === '\\' && !e.repeat) {
        setIsPeekingOriginal(true);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        setIsExportOpen(true);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        handleCopySettings();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'v') {
        e.preventDefault();
        handlePasteSettings();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setIsSpacePressed(false);
        setIsPanning(false);
      }
      if (e.key === '\\') {
        setIsPeekingOriginal(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [
    hasImage,
    isExportOpen,
    isCropMode,
    isBrushMode,
    zoom,
    resetZoomPan,
    setZoomClamped,
    handleUndo,
    handleRedo,
    handleCopySettings,
    handlePasteSettings,
    sessionPhotos,
    activePhotoId,
    handleSelectSessionPhoto,
  ]);

  const updateSplitFromClientX = useCallback((clientX: number) => {
    const stage = compareStageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = ((clientX - rect.left) / rect.width) * 100;
    setSplitPercent(Math.max(0, Math.min(100, ratio)));
  }, []);

  useEffect(() => {
    if (!isSlidingSplit) return;

    const onPointerMove = (e: PointerEvent) => {
      updateSplitFromClientX(e.clientX);
    };
    const onPointerUp = () => {
      setIsSlidingSplit(false);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, [isSlidingSplit, updateSplitFromClientX]);

  const applyAspectPreset = useCallback(
    (preset: AspectPreset) => {
      setAspectPreset(preset);
      const ratio = getAspectRatioValue(preset);
      if (!ratio || imageSize.width <= 0 || imageSize.height <= 0) {
        setCropBox({ x: 0.1, y: 0.1, w: 0.8, h: 0.8 });
        return;
      }

      const imgAspect = imageSize.width / imageSize.height;
      let w = 0.8;
      let h = (w * imgAspect) / ratio;
      if (h > 0.8) {
        h = 0.8;
        w = (h * ratio) / imgAspect;
      }
      setCropBox({
        x: (1 - w) * 0.5,
        y: (1 - h) * 0.5,
        w,
        h,
      });
    },
    [imageSize]
  );

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const drag = cropDragRef.current;
      const stage = compareStageRef.current;
      if (!drag || !stage) return;

      const rect = stage.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const dx = (e.clientX - drag.startX) / rect.width;
      const dy = (e.clientY - drag.startY) / rect.height;
      const b = drag.startBox;
      const minSize = 0.08;
      const lockedRatio = getAspectRatioValue(aspectPreset);
      const imgAspect =
        imageSize.width > 0 && imageSize.height > 0 ? imageSize.width / imageSize.height : 1;

      if (drag.mode === 'move') {
        const nx = Math.max(0, Math.min(1 - b.w, b.x + dx));
        const ny = Math.max(0, Math.min(1 - b.h, b.y + dy));
        setCropBox({ ...b, x: nx, y: ny });
        return;
      }

      let x1 = b.x;
      let y1 = b.y;
      let x2 = b.x + b.w;
      let y2 = b.y + b.h;

      if (drag.mode.includes('w')) x1 = Math.max(0, Math.min(x2 - minSize, b.x + dx));
      if (drag.mode.includes('e')) x2 = Math.min(1, Math.max(x1 + minSize, b.x + b.w + dx));
      if (drag.mode.includes('n')) y1 = Math.max(0, Math.min(y2 - minSize, b.y + dy));
      if (drag.mode.includes('s')) y2 = Math.min(1, Math.max(y1 + minSize, b.y + b.h + dy));

      let nw = x2 - x1;
      let nh = y2 - y1;

      if (lockedRatio) {
        nh = (nw * imgAspect) / lockedRatio;
        if (drag.mode.includes('n')) {
          y1 = y2 - nh;
          if (y1 < 0) {
            y1 = 0;
            nh = y2;
            nw = (nh * lockedRatio) / imgAspect;
            if (drag.mode.includes('w')) x1 = x2 - nw;
            else x2 = x1 + nw;
          }
        } else {
          if (y1 + nh > 1) {
            nh = 1 - y1;
            nw = (nh * lockedRatio) / imgAspect;
            if (drag.mode.includes('w')) x1 = x2 - nw;
            else x2 = x1 + nw;
          }
        }
      }

      setCropBox({
        x: Math.max(0, x1),
        y: Math.max(0, y1),
        w: Math.max(minSize, Math.min(1 - x1, nw)),
        h: Math.max(minSize, Math.min(1 - y1, nh)),
      });
    };

    const onPointerUp = () => {
      cropDragRef.current = null;
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, [aspectPreset, imageSize]);

  const handleGeometryAction = (
    action: 'ROTATE_CW' | 'ROTATE_CCW' | 'FLIP_H' | 'FLIP_V' | 'RESET_GEOMETRY'
  ) => {
    if (!imageWorkerRef.current || !hasImage) return;
    setIsCropMode(false);
    setIsBrushMode(false);
    if (action === 'RESET_GEOMETRY') {
      setStraightenAngle(0);
    }
    imageWorkerRef.current.postMessage({
      type: 'TRANSFORM_IMAGE',
      payload: { action },
    });
  };

  const handleStraightenChange = (angle: number) => {
    setStraightenAngle(angle);
    if (!imageWorkerRef.current || !hasImage) return;
    imageWorkerRef.current.postMessage({
      type: 'TRANSFORM_IMAGE',
      payload: { action: 'STRAIGHTEN', angle },
    });
  };

  const handleApplyCrop = () => {
    if (!imageWorkerRef.current || !hasImage || imageSize.width <= 0 || imageSize.height <= 0) {
      return;
    }
    const cx = Math.round(cropBox.x * imageSize.width);
    const cy = Math.round(cropBox.y * imageSize.height);
    const cw = Math.max(16, Math.round(cropBox.w * imageSize.width));
    const ch = Math.max(16, Math.round(cropBox.h * imageSize.height));

    imageWorkerRef.current.postMessage({
      type: 'TRANSFORM_IMAGE',
      payload: {
        action: 'CROP',
        x: cx,
        y: cy,
        width: cw,
        height: ch,
      },
    });
    setIsCropMode(false);
    setStraightenAngle(0);
  };

  const handleResizeWidthChange = (val: number) => {
    const cleanW = Math.max(16, Math.min(12000, val || 16));
    setResizeW(cleanW);
    if (lockAspect && imageSize.width > 0 && imageSize.height > 0) {
      setResizeH(Math.max(16, Math.round((cleanW * imageSize.height) / imageSize.width)));
    }
  };

  const handleResizeHeightChange = (val: number) => {
    const cleanH = Math.max(16, Math.min(12000, val || 16));
    setResizeH(cleanH);
    if (lockAspect && imageSize.width > 0 && imageSize.height > 0) {
      setResizeW(Math.max(16, Math.round((cleanH * imageSize.width) / imageSize.height)));
    }
  };

  const handleApplyLanczosResize = () => {
    if (!imageWorkerRef.current || !hasImage || resizeW < 16 || resizeH < 16) return;
    imageWorkerRef.current.postMessage({
      type: 'TRANSFORM_IMAGE',
      payload: {
        action: 'RESIZE',
        width: resizeW,
        height: resizeH,
      },
    });
    setIsResizeOpen(false);
  };

  const getTargetExportDimensions = useCallback(() => {
    const srcW = imageSize.width;
    const srcH = imageSize.height;
    if (srcW <= 0 || srcH <= 0) return { width: 1, height: 1 };

    if (resizeMode === 'scale') {
      return {
        width: Math.max(1, Math.round(srcW * exportScale)),
        height: Math.max(1, Math.round(srcH * exportScale)),
      };
    }

    const maxSide = Math.max(srcW, srcH);
    const clampedLongEdge = Math.max(64, Math.min(16384, exportLongEdge || maxSide));
    if (clampedLongEdge >= maxSide) {
      return { width: srcW, height: srcH };
    }
    const ratio = clampedLongEdge / maxSide;
    return {
      width: Math.max(1, Math.round(srcW * ratio)),
      height: Math.max(1, Math.round(srcH * ratio)),
    };
  }, [imageSize, resizeMode, exportScale, exportLongEdge]);

  const buildExportBlob = useCallback(
    (
      format: ExportFormat,
      qualityPercent: number,
      matteColor: string,
      callback: (blob: Blob | null, note?: string) => void
    ) => {
      const sourceCanvas = canvasRef.current;
      if (!sourceCanvas) {
        callback(null);
        return;
      }

      const { width: targetW, height: targetH } = getTargetExportDimensions();
      const offscreen = document.createElement('canvas');
      offscreen.width = targetW;
      offscreen.height = targetH;

      const ctx = offscreen.getContext('2d');
      if (!ctx) {
        callback(null);
        return;
      }

      if (format === 'jpeg') {
        ctx.fillStyle = matteColor;
        ctx.fillRect(0, 0, targetW, targetH);
      }

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(sourceCanvas, 0, 0, targetW, targetH);
      drawWatermarkOnCanvas(ctx, targetW, targetH, watermark);

      if (format === 'tiff') {
        const imgData = ctx.getImageData(0, 0, targetW, targetH);
        const tiffBlob = encodeRgbaToTiffBlob(imgData.data, targetW, targetH);
        callback(tiffBlob, 'TIFF 8-bit RGBA · 300 DPI');
        return;
      }

      const mimeType = `image/${format}`;
      const qualityArg = format === 'png' ? undefined : qualityPercent / 100;
      offscreen.toBlob(
        (blob) => {
          if (!blob) {
            callback(null);
            return;
          }
          if (format === 'avif' && blob.type !== 'image/avif') {
            callback(blob, 'PNG fallback');
          } else {
            callback(blob, '');
          }
        },
        mimeType,
        qualityArg
      );
    },
    [getTargetExportDimensions, watermark]
  );

  useEffect(() => {
    if (!isExportOpen || !hasImage) return;
    setEstimatedSize(t.calculating);
    const timer = window.setTimeout(() => {
      buildExportBlob(exportFormat, exportQuality, exportMatteColor, (blob, note) => {
        if (blob) {
          setEstimatedSize(formatFileSize(blob.size));
          setActualExportNote(note || '');
        } else {
          setEstimatedSize('--');
          setActualExportNote('');
        }
      });
    }, 100);

    return () => window.clearTimeout(timer);
  }, [
    isExportOpen,
    hasImage,
    exportFormat,
    exportQuality,
    exportMatteColor,
    resizeMode,
    exportScale,
    exportLongEdge,
    watermark,
    buildExportBlob,
    t.calculating,
  ]);

  const handleConfirmExport = () => {
    buildExportBlob(exportFormat, exportQuality, exportMatteColor, (blob) => {
      if (!blob) return;
      const cleanName = exportFileName.trim() || `pro-darkroom-${Date.now()}`;
      const extMap: Record<ExportFormat, string> = {
        png: 'png',
        jpeg: 'jpg',
        webp: 'webp',
        tiff: 'tif',
        avif: 'avif',
      };
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.download = `${cleanName}.${extMap[exportFormat]}`;
      link.href = url;
      link.click();
      URL.revokeObjectURL(url);
      setIsExportOpen(false);
    });
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      addFilesToSession(e.target.files);
      e.target.value = '';
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      addFilesToSession(e.dataTransfer.files);
    }
  };

  const handleLutChange = (lutId: string) => {
    setSelectedLutId(lutId);
    setCustomLutName('');
    setCustomLutText(null);
    const preset = BUILTIN_LUTS.find((p) => p.id === lutId);
    imageWorkerRef.current?.postMessage({
      type: 'SET_LUT',
      payload: { cubeText: preset?.cubeText || null },
    });
    commitHistory({
      label: lutId === 'none' ? 'Reset 3D LUT' : `Preset: ${preset?.name || lutId}`,
      selectedLutId: lutId,
      customLutName: '',
      customLutText: null,
    });
    requestRender(
      adjustments,
      hsl,
      colorGrading,
      curves,
      calibration,
      lutIntensity,
      maskOptions,
      brushOptions
    );
  };

  const handleCustomCubeUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const cubeText = ev.target?.result as string;
      setSelectedLutId('custom');
      setCustomLutName(file.name);
      setCustomLutText(cubeText);
      imageWorkerRef.current?.postMessage({
        type: 'SET_LUT',
        payload: { cubeText },
      });
      commitHistory({
        label: `Custom LUT: ${file.name}`,
        selectedLutId: 'custom',
        customLutName: file.name,
        customLutText: cubeText,
      });
      requestRender(
        adjustments,
        hsl,
        colorGrading,
        curves,
        calibration,
        lutIntensity,
        maskOptions,
        brushOptions
      );
    };
    reader.readAsText(file);
  };

  const handleRemoveBackground = () => {
    if (!originalImageDataRef.current || !aiWorkerRef.current) return;
    const { data, width, height } = originalImageDataRef.current;
    const copyBuffer = new Uint8ClampedArray(data).buffer;

    aiWorkerRef.current.postMessage(
      {
        type: 'REMOVE_BG',
        payload: { pixels: copyBuffer, width, height },
      },
      [copyBuffer]
    );
  };

  const handleClearMask = () => {
    setHasMask(false);
    setAiInferenceTime(null);
    imageWorkerRef.current?.postMessage({
      type: 'SET_MASK',
      payload: { mask: null },
    });
  };

  const updateAdjustment = (key: keyof Adjustments, value: number) => {
    setAdjustments((prev) => ({ ...prev, [key]: value }));
  };

  const resetGroupAdjustments = (keys: (keyof Adjustments)[], groupName: string) => {
    const nextAdj = { ...adjustments };
    for (const k of keys) {
      nextAdj[k] = 0;
    }
    setAdjustments(nextAdj);
    commitHistory({ label: `Reset ${groupName}`, adjustments: nextAdj });
  };

  const resetAllAdjustments = () => {
    const defaultHsl = createDefaultHsl();
    const defaultCg = createDefaultColorGrading();
    const defaultCal = { ...DEFAULT_CALIBRATION };
    setAdjustments(DEFAULT_ADJUSTMENTS);
    setHsl(defaultHsl);
    setColorGrading(defaultCg);
    setCurves(DEFAULT_CURVES);
    setCalibration(defaultCal);
    notifyCalibrationSync();
    commitHistory({
      label: 'Reset All Adjustments',
      adjustments: DEFAULT_ADJUSTMENTS,
      hsl: defaultHsl,
      colorGrading: defaultCg,
      curves: DEFAULT_CURVES,
      calibration: defaultCal,
    });
  };

  const handleAutoTone = () => {
    const src = originalImageDataRef.current;
    if (!src) return;
    const auto = computeAutoTone(src.data, src.width, src.height);
    const nextAdj: Adjustments = {
      ...adjustments,
      ...auto,
    };
    setAdjustments(nextAdj);
    commitHistory({ label: 'Auto Tone & WB', adjustments: nextAdj });
  };

  const toggleGroup = (title: string) => {
    setOpenGroups((prev) => ({ ...prev, [title]: !prev[title] }));
  };

  const handleViewportWheel = (e: React.WheelEvent<HTMLElement>) => {
    if (!hasImage) return;
    if (e.ctrlKey || e.metaKey || Math.abs(e.deltaY) > 0) {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.15 : -0.15;
      setZoomClamped(zoom + delta);
    }
  };

  const handleViewportPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (!hasImage) return;
    if (isSpacePressed || e.button === 1) {
      e.preventDefault();
      setIsPanning(true);
      panStartRef.current = {
        x: e.clientX,
        y: e.clientY,
        panX: pan.x,
        panY: pan.y,
      };
    }
  };

  const SLIDER_GROUPS: {
    id: string;
    title: string;
    items: { key: keyof Adjustments; label: string; min?: number; max?: number }[];
  }[] = [
    {
      id: 'White Balance',
      title: t.wbGroup,
      items: [
        { key: 'temperature', label: 'Temperature' },
        { key: 'tint', label: 'Tint' },
      ],
    },
    {
      id: 'Light & Tone',
      title: t.lightGroup,
      items: [
        { key: 'exposure', label: 'Exposure' },
        { key: 'contrast', label: 'Contrast' },
        { key: 'highlights', label: 'Highlights' },
        { key: 'shadows', label: 'Shadows' },
        { key: 'whites', label: 'Whites' },
        { key: 'blacks', label: 'Blacks' },
      ],
    },
    {
      id: 'Presence',
      title: t.presenceGroup,
      items: [
        { key: 'vibrance', label: 'Vibrance' },
        { key: 'saturation', label: 'Saturation' },
        { key: 'clarity', label: 'Clarity' },
        { key: 'dehaze', label: 'Dehaze' },
      ],
    },
    {
      id: 'Detail & Effects',
      title: t.detailGroup,
      items: [
        { key: 'sharpen', label: 'Sharpen', min: 0, max: 100 },
        { key: 'vignette', label: 'Vignette', min: -100, max: 100 },
        { key: 'fade', label: 'Fade (Film Matte)', min: 0, max: 100 },
        { key: 'grain', label: 'Film Grain', min: 0, max: 100 },
      ],
    },
  ];

  const RIGHT_TABS: { id: StudioRightTab; icon: string; label: string }[] = [
    { id: 'edit', icon: '🎚️', label: 'Edit' },
    { id: 'optics', icon: '📐', label: 'Optics' },
    { id: 'masking', icon: '🎭', label: 'Mask' },
    { id: 'ai', icon: '✨', label: 'AI' },
    { id: 'detail', icon: '📦', label: 'Batch' },
  ];

  const isAiBusy = aiStatus.status === 'loading' || aiStatus.status === 'processing';
  const showOriginalLayer = hasImage && !isCropMode && (isCompareMode || isPeekingOriginal);
  const effectiveClipRight = isPeekingOriginal ? 0 : 100 - splitPercent;
  const canUndo = hasImage && historyIndex > 0;
  const canRedo = hasImage && historyIndex < history.length - 1;
  const targetDimensions = getTargetExportDimensions();
  const supportsLossyQuality =
    exportFormat === 'jpeg' || exportFormat === 'webp' || exportFormat === 'avif';

  const cropPixelW = Math.round(cropBox.w * imageSize.width);
  const cropPixelH = Math.round(cropBox.h * imageSize.height);

  return (
    <div className="studio-container">
      {/* TOP HEADER BAR */}
      <header className="studio-header">
        <div className="brand">
          <button
            type="button"
            className={`btn-icon ${isLeftDockOpen ? 'is-active' : ''}`}
            onClick={() => setIsLeftDockOpen((prev) => !prev)}
            title="Toggle Left Panel (Tab)"
          >
            ◫
          </button>
          <div className="brand-logo">⚡</div>
          <h1>Pro Darkroom</h1>
          <span className="badge">Studio v3.0</span>
          {hasImage && activeFileName && (
            <span className="header-file-meta" title={activeFileName}>
              {activeFileName} • {imageSize.width}×{imageSize.height}
            </span>
          )}
        </div>

        {/* CENTER VIEWPORT CONTROLS */}
        <div className="header-center-controls">
          <button
            type="button"
            className={`btn btn-secondary btn-compact ${isPeekingOriginal ? 'btn-active' : ''}`}
            disabled={!hasImage}
            onPointerDown={() => setIsPeekingOriginal(true)}
            onPointerUp={() => setIsPeekingOriginal(false)}
            onPointerLeave={() => setIsPeekingOriginal(false)}
            title="Hold to view original (\)"
          >
            👁 Original
          </button>

          <button
            type="button"
            className={`btn btn-secondary btn-compact ${isCompareMode ? 'btn-active' : ''}`}
            onClick={() => {
              setIsCropMode(false);
              setIsBrushMode(false);
              setIsCompareMode((prev) => !prev);
            }}
            disabled={!hasImage}
            title="Split Before / After View"
          >
            ⇄ Split
          </button>

          <span className="header-divider" />

          <div className="zoom-pill-group">
            <button
              type="button"
              className="zoom-step-btn"
              disabled={!hasImage}
              onClick={() => setZoomClamped(zoom - 0.25)}
              title="Zoom Out (-)"
            >
              −
            </button>
            <button
              type="button"
              className="zoom-readout-btn"
              disabled={!hasImage}
              onClick={resetZoomPan}
              title="Reset to Fit (0)"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              className="zoom-step-btn"
              disabled={!hasImage}
              onClick={() => setZoomClamped(zoom + 0.25)}
              title="Zoom In (+)"
            >
              +
            </button>
          </div>
        </div>

        {/* RIGHT PRIMARY ACTIONS */}
        <div className="header-actions">
          <button
            type="button"
            className="btn-icon"
            onClick={handleUndo}
            disabled={!canUndo}
            title="Undo (Ctrl + Z)"
          >
            ↶
          </button>

          <button
            type="button"
            className="btn-icon"
            onClick={handleRedo}
            disabled={!canRedo}
            title="Redo (Ctrl + Shift + Z)"
          >
            ↷
          </button>

          <label className="btn btn-secondary">
            {t.openImage}
            <input type="file" accept="image/*" multiple onChange={handleImageUpload} hidden />
          </label>

          <button
            className="btn btn-primary"
            onClick={() => setIsExportOpen(true)}
            disabled={!hasImage}
            title="Export Photo (Ctrl + E)"
          >
            {t.exportImage}
          </button>

          <span className="header-divider" />

          <select
            className="header-select"
            value={themeMode}
            onChange={(e) => setThemeMode(e.target.value as ThemeMode)}
            aria-label="Theme"
          >
            <option value="dark">🌙 Dark</option>
            <option value="light">☀️ Light</option>
            <option value="system">🖥️ Auto</option>
          </select>

          <button
            type="button"
            className={`btn-icon ${isRightDockOpen ? 'is-active' : ''}`}
            onClick={() => setIsRightDockOpen((prev) => !prev)}
            title="Toggle Inspector"
          >
            ◨
          </button>
        </div>
      </header>

      {/* 3-COLUMN STUDIO WORKSPACE */}
      <main className="studio-workspace">
        {/* LEFT DOCK: HISTOGRAM + PRESETS + HISTORY */}
        {isLeftDockOpen && (
          <aside className="left-dock">
            <div className="panel-section left-histogram-box">
              <div className="panel-header">
                <h3>{t.histogram}</h3>
                <span className="panel-tag">RGB + Luma</span>
              </div>
              <Histogram data={histogram} />
            </div>

            <div className="left-dock-tabs">
              <button
                type="button"
                className={`left-tab-btn ${leftTab === 'presets' ? 'active' : ''}`}
                onClick={() => setLeftTab('presets')}
              >
                🎨 Presets
              </button>
              <button
                type="button"
                className={`left-tab-btn ${leftTab === 'history' ? 'active' : ''}`}
                onClick={() => setLeftTab('history')}
              >
                🕒 History ({history.length})
              </button>
              <button
                type="button"
                className={`left-tab-btn ${leftTab === 'info' ? 'active' : ''}`}
                onClick={() => setLeftTab('info')}
              >
                ⌨️ Keys
              </button>
            </div>

            <div className="left-dock-scroll">
              {leftTab === 'presets' && (
                <div className="panel-section">
                  <div className="panel-header">
                    <h3>3D LUT Profiles</h3>
                    <label className="btn-link">
                      + .cube
                      <input type="file" accept=".cube" onChange={handleCustomCubeUpload} hidden />
                    </label>
                  </div>

                  <div className="preset-list">
                    {BUILTIN_LUTS.map((preset) => {
                      const isSelected = selectedLutId === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          disabled={!hasImage}
                          className={`preset-card ${isSelected ? 'active' : ''}`}
                          onClick={() => handleLutChange(preset.id)}
                        >
                          <span className="preset-swatch" />
                          <span className="preset-name">
                            {preset.id === 'none' ? 'None (Original)' : preset.name}
                          </span>
                          {isSelected && <span className="preset-check">✓</span>}
                        </button>
                      );
                    })}
                    {selectedLutId === 'custom' && (
                      <button type="button" className="preset-card active">
                        <span className="preset-swatch custom" />
                        <span className="preset-name">{customLutName}</span>
                        <span className="preset-check">✓</span>
                      </button>
                    )}
                  </div>

                  {selectedLutId !== 'none' && (
                    <div className="slider-row" style={{ marginTop: 14 }}>
                      <div className="slider-label">
                        <span>LUT Intensity</span>
                        <EditableValueBadge
                          value={lutIntensity}
                          min={0}
                          max={100}
                          defaultValue={100}
                          suffix="%"
                          showPlusSign={false}
                          onChange={(v) => {
                            setLutIntensity(v);
                            commitHistory({ lutIntensity: v });
                          }}
                        />
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={lutIntensity}
                        onPointerUp={() => commitHistory()}
                        onChange={(e) => setLutIntensity(Number(e.target.value))}
                      />
                    </div>
                  )}
                </div>
              )}

              {leftTab === 'history' && (
                <div className="panel-section">
                  <div className="panel-header">
                    <h3>Edit History</h3>
                    {hasImage && history.length > 1 && (
                      <button
                        type="button"
                        className="btn-link"
                        onClick={() => handleJumpHistory(0)}
                      >
                        Reset Base
                      </button>
                    )}
                  </div>

                  {!hasImage ? (
                    <p className="muted-empty-note">Open an image to track edit history.</p>
                  ) : (
                    <div className="history-list">
                      {history.map((item, idx) => {
                        const isCurrent = idx === historyIndex;
                        const isFuture = idx > historyIndex;
                        return (
                          <button
                            key={idx}
                            type="button"
                            className={`history-row ${isCurrent ? 'current' : ''} ${
                              isFuture ? 'future' : ''
                            }`}
                            onClick={() => handleJumpHistory(idx)}
                          >
                            <span className="history-step-num">{idx}</span>
                            <span className="history-step-label">
                              {item.label || (idx === 0 ? 'Original Import' : `Step ${idx}`)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {leftTab === 'info' && (
                <div className="panel-section">
                  <div className="panel-header">
                    <h3>Studio Shortcuts</h3>
                  </div>
                  <div className="shortcut-list">
                    <div className="shortcut-row">
                      <span>Zoom In / Out</span>
                      <kbd>Wheel / + −</kbd>
                    </div>
                    <div className="shortcut-row">
                      <span>Pan Canvas</span>
                      <kbd>Space + Drag</kbd>
                    </div>
                    <div className="shortcut-row">
                      <span>Reset Zoom</span>
                      <kbd>0</kbd>
                    </div>
                    <div className="shortcut-row">
                      <span>Peek Original</span>
                      <kbd>\ (Hold)</kbd>
                    </div>
                    <div className="shortcut-row">
                      <span>Reset Slider</span>
                      <kbd>Double Click</kbd>
                    </div>
                    <div className="shortcut-row">
                      <span>Undo / Redo</span>
                      <kbd>Ctrl+Z / Y</kbd>
                    </div>
                    <div className="shortcut-row">
                      <span>Copy / Paste Edit</span>
                      <kbd>Ctrl+Shift+C/V</kbd>
                    </div>
                    <div className="shortcut-row">
                      <span>Toggle Left Dock</span>
                      <kbd>Tab</kbd>
                    </div>
                    <div className="shortcut-row">
                      <span>Export Photo</span>
                      <kbd>Ctrl + E</kbd>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </aside>
        )}

        {/* CENTER CANVAS VIEWPORT + BOTTOM FILMSTRIP */}
        <div className="canvas-column">
          <section
            ref={viewportRef}
            className={`canvas-viewport ${isDragging ? 'dragging' : ''} ${
              isSpacePressed ? 'can-pan' : ''
            } ${isPanning ? 'is-panning' : ''}`}
            onWheel={handleViewportWheel}
            onPointerDown={handleViewportPointerDown}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
          >
            {!hasImage && (
              <label className="empty-dropzone">
                <div className="dropzone-icon">🖼️</div>
                <h3>{t.dropTitle}</h3>
                <p>{t.dropSubtitle}</p>
                <span className="dropzone-hint">Supports RAW-ready PNG, JPG, WebP • Paste with Ctrl+V</span>
                <input type="file" accept="image/*" multiple onChange={handleImageUpload} hidden />
              </label>
            )}

            <div
              ref={compareStageRef}
              className={`canvas-stage ${hasImage ? 'visible' : 'hidden'}`}
              style={{
                transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                transformOrigin: 'center center',
              }}
            >
              <canvas ref={canvasRef} className="main-canvas visible" />
              <canvas ref={brushMaskCanvasRef} style={{ display: 'none' }} />

              <canvas
                ref={originalCanvasRef}
                className={`original-canvas ${showOriginalLayer ? 'visible' : 'hidden'}`}
                style={{
                  clipPath: `inset(0 ${effectiveClipRight}% 0 0)`,
                }}
              />

              {hasImage && !isCropMode && !isSpacePressed && (
                <LocalBrushOverlay
                  active={isBrushMode}
                  imageWidth={imageSize.width}
                  imageHeight={imageSize.height}
                  brushSize={brushSize}
                  brushFeather={brushFeather}
                  brushOpacity={brushOpacity}
                  isEraser={isBrushEraser}
                  showMaskOverlay={isBrushMode && showBrushOverlay}
                  maskCanvasRef={brushMaskCanvasRef}
                  onStrokeCommit={syncBrushMaskToWorker}
                />
              )}

              {isCropMode && hasImage && (
                <div className="crop-overlay-layer">
                  <div
                    className="crop-selection-box"
                    style={{
                      left: `${cropBox.x * 100}%`,
                      top: `${cropBox.y * 100}%`,
                      width: `${cropBox.w * 100}%`,
                      height: `${cropBox.h * 100}%`,
                    }}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      cropDragRef.current = {
                        mode: 'move',
                        startX: e.clientX,
                        startY: e.clientY,
                        startBox: { ...cropBox },
                      };
                    }}
                  >
                    <div className="crop-grid-line h1" />
                    <div className="crop-grid-line h2" />
                    <div className="crop-grid-line v1" />
                    <div className="crop-grid-line v2" />
                    <span className="crop-size-badge">
                      {cropPixelW} × {cropPixelH}
                    </span>

                    {(['nw', 'ne', 'sw', 'se'] as const).map((corner) => (
                      <div
                        key={corner}
                        className={`crop-handle ${corner}`}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          cropDragRef.current = {
                            mode: corner,
                            startX: e.clientX,
                            startY: e.clientY,
                            startBox: { ...cropBox },
                          };
                        }}
                      />
                    ))}
                  </div>
                </div>
              )}

              {isCompareMode && !isCropMode && !isPeekingOriginal && hasImage && (
                <>
                  <div
                    className="split-divider"
                    style={{ left: `${splitPercent}%` }}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setIsSlidingSplit(true);
                      updateSplitFromClientX(e.clientX);
                    }}
                  >
                    <div className="split-handle">↔</div>
                  </div>
                  <span className="compare-tag before">{t.beforeTag}</span>
                  <span className="compare-tag after">{t.afterTag}</span>
                </>
              )}

              {isPeekingOriginal && hasImage && (
                <span className="compare-tag before">{t.peekingOriginal}</span>
              )}
            </div>

            {hasImage && (
              <div className="status-bar">
                <span className="status-pill">
                  <i className="dot green" /> {imageSize.width} × {imageSize.height}px
                </span>
                <span className="status-divider" />
                <span className="status-pill">
                  Zoom: <strong>{Math.round(zoom * 100)}%</strong>
                </span>
                <span className="status-divider" />
                <span className="status-pill">
                  Wasm: <strong>{renderTime.toFixed(1)} ms</strong>
                </span>
                {aiInferenceTime !== null && (
                  <>
                    <span className="status-divider" />
                    <span className="status-pill ai-stat">
                      AI Mask: <strong>{aiInferenceTime} ms</strong>
                    </span>
                  </>
                )}
                <McpBridge />
              </div>
            )}
          </section>

          <Filmstrip
            items={sessionPhotos}
            activeId={activePhotoId}
            hasCopiedSettings={copiedSettings !== null}
            onSelect={handleSelectSessionPhoto}
            onStep={handleStepPhoto}
            onCopySettings={handleCopySettings}
            onPasteSettings={handlePasteSettings}
            onAddFiles={addFilesToSession}
            onRemove={handleRemoveSessionPhoto}
          />
        </div>

        {/* RIGHT INSPECTOR + TOOL RAIL */}
        {isRightDockOpen && (
          <aside className="controls-sidebar inspector-shell">
            <div className="inspector-panel-scroll">
              {activeTab === 'edit' && (
                <>
                  <div className="panel-section">
                    <div className="panel-header">
                      <h3>{t.adjustmentsTitle}</h3>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        <button
                          type="button"
                          className="btn-link"
                          disabled={!hasImage}
                          onClick={handleAutoTone}
                          title="Auto White Balance & Tone"
                        >
                          ✨ Auto
                        </button>
                        <button className="btn-link" onClick={resetAllAdjustments}>
                          {t.resetAll}
                        </button>
                      </div>
                    </div>

                    {SLIDER_GROUPS.filter((g) => g.id !== 'Detail & Effects').map((group) => {
                      const isOpen = openGroups[group.id];
                      const groupKeys = group.items.map((i) => i.key);
                      const isGroupModified = groupKeys.some((k) => adjustments[k] !== 0);
                      return (
                        <div key={group.id} className="slider-group">
                          <div className="group-header-row">
                            <button
                              type="button"
                              className="group-toggle"
                              onClick={() => toggleGroup(group.id)}
                            >
                              <span>{group.title}</span>
                              <span className={`chevron ${isOpen ? 'open' : ''}`}>▾</span>
                            </button>
                            {isGroupModified && (
                              <button
                                type="button"
                                className="group-reset-btn"
                                onClick={() => resetGroupAdjustments(groupKeys, group.title)}
                                title={`Reset ${group.title}`}
                              >
                                ↺
                              </button>
                            )}
                          </div>

                          {isOpen && (
                            <div className="group-body">
                              {group.items.map(({ key, label, min = -100, max = 100 }) => (
                                <div key={key} className="slider-row">
                                  <div className="slider-label">
                                    <span
                                      className="slider-label-text"
                                      title="Double-click to reset"
                                      onDoubleClick={() => {
                                        const nextAdj = { ...adjustments, [key]: 0 };
                                        setAdjustments(nextAdj);
                                        commitHistory({ adjustments: nextAdj });
                                      }}
                                    >
                                      {label}
                                    </span>
                                    <EditableValueBadge
                                      value={adjustments[key] ?? 0}
                                      min={min}
                                      max={max}
                                      defaultValue={0}
                                      onChange={(v) => {
                                        const nextAdj = { ...adjustments, [key]: v };
                                        setAdjustments(nextAdj);
                                        commitHistory({ adjustments: nextAdj });
                                      }}
                                    />
                                  </div>
                                  <input
                                    type="range"
                                    className={`range-${key}`}
                                    min={min}
                                    max={max}
                                    value={adjustments[key] ?? 0}
                                    onDoubleClick={() => {
                                      const nextAdj = { ...adjustments, [key]: 0 };
                                      setAdjustments(nextAdj);
                                      commitHistory({ adjustments: nextAdj });
                                    }}
                                    onPointerUp={() => commitHistory()}
                                    onChange={(e) =>
                                      updateAdjustment(key, Number(e.target.value))
                                    }
                                  />
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <div className="panel-section" onPointerUp={() => commitHistory()}>
                    <div className="panel-header">
                      <h3>{t.toneCurve}</h3>
                      <button
                        className="btn-link"
                        onClick={() => {
                          setCurves(DEFAULT_CURVES);
                          commitHistory({ label: 'Reset Tone Curve', curves: DEFAULT_CURVES });
                        }}
                      >
                        {t.resetCurve}
                      </button>
                    </div>
                    <ToneCurve
                      curves={curves}
                      onChange={setCurves}
                      resetChannelLabel={t.resetChannel}
                    />
                  </div>

                  <div className="panel-section">
                    <div className="panel-header">
                      <h3>HSL Color Mixer</h3>
                      <button
                        type="button"
                        className="btn-link"
                        onClick={() => {
                          const defaultHsl = createDefaultHsl();
                          setHsl(defaultHsl);
                          commitHistory({ label: 'Reset HSL', hsl: defaultHsl });
                        }}
                      >
                        Reset HSL
                      </button>
                    </div>
                    <HslMixer
                      hsl={hsl}
                      onChange={setHsl}
                      onCommit={() => commitHistory()}
                      resetBandLabel={t.resetChannel}
                    />
                  </div>

                  <div className="panel-section">
                    <div className="panel-header">
                      <h3>Color Grading</h3>
                      <button
                        type="button"
                        className="btn-link"
                        onClick={() => {
                          const defaultCg = createDefaultColorGrading();
                          setColorGrading(defaultCg);
                          commitHistory({
                            label: 'Reset Color Grading',
                            colorGrading: defaultCg,
                          });
                        }}
                      >
                        Reset Grading
                      </button>
                    </div>
                    <ColorGradingWheels
                      value={colorGrading}
                      onChange={setColorGrading}
                      onCommit={() => commitHistory()}
                    />
                  </div>

                  <CalibrationAndCaPanel onCommit={() => commitHistory()} />
                </>
              )}

              {activeTab === 'optics' && (
                <>
                  <div className="panel-section">
                    <div className="panel-header">
                      <h3>{t.cropTransform}</h3>
                      <button
                        type="button"
                        className="btn-link"
                        disabled={!hasImage}
                        onClick={() => handleGeometryAction('RESET_GEOMETRY')}
                      >
                        {t.resetOriginal}
                      </button>
                    </div>

                    <div className="transform-grid-4">
                      <button
                        type="button"
                        className="btn-tool"
                        disabled={!hasImage}
                        onClick={() => handleGeometryAction('ROTATE_CCW')}
                      >
                        {t.rotateLeft}
                      </button>
                      <button
                        type="button"
                        className="btn-tool"
                        disabled={!hasImage}
                        onClick={() => handleGeometryAction('ROTATE_CW')}
                      >
                        {t.rotateRight}
                      </button>
                      <button
                        type="button"
                        className="btn-tool"
                        disabled={!hasImage}
                        onClick={() => handleGeometryAction('FLIP_H')}
                      >
                        {t.flipH}
                      </button>
                      <button
                        type="button"
                        className="btn-tool"
                        disabled={!hasImage}
                        onClick={() => handleGeometryAction('FLIP_V')}
                      >
                        {t.flipV}
                      </button>
                    </div>

                    <div className="slider-row" style={{ marginTop: 10 }}>
                      <div className="slider-label">
                        <span>{t.straighten}</span>
                        <EditableValueBadge
                          value={straightenAngle}
                          min={-45}
                          max={45}
                          step={0.5}
                          defaultValue={0}
                          suffix="°"
                          disabled={!hasImage}
                          onChange={(v) => handleStraightenChange(v)}
                        />
                      </div>
                      <input
                        type="range"
                        min={-45}
                        max={45}
                        step={0.5}
                        value={straightenAngle}
                        disabled={!hasImage}
                        onDoubleClick={() => handleStraightenChange(0)}
                        onChange={(e) => handleStraightenChange(Number(e.target.value))}
                      />
                    </div>

                    <div className="crop-toolbar" style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className={`btn-tool full ${isCropMode ? 'active' : ''}`}
                        disabled={!hasImage}
                        onClick={() => {
                          setIsCompareMode(false);
                          setIsResizeOpen(false);
                          setIsBrushMode(false);
                          setIsCropMode((prev) => !prev);
                        }}
                      >
                        {isCropMode ? t.closeCrop : t.openCrop}
                      </button>

                      <button
                        type="button"
                        className={`btn-tool full ${isResizeOpen ? 'active' : ''}`}
                        disabled={!hasImage}
                        onClick={() => {
                          setIsCropMode(false);
                          setIsResizeOpen((prev) => !prev);
                        }}
                      >
                        ⤢ Resize (Lanczos)
                      </button>
                    </div>

                    {isCropMode && (
                      <div className="crop-controls-box">
                        <div className="aspect-chips">
                          {(['free', '1:1', '4:3', '16:9', '9:16'] as AspectPreset[]).map((p) => (
                            <button
                              key={p}
                              type="button"
                              className={`btn-chip ${aspectPreset === p ? 'active' : ''}`}
                              onClick={() => applyAspectPreset(p)}
                            >
                              {p === 'free' ? t.freeRatio : p}
                            </button>
                          ))}
                        </div>
                        <button
                          type="button"
                          className="btn btn-primary"
                          style={{ width: '100%', marginTop: 8 }}
                          onClick={handleApplyCrop}
                        >
                          {t.applyCrop} ({cropPixelW} × {cropPixelH})
                        </button>
                      </div>
                    )}

                    {isResizeOpen && (
                      <div className="crop-controls-box">
                        <div className="resize-panel-row">
                          <input
                            type="number"
                            className="resize-dim-input"
                            value={resizeW}
                            min={16}
                            max={12000}
                            onChange={(e) => handleResizeWidthChange(Number(e.target.value))}
                          />
                          <button
                            type="button"
                            className={`btn-tool ${lockAspect ? 'active' : ''}`}
                            onClick={() => setLockAspect((prev) => !prev)}
                            title="Lock Aspect Ratio"
                          >
                            {lockAspect ? '🔗' : '⛓️‍💥'}
                          </button>
                          <input
                            type="number"
                            className="resize-dim-input"
                            value={resizeH}
                            min={16}
                            max={12000}
                            onChange={(e) => handleResizeHeightChange(Number(e.target.value))}
                          />
                        </div>
                        <button
                          type="button"
                          className="btn btn-primary"
                          style={{ width: '100%', marginTop: 8 }}
                          onClick={handleApplyLanczosResize}
                        >
                          ✓ Apply Lanczos-3 ({resizeW} × {resizeH})
                        </button>
                      </div>
                    )}
                  </div>

                  <PerspectivePanel
                    hasImage={hasImage}
                    onApplyPerspective={(params) => {
                      imageWorkerRef.current?.postMessage({
                        type: 'TRANSFORM_IMAGE',
                        payload: {
                          action: 'PERSPECTIVE',
                          ...params,
                        },
                      });
                    }}
                  />
                  {SLIDER_GROUPS.filter((g) => g.id === 'Detail & Effects').map((group) => {
                    const groupKeys = group.items.map((i) => i.key);
                    return (
                      <div key={group.id} className="panel-section">
                        <div className="panel-header">
                          <h3>{group.title}</h3>
                          <button
                            type="button"
                            className="btn-link"
                            onClick={() => resetGroupAdjustments(groupKeys, group.title)}
                          >
                            Reset
                          </button>
                        </div>
                        <div className="group-body">
                          {group.items.map(({ key, label, min = -100, max = 100 }) => (
                            <div key={key} className="slider-row">
                              <div className="slider-label">
                                <span
                                  className="slider-label-text"
                                  onDoubleClick={() => {
                                    const nextAdj = { ...adjustments, [key]: 0 };
                                    setAdjustments(nextAdj);
                                    commitHistory({ adjustments: nextAdj });
                                  }}
                                >
                                  {label}
                                </span>
                                <EditableValueBadge
                                  value={adjustments[key] ?? 0}
                                  min={min}
                                  max={max}
                                  defaultValue={0}
                                  onChange={(v) => {
                                    const nextAdj = { ...adjustments, [key]: v };
                                    setAdjustments(nextAdj);
                                    commitHistory({ adjustments: nextAdj });
                                  }}
                                />
                              </div>
                              <input
                                type="range"
                                className={`range-${key}`}
                                min={min}
                                max={max}
                                value={adjustments[key] ?? 0}
                                onDoubleClick={() => {
                                  const nextAdj = { ...adjustments, [key]: 0 };
                                  setAdjustments(nextAdj);
                                  commitHistory({ adjustments: nextAdj });
                                }}
                                onPointerUp={() => commitHistory()}
                                onChange={(e) => updateAdjustment(key, Number(e.target.value))}
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </>
              )}

              {activeTab === 'masking' && (
                <>
                  <div className="panel-section ai-panel">
                    <div className="panel-header">
                      <h3>{t.aiBgRemoval}</h3>
                      {hasMask && (
                        <button className="btn-link" onClick={handleClearMask}>
                          {t.clearMask}
                        </button>
                      )}
                    </div>

                    <button
                      className="btn btn-ai"
                      onClick={handleRemoveBackground}
                      disabled={!hasImage || isAiBusy}
                    >
                      {isAiBusy
                        ? aiStatus.message
                        : hasMask
                        ? t.runAiAgain
                        : t.autoRemoveBg}
                    </button>

                    {aiStatus.status === 'loading' && (
                      <div className="ai-progress-wrap">
                        <div
                          className="ai-progress-bar"
                          style={{ width: `${aiStatus.progress}%` }}
                        />
                      </div>
                    )}

                    {aiStatus.status === 'error' && (
                      <p className="ai-error-text">{aiStatus.message}</p>
                    )}

                    {hasMask && (
                      <div className="mask-controls">
                        <label className="checkbox-row">
                          <input
                            type="checkbox"
                            checked={maskOptions.enabled}
                            onChange={(e) => {
                              const next = { ...maskOptions, enabled: e.target.checked };
                              setMaskOptions(next);
                              commitHistory({ maskOptions: next });
                            }}
                          />
                          <span>{t.applyMask}</span>
                        </label>

                        <div className="bg-mode-row">
                          <span>{t.bgMode}</span>
                          <div className="bg-mode-buttons">
                            <button
                              className={`btn-chip ${maskOptions.bgMode === 0 ? 'active' : ''}`}
                              disabled={!maskOptions.enabled}
                              onClick={() => {
                                const next = { ...maskOptions, bgMode: 0 };
                                setMaskOptions(next);
                                commitHistory({ maskOptions: next });
                              }}
                            >
                              {t.transparent}
                            </button>
                            <button
                              className={`btn-chip ${maskOptions.bgMode === 1 ? 'active' : ''}`}
                              disabled={!maskOptions.enabled}
                              onClick={() => {
                                const next = { ...maskOptions, bgMode: 1 };
                                setMaskOptions(next);
                                commitHistory({ maskOptions: next });
                              }}
                            >
                              {t.solidColor}
                            </button>
                            <button
                              className={`btn-chip ${maskOptions.bgMode === 2 ? 'active' : ''}`}
                              disabled={!maskOptions.enabled}
                              onClick={() => {
                                const next = { ...maskOptions, bgMode: 2 };
                                setMaskOptions(next);
                                commitHistory({ maskOptions: next });
                              }}
                            >
                              Bokeh
                            </button>
                          </div>
                        </div>

                        {maskOptions.bgMode !== 2 && (
                          <div className="slider-row">
                            <div className="slider-label">
                              <span>{t.feather}</span>
                              <EditableValueBadge
                                value={maskOptions.feather}
                                min={-50}
                                max={50}
                                defaultValue={DEFAULT_MASK_OPTIONS.feather}
                                disabled={!maskOptions.enabled}
                                onChange={(v) => {
                                  const next = { ...maskOptions, feather: v };
                                  setMaskOptions(next);
                                  commitHistory({ maskOptions: next });
                                }}
                              />
                            </div>
                            <input
                              type="range"
                              min={-50}
                              max={50}
                              value={maskOptions.feather}
                              disabled={!maskOptions.enabled}
                              onPointerUp={() => commitHistory()}
                              onChange={(e) =>
                                setMaskOptions((prev) => ({
                                  ...prev,
                                  feather: Number(e.target.value),
                                }))
                              }
                            />
                          </div>
                        )}

                        {maskOptions.bgMode === 1 && (
                          <div className="color-picker-row">
                            <span>{t.bgColor}</span>
                            <div className="color-swatches">
                              {['#ffffff', '#09090b', '#00b140', '#1d4ed8'].map((hex) => (
                                <button
                                  key={hex}
                                  className={`swatch ${
                                    maskOptions.bgColor.toLowerCase() === hex ? 'selected' : ''
                                  }`}
                                  style={{ backgroundColor: hex }}
                                  onClick={() => {
                                    const next = { ...maskOptions, bgColor: hex };
                                    setMaskOptions(next);
                                    commitHistory({ maskOptions: next });
                                  }}
                                />
                              ))}
                              <input
                                type="color"
                                value={maskOptions.bgColor}
                                onBlur={() => commitHistory()}
                                onChange={(e) =>
                                  setMaskOptions((prev) => ({
                                    ...prev,
                                    bgColor: e.target.value,
                                  }))
                                }
                              />
                            </div>
                          </div>
                        )}

                        {maskOptions.bgMode === 2 && (
                          <>
                            <div className="slider-row">
                              <div className="slider-label">
                                <span>Lens Blur (f/1.4)</span>
                                <EditableValueBadge
                                  value={maskOptions.lensBlur}
                                  min={0}
                                  max={100}
                                  defaultValue={DEFAULT_MASK_OPTIONS.lensBlur}
                                  showPlusSign={false}
                                  disabled={!maskOptions.enabled}
                                  onChange={(v) => {
                                    const next = { ...maskOptions, lensBlur: v };
                                    setMaskOptions(next);
                                    commitHistory({ maskOptions: next });
                                  }}
                                />
                              </div>
                              <input
                                type="range"
                                min={0}
                                max={100}
                                value={maskOptions.lensBlur}
                                disabled={!maskOptions.enabled}
                                onPointerUp={() => commitHistory()}
                                onChange={(e) =>
                                  setMaskOptions((prev) => ({
                                    ...prev,
                                    lensBlur: Number(e.target.value),
                                  }))
                                }
                              />
                            </div>

                            <div className="slider-row">
                              <div className="slider-label">
                                <span>Bokeh Highlight Glow</span>
                                <EditableValueBadge
                                  value={maskOptions.bokehBoost}
                                  min={0}
                                  max={100}
                                  defaultValue={DEFAULT_MASK_OPTIONS.bokehBoost}
                                  showPlusSign={false}
                                  disabled={!maskOptions.enabled}
                                  onChange={(v) => {
                                    const next = { ...maskOptions, bokehBoost: v };
                                    setMaskOptions(next);
                                    commitHistory({ maskOptions: next });
                                  }}
                                />
                              </div>
                              <input
                                type="range"
                                min={0}
                                max={100}
                                value={maskOptions.bokehBoost}
                                disabled={!maskOptions.enabled}
                                onPointerUp={() => commitHistory()}
                                onChange={(e) =>
                                  setMaskOptions((prev) => ({
                                    ...prev,
                                    bokehBoost: Number(e.target.value),
                                  }))
                                }
                              />
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </div>

                  <LocalBrushPanel
                    hasImage={hasImage}
                    isActive={isBrushMode}
                    onToggleActive={() => {
                      setIsCropMode(false);
                      setIsCompareMode(false);
                      setIsBrushMode((prev) => !prev);
                    }}
                    brushSize={brushSize}
                    setBrushSize={setBrushSize}
                    brushFeather={brushFeather}
                    setBrushFeather={setBrushFeather}
                    brushOpacity={brushOpacity}
                    setBrushOpacity={setBrushOpacity}
                    isEraser={isBrushEraser}
                    setIsEraser={setIsBrushEraser}
                    showMaskOverlay={showBrushOverlay}
                    setShowMaskOverlay={setShowBrushOverlay}
                    options={brushOptions}
                    onChangeOptions={setBrushOptions}
                    onClearBrush={handleClearBrushMask}
                  />
                </>
              )}

              {activeTab === 'ai' && (
                <>
                  <AiAssistantPanel hasImage={hasImage} />
                  <AiSuperResSpotPanel hasImage={hasImage} />
                </>
              )}

              {activeTab === 'detail' && <BatchPresetPanel hasImage={hasImage} />}
            </div>

            <nav className="inspector-rail" aria-label="Inspector Tools">
              {RIGHT_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  className={`inspector-rail-btn ${activeTab === tab.id ? 'is-active' : ''} ${
                    tab.id === 'ai' ? 'is-ai-tab' : ''
                  }`}
                  onClick={() => setActiveTab(tab.id)}
                >
                  <span style={{ fontSize: 15 }}>{tab.icon}</span>
                  <span className="inspector-rail-label">{tab.label}</span>
                </button>
              ))}
            </nav>
          </aside>
        )}
      </main>

      {/* EXPORT MODAL */}
      {isExportOpen && (
        <div className="modal-backdrop" onClick={() => setIsExportOpen(false)}>
          <div className="export-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>{t.exportModalTitle}</h3>
              <button
                type="button"
                className="modal-close"
                onClick={() => setIsExportOpen(false)}
              >
                ✕
              </button>
            </div>

            <div className="modal-body">
              <div className="form-field">
                <label>{t.fileName}</label>
                <div className="filename-input-wrap">
                  <input
                    type="text"
                    className="text-input"
                    value={exportFileName}
                    onChange={(e) => setExportFileName(e.target.value)}
                  />
                  <span className="file-ext-badge">
                    .{exportFormat === 'jpeg' ? 'jpg' : exportFormat === 'tiff' ? 'tif' : exportFormat}
                  </span>
                </div>
              </div>

              <div className="form-field">
                <label>{t.fileFormat}</label>
                <div className="format-grid-5">
                  {(
                    [
                      { id: 'jpeg', title: 'JPEG', desc: 'Social & Web' },
                      { id: 'png', title: 'PNG', desc: 'Lossless · Alpha' },
                      { id: 'webp', title: 'WebP', desc: 'Light · Alpha' },
                      { id: 'tiff', title: 'TIFF', desc: 'Print · 300 DPI' },
                      { id: 'avif', title: 'AVIF', desc: 'Next-Gen' },
                    ] as { id: ExportFormat; title: string; desc: string }[]
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={`format-card ${exportFormat === item.id ? 'active' : ''}`}
                      onClick={() => setExportFormat(item.id)}
                    >
                      <strong>{item.title}</strong>
                      <span>{item.desc}</span>
                    </button>
                  ))}
                </div>
              </div>

              {supportsLossyQuality && (
                <div className="slider-row">
                  <div className="slider-label">
                    <span>{t.quality}</span>
                    <EditableValueBadge
                      value={exportQuality}
                      min={10}
                      max={100}
                      defaultValue={92}
                      suffix="%"
                      showPlusSign={false}
                      onChange={(v) => setExportQuality(v)}
                    />
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={100}
                    value={exportQuality}
                    onChange={(e) => setExportQuality(Number(e.target.value))}
                  />
                  <div className="quality-presets">
                    {[
                      { label: 'Web (60%)', val: 60 },
                      { label: 'High (82%)', val: 82 },
                      { label: 'Max (92%)', val: 92 },
                      { label: '100%', val: 100 },
                    ].map((preset) => (
                      <button
                        key={preset.val}
                        type="button"
                        className={`btn-chip ${exportQuality === preset.val ? 'active' : ''}`}
                        onClick={() => setExportQuality(preset.val)}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {exportFormat === 'jpeg' && (
                <div className="color-picker-row">
                  <span>{t.matteColor}</span>
                  <div className="color-swatches">
                    {['#ffffff', '#09090b', '#e5e7eb', '#00b140'].map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        className={`swatch ${
                          exportMatteColor.toLowerCase() === hex ? 'selected' : ''
                        }`}
                        style={{ backgroundColor: hex }}
                        onClick={() => setExportMatteColor(hex)}
                      />
                    ))}
                    <input
                      type="color"
                      value={exportMatteColor}
                      onChange={(e) => setExportMatteColor(e.target.value)}
                    />
                  </div>
                </div>
              )}

              <div className="form-field">
                <div className="slider-label">
                  <span>{t.imageSizing}</span>
                  <div className="bg-mode-buttons">
                    <button
                      type="button"
                      className={`btn-chip ${resizeMode === 'scale' ? 'active' : ''}`}
                      onClick={() => setResizeMode('scale')}
                    >
                      {t.byPercent}
                    </button>
                    <button
                      type="button"
                      className={`btn-chip ${resizeMode === 'longEdge' ? 'active' : ''}`}
                      onClick={() => setResizeMode('longEdge')}
                    >
                      {t.byLongEdge}
                    </button>
                  </div>
                </div>

                {resizeMode === 'scale' ? (
                  <div className="scale-buttons-4">
                    {[
                      { value: 1, label: t.originalSize },
                      { value: 0.75, label: '75%' },
                      { value: 0.5, label: '50%' },
                      { value: 0.25, label: '25%' },
                    ].map((s) => (
                      <button
                        key={s.value}
                        type="button"
                        className={`btn-chip ${exportScale === s.value ? 'active' : ''}`}
                        onClick={() => setExportScale(s.value)}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="long-edge-row">
                    <input
                      type="number"
                      className="text-input number-input"
                      min={64}
                      max={16384}
                      value={exportLongEdge}
                      onChange={(e) => setExportLongEdge(Number(e.target.value))}
                    />
                    <div className="long-edge-presets">
                      {[1080, 2048, 3840].map((px) => (
                        <button
                          key={px}
                          type="button"
                          className={`btn-chip ${exportLongEdge === px ? 'active' : ''}`}
                          onClick={() => setExportLongEdge(px)}
                        >
                          {px}px
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <ExportWatermarkAndExif
                activeFile={sessionPhotos.find((p) => p.id === activePhotoId)?.file ?? null}
                watermark={watermark}
                onChangeWatermark={setWatermark}
              />

              <div className="export-summary">
                <div>
                  <span>{t.exportDims}</span>
                  <strong>
                    {targetDimensions.width} × {targetDimensions.height} px
                  </strong>
                </div>
                <div>
                  <span>{t.estimatedSize}</span>
                  <strong>{estimatedSize}</strong>
                </div>
              </div>

              {actualExportNote && (
                <p className="export-note-text">{actualExportNote}</p>
              )}
            </div>

            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setIsExportOpen(false)}
              >
                {t.cancel}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleConfirmExport}
              >
                {t.downloadPhoto}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;