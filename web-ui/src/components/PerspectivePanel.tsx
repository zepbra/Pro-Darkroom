import React, { useState, useEffect, useCallback } from 'react';
import { EditableValueBadge } from './EditableValueBadge';

export interface PerspectiveState {
  vertical: number;
  horizontal: number;
  rotateDeg: number;
  scale: number;
  autoFillBounds: boolean;
}

export const DEFAULT_PERSPECTIVE: PerspectiveState = {
  vertical: 0,
  horizontal: 0,
  rotateDeg: 0,
  scale: 100,
  autoFillBounds: true,
};

interface PerspectivePanelProps {
  hasImage: boolean;
  onApplyPerspective: (params: {
    vertical: number;
    horizontal: number;
    rotateDeg: number;
    scale: number;
  }) => void;
}

export const PerspectivePanel: React.FC<PerspectivePanelProps> = ({
  hasImage,
  onApplyPerspective,
}) => {
  const [state, setState] = useState<PerspectiveState>(DEFAULT_PERSPECTIVE);

  const computeAutoScale = useCallback((v: number, h: number, rot: number) => {
    const rad = Math.abs((rot * Math.PI) / 180);
    const rotZoom = Math.cos(rad) + Math.sin(rad);
    const perspZoom = 1 + (Math.abs(v) / 100) * 0.36 + (Math.abs(h) / 100) * 0.36;
    return Math.min(150, Math.max(100, Math.round(rotZoom * perspZoom * 100)));
  }, []);

  const updateField = <K extends keyof PerspectiveState>(
    key: K,
    value: PerspectiveState[K]
  ) => {
    setState((prev) => {
      const next = { ...prev, [key]: value };
      if (
        next.autoFillBounds &&
        (key === 'vertical' || key === 'horizontal' || key === 'rotateDeg' || key === 'autoFillBounds')
      ) {
        next.scale = computeAutoScale(next.vertical, next.horizontal, next.rotateDeg);
      }
      if (hasImage) {
        onApplyPerspective({
          vertical: next.vertical,
          horizontal: next.horizontal,
          rotateDeg: next.rotateDeg,
          scale: next.scale,
        });
      }
      return next;
    });
  };

  const handleReset = () => {
    setState(DEFAULT_PERSPECTIVE);
    if (hasImage) {
      onApplyPerspective({
        vertical: 0,
        horizontal: 0,
        rotateDeg: 0,
        scale: 100,
      });
    }
  };

  useEffect(() => {
    if (!hasImage) {
      setState(DEFAULT_PERSPECTIVE);
    }
  }, [hasImage]);

  return (
    <div className="panel-section">
      <div className="panel-header">
        <h3>🏛️ Perspective & Upright</h3>
        <button type="button" className="btn-link" disabled={!hasImage} onClick={handleReset}>
          Reset
        </button>
      </div>

      {/* Quick Upright Presets */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6, marginBottom: 10 }}>
        <button
          type="button"
          className={`btn-chip ${state.vertical === -18 && state.horizontal === 0 ? 'active' : ''}`}
          disabled={!hasImage}
          title="Auto-level vertical converging lines"
          onClick={() => {
            const nextScale = state.autoFillBounds ? computeAutoScale(-18, 0, state.rotateDeg) : state.scale;
            const next = { ...state, vertical: -18, horizontal: 0, scale: nextScale };
            setState(next);
            onApplyPerspective(next);
          }}
        >
          🏢 Vertical
        </button>
        <button
          type="button"
          className={`btn-chip ${state.horizontal === 15 && state.vertical === 0 ? 'active' : ''}`}
          disabled={!hasImage}
          title="Auto-level horizontal perspective distortion"
          onClick={() => {
            const nextScale = state.autoFillBounds ? computeAutoScale(0, 15, state.rotateDeg) : state.scale;
            const next = { ...state, vertical: 0, horizontal: 15, scale: nextScale };
            setState(next);
            onApplyPerspective(next);
          }}
        >
          📐 Level H
        </button>
        <button
          type="button"
          className={`btn-chip ${state.autoFillBounds ? 'active' : ''}`}
          disabled={!hasImage}
          title="Automatically scale image to eliminate black corner borders"
          onClick={() => updateField('autoFillBounds', !state.autoFillBounds)}
        >
          {state.autoFillBounds ? '🔒 Auto Crop' : '🔓 Free Edge'}
        </button>
      </div>

      <div className="group-body">
        <div className="slider-row">
          <div className="slider-label">
            <span>Vertical</span>
            <EditableValueBadge
              value={state.vertical}
              min={-100}
              max={100}
              defaultValue={0}
              disabled={!hasImage}
              onChange={(v) => updateField('vertical', v)}
            />
          </div>
          <input
            type="range"
            min={-100}
            max={100}
            disabled={!hasImage}
            value={state.vertical}
            onDoubleClick={() => updateField('vertical', 0)}
            onChange={(e) => updateField('vertical', Number(e.target.value))}
          />
        </div>

        <div className="slider-row">
          <div className="slider-label">
            <span>Horizontal</span>
            <EditableValueBadge
              value={state.horizontal}
              min={-100}
              max={100}
              defaultValue={0}
              disabled={!hasImage}
              onChange={(v) => updateField('horizontal', v)}
            />
          </div>
          <input
            type="range"
            min={-100}
            max={100}
            disabled={!hasImage}
            value={state.horizontal}
            onDoubleClick={() => updateField('horizontal', 0)}
            onChange={(e) => updateField('horizontal', Number(e.target.value))}
          />
        </div>

        <div className="slider-row">
          <div className="slider-label">
            <span>Rotate</span>
            <EditableValueBadge
              value={state.rotateDeg}
              min={-45}
              max={45}
              step={0.5}
              defaultValue={0}
              suffix="°"
              disabled={!hasImage}
              onChange={(v) => updateField('rotateDeg', v)}
            />
          </div>
          <input
            type="range"
            min={-45}
            max={45}
            step={0.5}
            disabled={!hasImage}
            value={state.rotateDeg}
            onDoubleClick={() => updateField('rotateDeg', 0)}
            onChange={(e) => updateField('rotateDeg', Number(e.target.value))}
          />
        </div>

        <div className="slider-row">
          <div className="slider-label">
            <span>Scale</span>
            <EditableValueBadge
              value={state.scale}
              min={50}
              max={150}
              defaultValue={100}
              suffix="%"
              showPlusSign={false}
              disabled={!hasImage}
              onChange={(v) => updateField('scale', v)}
            />
          </div>
          <input
            type="range"
            min={50}
            max={150}
            disabled={!hasImage}
            value={state.scale}
            onDoubleClick={() => updateField('scale', 100)}
            onChange={(e) => updateField('scale', Number(e.target.value))}
          />
        </div>
      </div>
    </div>
  );
};