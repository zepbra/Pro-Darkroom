import React, { useEffect, useRef, useState, useCallback } from 'react';
import { EditableValueBadge } from './EditableValueBadge';

export type LocalMaskMode = 'brush' | 'linear' | 'radial';

export interface BrushOptions {
  enabled: boolean;
  exposure: number;
  contrast: number;
  saturation: number;
  temperature: number;
  clarity: number;
}

export const DEFAULT_BRUSH_OPTIONS: BrushOptions = {
  enabled: true,
  exposure: 25,
  contrast: 10,
  saturation: 10,
  temperature: 0,
  clarity: 15,
};

interface LocalBrushOverlayProps {
  active: boolean;
  imageWidth: number;
  imageHeight: number;
  brushSize: number;
  brushFeather: number;
  brushOpacity: number;
  isEraser: boolean;
  showMaskOverlay: boolean;
  maskCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  onStrokeCommit: () => void;
}

export const LocalBrushOverlay: React.FC<LocalBrushOverlayProps> = ({
  active,
  imageWidth,
  imageHeight,
  brushSize,
  brushFeather,
  brushOpacity,
  isEraser,
  showMaskOverlay,
  maskCanvasRef,
  onStrokeCommit,
}) => {
  const overlayRef = useRef<HTMLCanvasElement | null>(null);
  const snapshotCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);
  const lastPosRef = useRef<{ x: number; y: number } | null>(null);
  const dragStartRef = useRef<{ imgX: number; imgY: number; viewX: number; viewY: number } | null>(null);

  const [maskMode, setMaskMode] = useState<LocalMaskMode>('brush');
  const [cursorPos, setCursorPos] = useState<{ x: number; y: number; r: number } | null>(null);
  const [dragGuide, setDragGuide] = useState<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  } | null>(null);

  useEffect(() => {
    const handleModeSync = (e: Event) => {
      const custom = e as CustomEvent<LocalMaskMode>;
      if (custom.detail) setMaskMode(custom.detail);
    };
    window.addEventListener('local-mask-mode-change', handleModeSync);
    return () => window.removeEventListener('local-mask-mode-change', handleModeSync);
  }, []);

  useEffect(() => {
    const mc = maskCanvasRef.current;
    if (!mc || imageWidth <= 0 || imageHeight <= 0) return;
    if (mc.width !== imageWidth || mc.height !== imageHeight) {
      mc.width = imageWidth;
      mc.height = imageHeight;
      const ctx = mc.getContext('2d');
      ctx?.clearRect(0, 0, imageWidth, imageHeight);
    }
  }, [imageWidth, imageHeight, maskCanvasRef]);

  const syncVisualOverlay = useCallback(() => {
    const mc = maskCanvasRef.current;
    const oc = overlayRef.current;
    if (!mc || !oc || imageWidth <= 0 || imageHeight <= 0) return;

    oc.width = imageWidth;
    oc.height = imageHeight;
    const octx = oc.getContext('2d');
    if (!octx) return;

    octx.clearRect(0, 0, imageWidth, imageHeight);
    if (!showMaskOverlay) return;

    octx.drawImage(mc, 0, 0);
    octx.globalCompositeOperation = 'source-in';
    octx.fillStyle = 'rgba(239, 68, 68, 0.38)';
    octx.fillRect(0, 0, imageWidth, imageHeight);
    octx.globalCompositeOperation = 'source-over';
  }, [imageWidth, imageHeight, showMaskOverlay, maskCanvasRef]);

  useEffect(() => {
    syncVisualOverlay();
  }, [syncVisualOverlay, active]);

  useEffect(() => {
    const handleOverlayRefresh = () => syncVisualOverlay();
    window.addEventListener('local-mask-refresh', handleOverlayRefresh);
    return () => window.removeEventListener('local-mask-refresh', handleOverlayRefresh);
  }, [syncVisualOverlay]);

  const getBrushRadius = () => {
    const scale = Math.max(imageWidth, imageHeight) / 800;
    return Math.max(4, brushSize * scale * 0.5);
  };

  const paintDab = (x: number, y: number) => {
    const mc = maskCanvasRef.current;
    if (!mc) return;
    const ctx = mc.getContext('2d');
    if (!ctx) return;

    const radius = getBrushRadius();
    const innerR = radius * (1 - brushFeather / 100);
    const alpha = Math.min(1, (brushOpacity / 100) * 0.85);

    ctx.save();
    ctx.globalCompositeOperation = isEraser ? 'destination-out' : 'source-over';

    const grad = ctx.createRadialGradient(x, y, Math.max(0, innerR), x, y, radius);
    grad.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  const renderGradientPreview = (x1: number, y1: number, x2: number, y2: number) => {
    const mc = maskCanvasRef.current;
    const snap = snapshotCanvasRef.current;
    if (!mc || !snap) return;
    const ctx = mc.getContext('2d');
    if (!ctx) return;

    // Restore mask state before current gradient drag
    ctx.clearRect(0, 0, imageWidth, imageHeight);
    ctx.drawImage(snap, 0, 0);

    const alpha = Math.min(1, (brushOpacity / 100) * 0.92);
    ctx.save();
    ctx.globalCompositeOperation = isEraser ? 'destination-out' : 'source-over';

    if (maskMode === 'linear') {
      const grad = ctx.createLinearGradient(x1, y1, x2, y2);
      grad.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, imageWidth, imageHeight);
    } else if (maskMode === 'radial') {
      const rx = Math.max(8, Math.abs(x2 - x1));
      const ry = Math.max(8, Math.abs(y2 - y1));
      const featherRatio = Math.max(0.05, Math.min(0.95, 1 - brushFeather / 100));

      ctx.translate(x1, y1);
      ctx.scale(rx, ry);
      const grad = ctx.createRadialGradient(0, 0, featherRatio, 0, 0, 1);
      grad.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, 1, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  };

  const getImageCoords = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const scaleX = imageWidth / Math.max(1, rect.width);
    const scaleY = imageHeight / Math.max(1, rect.height);
    return {
      imgX: (e.clientX - rect.left) * scaleX,
      imgY: (e.clientY - rect.top) * scaleY,
      viewX: e.clientX - rect.left,
      viewY: e.clientY - rect.top,
      viewRadius: getBrushRadius() / scaleX,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!active) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    isDrawingRef.current = true;
    const coords = getImageCoords(e);

    if (maskMode === 'brush') {
      lastPosRef.current = { x: coords.imgX, y: coords.imgY };
      paintDab(coords.imgX, coords.imgY);
      syncVisualOverlay();
    } else {
      const mc = maskCanvasRef.current;
      if (mc) {
        if (!snapshotCanvasRef.current) {
          snapshotCanvasRef.current = document.createElement('canvas');
        }
        snapshotCanvasRef.current.width = mc.width;
        snapshotCanvasRef.current.height = mc.height;
        snapshotCanvasRef.current.getContext('2d')?.drawImage(mc, 0, 0);
      }
      dragStartRef.current = coords;
      setDragGuide({ x1: coords.viewX, y1: coords.viewY, x2: coords.viewX, y2: coords.viewY });
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!active) return;
    const coords = getImageCoords(e);
    setCursorPos({ x: coords.viewX, y: coords.viewY, r: coords.viewRadius });

    if (!isDrawingRef.current) return;

    if (maskMode === 'brush') {
      const prev = lastPosRef.current || { x: coords.imgX, y: coords.imgY };
      const dist = Math.hypot(coords.imgX - prev.x, coords.imgY - prev.y);
      const step = Math.max(2, getBrushRadius() * 0.28);
      const steps = Math.max(1, Math.ceil(dist / step));

      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        paintDab(prev.x + (coords.imgX - prev.x) * t, prev.y + (coords.imgY - prev.y) * t);
      }
      lastPosRef.current = { x: coords.imgX, y: coords.imgY };
      syncVisualOverlay();
    } else if (dragStartRef.current) {
      setDragGuide({
        x1: dragStartRef.current.viewX,
        y1: dragStartRef.current.viewY,
        x2: coords.viewX,
        y2: coords.viewY,
      });
      renderGradientPreview(
        dragStartRef.current.imgX,
        dragStartRef.current.imgY,
        coords.imgX,
        coords.imgY
      );
      syncVisualOverlay();
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    lastPosRef.current = null;
    dragStartRef.current = null;
    setDragGuide(null);
    e.currentTarget.releasePointerCapture(e.pointerId);
    onStrokeCommit();
  };

  if (!active && !showMaskOverlay) return null;

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 15,
        cursor: active ? (maskMode === 'brush' ? 'none' : 'crosshair') : 'default',
        pointerEvents: active ? 'auto' : 'none',
        touchAction: 'none',
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={() => setCursorPos(null)}
    >
      <canvas
        ref={overlayRef}
        style={{
          width: '100%',
          height: '100%',
          display: 'block',
          pointerEvents: 'none',
        }}
      />
      {active && maskMode === 'brush' && cursorPos && (
        <div
          style={{
            position: 'absolute',
            left: cursorPos.x - cursorPos.r,
            top: cursorPos.y - cursorPos.r,
            width: cursorPos.r * 2,
            height: cursorPos.r * 2,
            borderRadius: '50%',
            border: `1.5px solid ${isEraser ? '#f59e0b' : '#ffffff'}`,
            boxShadow: '0 0 0 1px rgba(0,0,0,0.65)',
            pointerEvents: 'none',
          }}
        />
      )}
      {active && dragGuide && maskMode === 'linear' && (
        <svg
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            pointerEvents: 'none',
          }}
        >
          <line
            x1={dragGuide.x1}
            y1={dragGuide.y1}
            x2={dragGuide.x2}
            y2={dragGuide.y2}
            stroke="#38bdf8"
            strokeWidth="2"
            strokeDasharray="5 4"
          />
          <circle cx={dragGuide.x1} cy={dragGuide.y1} r="5" fill="#38bdf8" stroke="#0f172a" strokeWidth="1.5" />
          <circle cx={dragGuide.x2} cy={dragGuide.y2} r="5" fill="#a855f7" stroke="#0f172a" strokeWidth="1.5" />
        </svg>
      )}
      {active && dragGuide && maskMode === 'radial' && (
        <svg
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            pointerEvents: 'none',
          }}
        >
          <ellipse
            cx={dragGuide.x1}
            cy={dragGuide.y1}
            rx={Math.max(4, Math.abs(dragGuide.x2 - dragGuide.x1))}
            ry={Math.max(4, Math.abs(dragGuide.y2 - dragGuide.y1))}
            fill="none"
            stroke="#38bdf8"
            strokeWidth="1.75"
            strokeDasharray="5 4"
          />
          <circle cx={dragGuide.x1} cy={dragGuide.y1} r="4.5" fill="#38bdf8" />
        </svg>
      )}
    </div>
  );
};

