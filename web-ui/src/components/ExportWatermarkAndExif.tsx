import React, { useState, useEffect, useCallback } from 'react';
import { extractExifFromFile, type PhotoExifInfo } from '../utils/exifParser';

export type WatermarkPosition = 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left' | 'center';

export interface WatermarkConfig {
  enabled: boolean;
  text: string;
  position: WatermarkPosition;
  opacity: number;
  sizePercent: number;
  color: string;
}

export const DEFAULT_WATERMARK: WatermarkConfig = {
  enabled: false,
  text: '© Zepbra · Pro Darkroom',
  position: 'bottom-right',
  opacity: 75,
  sizePercent: 2.6,
  color: '#ffffff',
};

/** Render watermark signature directly onto the export canvas */
export function drawWatermarkOnCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  cfg: WatermarkConfig
) {
  if (!cfg.enabled || !cfg.text.trim()) return;

  const fontSize = Math.max(12, Math.round(Math.min(width, height) * (cfg.sizePercent / 100)));
  const margin = Math.max(16, Math.round(fontSize * 1.1));

  ctx.save();
  ctx.globalAlpha = Math.max(0.05, Math.min(1, cfg.opacity / 100));
  ctx.font = `600 ${fontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
  ctx.fillStyle = cfg.color || '#ffffff';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
  ctx.shadowBlur = Math.max(3, Math.round(fontSize * 0.22));
  ctx.shadowOffsetX = 1;
  ctx.shadowOffsetY = 1;

  let x = width - margin;
  let y = height - margin;

  switch (cfg.position) {
    case 'bottom-right':
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      x = width - margin;
      y = height - margin;
      break;
    case 'bottom-left':
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      x = margin;
      y = height - margin;
      break;
    case 'top-right':
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      x = width - margin;
      y = margin;
      break;
    case 'top-left':
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      x = margin;
      y = margin;
      break;
    case 'center':
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      x = width * 0.5;
      y = height * 0.5;
      break;
  }

  ctx.fillText(cfg.text.trim(), x, y);
  ctx.restore();
}

interface ExportWatermarkAndExifProps {
  activeFile?: File | null;
  watermark: WatermarkConfig;
  onChangeWatermark: (next: WatermarkConfig) => void;
}

export const ExportWatermarkAndExif: React.FC<ExportWatermarkAndExifProps> = ({
  activeFile,
  watermark,
  onChangeWatermark,
}) => {
  const [exif, setExif] = useState<PhotoExifInfo | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!activeFile) {
      setExif(null);
      return;
    }
    extractExifFromFile(activeFile).then((info) => {
      if (!cancelled) setExif(info);
    });
    return () => {
      cancelled = true;
    };
  }, [activeFile]);

  const update = useCallback(
    <K extends keyof WatermarkConfig>(key: K, val: WatermarkConfig[K]) => {
      onChangeWatermark({ ...watermark, [key]: val });
    },
    [watermark, onChangeWatermark]
  );

  const hasCameraSpecs = Boolean(
    exif?.cameraModel || exif?.iso || exif?.fNumber || exif?.exposureTime || exif?.focalLength
  );

  return (
    <>
      {/* 1. CAMERA EXIF METADATA */}
      {exif && (
        <div
          style={{
            padding: '8px 10px',
            borderRadius: 8,
            background: 'rgba(15, 23, 42, 0.55)',
            border: '1px solid rgba(56, 189, 248, 0.2)',
            fontSize: 12,
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', color: '#38bdf8', fontWeight: 600 }}>
            <span>📷 EXIF Metadata</span>
            <span style={{ color: '#94a3b8', fontWeight: 400 }}>{exif.fileSizeText}</span>
          </div>

          {hasCameraSpecs ? (
            <>
              {(exif.cameraMake || exif.cameraModel) && (
                <div style={{ color: '#e2e8f0' }}>
                  {[exif.cameraMake, exif.cameraModel].filter(Boolean).join(' ')}
                  {exif.lensModel ? ` • ${exif.lensModel}` : ''}
                </div>
              )}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, color: '#cbd5e1' }}>
                {exif.focalLength && <span>🔭 {exif.focalLength}</span>}
                {exif.fNumber && <span>🔘 {exif.fNumber}</span>}
                {exif.exposureTime && <span>⏱️ {exif.exposureTime}</span>}
                {exif.iso && <span>🎞️ {exif.iso}</span>}
              </div>
              {exif.dateTimeOriginal && (
                <div style={{ color: '#94a3b8', fontSize: 11 }}>🕒 {exif.dateTimeOriginal}</div>
              )}
            </>
          ) : (
            <div style={{ color: '#94a3b8', fontSize: 11 }}>
              No camera EXIF metadata embedded (PNG / WebP / web image).
            </div>
          )}
        </div>
      )}

      {/* 2. COPYRIGHT WATERMARK */}
      <div
        style={{
          padding: '10px',
          borderRadius: 8,
          background: 'rgba(15, 23, 42, 0.45)',
          border: '1px solid rgba(148, 163, 184, 0.18)',
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
        }}
      >
        <label className="checkbox-row" style={{ margin: 0, justifyContent: 'space-between' }}>
          <span style={{ fontWeight: 600 }}>✒️ Copyright Watermark</span>
          <input
            type="checkbox"
            checked={watermark.enabled}
            onChange={(e) => update('enabled', e.target.checked)}
          />
        </label>

        {watermark.enabled && (
          <>
            <input
              type="text"
              className="text-input"
              placeholder="Enter watermark text..."
              value={watermark.text}
              onChange={(e) => update('text', e.target.value)}
            />

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 4 }}>
              {(
                [
                  { id: 'bottom-right', label: '↘ Bot R' },
                  { id: 'bottom-left', label: '↙ Bot L' },
                  { id: 'top-right', label: '↗ Top R' },
                  { id: 'top-left', label: '↖ Top L' },
                  { id: 'center', label: '◎ Center' },
                ] as { id: WatermarkPosition; label: string }[]
              ).map((pos) => (
                <button
                  key={pos.id}
                  type="button"
                  className={`btn-chip ${watermark.position === pos.id ? 'active' : ''}`}
                  style={{ padding: '4px 2px', fontSize: 11 }}
                  onClick={() => update('position', pos.id)}
                >
                  {pos.label}
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{ flex: 1 }}>
                <div className="slider-label" style={{ fontSize: 11 }}>
                  <span>Opacity</span>
                  <span>{watermark.opacity}%</span>
                </div>
                <input
                  type="range"
                  min={15}
                  max={100}
                  value={watermark.opacity}
                  onChange={(e) => update('opacity', Number(e.target.value))}
                />
              </div>

              <div style={{ flex: 1 }}>
                <div className="slider-label" style={{ fontSize: 11 }}>
                  <span>Size</span>
                  <span>{watermark.sizePercent.toFixed(1)}%</span>
                </div>
                <input
                  type="range"
                  min={1.2}
                  max={6}
                  step={0.2}
                  value={watermark.sizePercent}
                  onChange={(e) => update('sizePercent', Number(e.target.value))}
                />
              </div>

              <input
                type="color"
                value={watermark.color}
                title="Watermark Color"
                onChange={(e) => update('color', e.target.value)}
              />
            </div>
          </>
        )}
      </div>
    </>
  );
};