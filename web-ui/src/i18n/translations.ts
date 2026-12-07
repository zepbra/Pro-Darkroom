export type LanguageCode = 'en';

export interface LanguageOption {
  code: LanguageCode;
  nativeName: string;
  dir?: 'ltr' | 'rtl';
}

export const SUPPORTED_LANGUAGES: LanguageOption[] = [
  { code: 'en', nativeName: 'English' },
];

export interface TranslationDict {
  appTitle: string;
  badge: string;
  undo: string;
  redo: string;
  compare: string;
  openImage: string;
  exportImage: string;
  downloadApp: string;
  themeSystem: string;
  themeLight: string;
  themeDark: string;
  dropTitle: string;
  dropSubtitle: string;
  beforeTag: string;
  afterTag: string;
  peekingOriginal: string;
  histogram: string;
  cropTransform: string;
  resetOriginal: string;
  rotateLeft: string;
  rotateRight: string;
  flipH: string;
  flipV: string;
  straighten: string;
  closeCrop: string;
  openCrop: string;
  freeRatio: string;
  applyCrop: string;
  aiBgRemoval: string;
  clearMask: string;
  runAiAgain: string;
  autoRemoveBg: string;
  aiDone: string;
  applyMask: string;
  feather: string;
  bgMode: string;
  transparent: string;
  solidColor: string;
  bgColor: string;
  toneCurve: string;
  resetCurve: string;
  resetChannel: string;
  loadCube: string;
  lutNone: string;
  lutIntensity: string;
  adjustmentsTitle: string;
  resetAll: string;
  wbGroup: string;
  lightGroup: string;
  presenceGroup: string;
  detailGroup: string;
  exportModalTitle: string;
  fileName: string;
  fileFormat: string;
  quality: string;
  matteColor: string;
  imageSizing: string;
  byPercent: string;
  byLongEdge: string;
  originalSize: string;
  exportDims: string;
  estimatedSize: string;
  calculating: string;
  cancel: string;
  downloadPhoto: string;
  downloadModalTitle: string;
  downloadModalDesc: string;
  downloadWin: string;
  downloadMac: string;
  downloadLinux: string;
  installPwa: string;
  pwaInstalledNote: string;
}

const EN: TranslationDict = {
  appTitle: 'Rust + Wasm AI Photo Studio',
  badge: 'Pro Darkroom · Studio v2.9',
  undo: 'Undo',
  redo: 'Redo',
  compare: 'Compare',
  openImage: '+ Open Photo',
  exportImage: 'Export...',
  downloadApp: 'Desktop App',
  themeSystem: 'System',
  themeLight: 'Light',
  themeDark: 'Dark',
  dropTitle: 'Drag & drop an image here or click to select',
  dropSubtitle: 'Supports PNG, JPG, WebP · 100% Client-side via Rust Wasm & WebGPU',
  beforeTag: 'ORIGINAL',
  afterTag: 'EDITED',
  peekingOriginal: 'PEEKING ORIGINAL (\\)',
  histogram: 'Histogram',
  cropTransform: 'Crop & Transform',
  resetOriginal: 'Reset',
  rotateLeft: '↺ 90°',
  rotateRight: '↻ 90°',
  flipH: '⇄ Flip H',
  flipV: '⇅ Flip V',
  straighten: 'Straighten',
  closeCrop: '✕ Close Crop',
  openCrop: '✂ Crop Image',
  freeRatio: 'Free',
  applyCrop: '✓ Apply Crop',
  aiBgRemoval: 'AI Background Removal',
  clearMask: 'Clear Mask',
  runAiAgain: '✦ Re-run AI Cutout',
  autoRemoveBg: '✦ Auto Remove BG (RMBG-1.4)',
  aiDone: 'Background removed',
  applyMask: 'Enable background removal',
  feather: 'Edge Feather',
  bgMode: 'Background',
  transparent: 'Transparent',
  solidColor: 'Solid Color',
  bgColor: 'Fill Color',
  toneCurve: 'Tone Curve',
  resetCurve: 'Reset Curve',
  resetChannel: 'Reset Channel',
  loadCube: '+ Load .cube',
  lutNone: 'None (Original)',
  lutIntensity: 'LUT Intensity',
  adjustmentsTitle: 'Adjustments (16)',
  resetAll: 'Reset All',
  wbGroup: 'White Balance',
  lightGroup: 'Light & Tone',
  presenceGroup: 'Presence',
  detailGroup: 'Detail & Effects',
  exportModalTitle: 'Studio Export (Lightroom / Photoshop Preset)',
  fileName: 'File Name',
  fileFormat: 'File Format',
  quality: 'Quality',
  matteColor: 'Matte Color (for transparent areas)',
  imageSizing: 'Image Sizing',
  byPercent: 'Scale %',
  byLongEdge: 'Long Edge (px)',
  originalSize: '100% (Original)',
  exportDims: 'Output Dimensions:',
  estimatedSize: 'Estimated Size:',
  calculating: 'Calculating...',
  cancel: 'Cancel',
  downloadPhoto: '⬇ Download Image',
  downloadModalTitle: 'Download Desktop Software',
  downloadModalDesc:
    'Run natively on your computer with multi-core Rust CPU acceleration, offline AI models, and zero browser memory limits (~12 MB installer).',
  downloadWin: 'Windows (64-bit .exe)',
  downloadMac: 'macOS (Universal .dmg)',
  downloadLinux: 'Linux (.AppImage)',
  installPwa: 'Install Web App (PWA)',
  pwaInstalledNote: 'Tip: You can also use browser menu → "Install App" to pin it to your desktop.',
};

export function getTranslation(_lang?: string): TranslationDict {
  return EN;
}