interface LocalBrushPanelProps {
  hasImage: boolean;
  isActive: boolean;
  onToggleActive: () => void;
  brushSize: number;
  setBrushSize: (v: number) => void;
  brushFeather: number;
  setBrushFeather: (v: number) => void;
  brushOpacity: number;
  setBrushOpacity: (v: number) => void;
  isEraser: boolean;
  setIsEraser: (v: boolean) => void;
  showMaskOverlay: boolean;
  setShowMaskOverlay: (v: boolean) => void;
  options: BrushOptions;
  onChangeOptions: (next: BrushOptions) => void;
  onClearBrush: () => void;
}

export const LocalBrushPanel: React.FC<LocalBrushPanelProps> = ({
  hasImage,
  isActive,
  onToggleActive,
  brushSize,
  setBrushSize,
  brushFeather,
  setBrushFeather,
  brushOpacity,
  setBrushOpacity,
  isEraser,
  setIsEraser,
  showMaskOverlay,
  setShowMaskOverlay,
  options,
  onChangeOptions,
  onClearBrush,
}) => {
  const [maskMode, setMaskMode] = useState<LocalMaskMode>('brush');

  const changeMaskMode = (mode: LocalMaskMode) => {
    setMaskMode(mode);
    window.dispatchEvent(new CustomEvent<LocalMaskMode>('local-mask-mode-change', { detail: mode }));
    if (!isActive) onToggleActive();
  };

  const sliders: { key: keyof Omit<BrushOptions, 'enabled'>; label: string }[] = [
    { key: 'exposure', label: 'Exposure' },
    { key: 'contrast', label: 'Contrast' },
    { key: 'saturation', label: 'Saturation' },
    { key: 'temperature', label: 'Temperature' },
    { key: 'clarity', label: 'Clarity' },
  ];

  return (
    <div className="panel-section">
      <div className="panel-header">
        <h3>🖌️ Local Masking (Brush & Gradient)</h3>
        <button type="button" className="btn-link" disabled={!hasImage} onClick={onClearBrush}>
          Clear Mask
        </button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6, marginBottom: 8 }}>
        <button
          type="button"
          className={`btn-chip ${isActive && maskMode === 'brush' ? 'active' : ''}`}
          disabled={!hasImage}
          onClick={() => changeMaskMode('brush')}
        >
          🖌️ Brush
        </button>
        <button
          type="button"
          className={`btn-chip ${isActive && maskMode === 'linear' ? 'active' : ''}`}
          disabled={!hasImage}
          onClick={() => changeMaskMode('linear')}
        >
          📐 Linear
        </button>
        <button
          type="button"
          className={`btn-chip ${isActive && maskMode === 'radial' ? 'active' : ''}`}
          disabled={!hasImage}
          onClick={() => changeMaskMode('radial')}
        >
          ⭕ Radial
        </button>
      </div>

      <button
        type="button"
        className={`btn-tool full ${isActive ? 'active' : ''}`}
        disabled={!hasImage}
        onClick={onToggleActive}
        style={{ marginBottom: 8 }}
      >
        {isActive
          ? `✓ ${maskMode === 'brush' ? 'Brush' : maskMode === 'linear' ? 'Linear Gradient' : 'Radial Gradient'} Active (Click to finish)`
          : 'Enable Local Mask Tool'}
      </button>

      {isActive && (
        <div className="crop-controls-box" style={{ marginBottom: 10 }}>
          <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
            <button
              type="button"
              className={`btn-chip ${!isEraser ? 'active' : ''}`}
              onClick={() => setIsEraser(false)}
            >
              ➕ Add (+)
            </button>
            <button
              type="button"
              className={`btn-chip ${isEraser ? 'active' : ''}`}
              onClick={() => setIsEraser(true)}
            >
              ➖ Subtract (-)
            </button>
            <button
              type="button"
              className={`btn-chip ${showMaskOverlay ? 'active' : ''}`}
              onClick={() => setShowMaskOverlay(!showMaskOverlay)}
            >
              👁️ Overlay
            </button>
          </div>

          {maskMode === 'brush' && (
            <div className="slider-row">
              <div className="slider-label">
                <span>Brush Size</span>
                <EditableValueBadge
                  value={brushSize}
                  min={10}
                  max={200}
                  defaultValue={65}
                  suffix="px"
                  showPlusSign={false}
                  onChange={setBrushSize}
                />
              </div>
              <input
                type="range"
                min={10}
                max={200}
                value={brushSize}
                onChange={(e) => setBrushSize(Number(e.target.value))}
              />
            </div>
          )}

          {maskMode !== 'linear' && (
            <div className="slider-row">
              <div className="slider-label">
                <span>Feather</span>
                <EditableValueBadge
                  value={brushFeather}
                  min={0}
                  max={100}
                  defaultValue={60}
                  suffix="%"
                  showPlusSign={false}
                  onChange={setBrushFeather}
                />
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={brushFeather}
                onChange={(e) => setBrushFeather(Number(e.target.value))}
              />
            </div>
          )}

          <div className="slider-row">
            <div className="slider-label">
              <span>{maskMode === 'brush' ? 'Flow' : 'Gradient Strength'}</span>
              <EditableValueBadge
                value={brushOpacity}
                min={10}
                max={100}
                defaultValue={70}
                suffix="%"
                showPlusSign={false}
                onChange={setBrushOpacity}
              />
            </div>
            <input
              type="range"
              min={10}
              max={100}
              value={brushOpacity}
              onChange={(e) => setBrushOpacity(Number(e.target.value))}
            />
          </div>

          {maskMode !== 'brush' && (
            <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 4 }}>
              {maskMode === 'linear'
                ? '💡 Kéo từ vùng muốn chỉnh mạnh (ví dụ bầu trời) sang vùng giữ nguyên.'
                : '💡 Kéo từ tâm chủ thể ra ngoài để tạo vùng tỏa sáng / tối xung quanh.'}
            </div>
          )}
        </div>
      )}

      <div className="group-body">
        {sliders.map(({ key, label }) => (
          <div key={key} className="slider-row">
            <div className="slider-label">
              <span>{label}</span>
              <EditableValueBadge
                value={options[key]}
                min={-100}
                max={100}
                defaultValue={DEFAULT_BRUSH_OPTIONS[key]}
                disabled={!hasImage}
                onChange={(v) => onChangeOptions({ ...options, [key]: v })}
              />
            </div>
            <input
              type="range"
              min={-100}
              max={100}
              disabled={!hasImage}
              value={options[key]}
              onDoubleClick={() => onChangeOptions({ ...options, [key]: 0 })}
              onChange={(e) =>
                onChangeOptions({ ...options, [key]: Number(e.target.value) })
              }
            />
          </div>
        ))}
      </div>
    </div>
  );
};