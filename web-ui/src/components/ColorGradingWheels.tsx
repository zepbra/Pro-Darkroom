import React, { useRef, useState } from 'react';
import { EditableValueBadge } from './EditableValueBadge';

export type GradingZone = 'shadows' | 'midtones' | 'highlights';

export interface WheelValue {
  hue: number; // 0..360
  sat: number; // 0..100
  lum: number; // -100..100
}

export interface ColorGradingState {
  shadows: WheelValue;
  midtones: WheelValue;
  highlights: WheelValue;
  blending: number; // 0..100 (default 50)
  balance: number; // -100..100 (default 0)
}

export function createDefaultColorGrading(): ColorGradingState {
  return {
    shadows: { hue: 0, sat: 0, lum: 0 },
    midtones: { hue: 0, sat: 0, lum: 0 },
    highlights: { hue: 0, sat: 0, lum: 0 },
    blending: 50,
    balance: 0,
  };
}

export function cloneColorGrading(cg: ColorGradingState): ColorGradingState {
  return {
    shadows: { ...cg.shadows },
    midtones: { ...cg.midtones },
    highlights: { ...cg.highlights },
    blending: cg.blending,
    balance: cg.balance,
  };
}

export function buildColorGradingFloatArray(cg: ColorGradingState): Float32Array {
  return new Float32Array([
    cg.shadows.hue,
    cg.shadows.sat,
    cg.shadows.lum,
    cg.midtones.hue,
    cg.midtones.sat,
    cg.midtones.lum,
    cg.highlights.hue,
    cg.highlights.sat,
    cg.highlights.lum,
    cg.blending,
    cg.balance,
  ]);
}

interface ColorGradingWheelsProps {
  value: ColorGradingState;
  onChange: (next: ColorGradingState) => void;
  onCommit: () => void;
}

const ZONE_LABELS: { id: GradingZone; label: string }[] = [
  { id: 'shadows', label: 'Shadows' },
  { id: 'midtones', label: 'Midtones' },
  { id: 'highlights', label: 'Highlights' },
];

export const ColorGradingWheels: React.FC<ColorGradingWheelsProps> = ({
  value,
  onChange,
  onCommit,
}) => {
  const [activeZone, setActiveZone] = useState<GradingZone>('midtones');
  const wheelRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  const current = value[activeZone];

  const updateWheelFromPointer = (clientX: number, clientY: number) => {
    const el = wheelRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const maxR = rect.width * 0.5;

    const dx = clientX - cx;
    const dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    const sat = Math.min(100, Math.round((dist / maxR) * 100));

    let deg = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
    if (deg < 0) deg += 360;
    const hue = Math.round(deg) % 360;

    onChange({
      ...value,
      [activeZone]: {
        ...current,
        hue: sat === 0 ? 0 : hue,
        sat,
      },
    });
  };

  const resetCurrentZone = () => {
    onChange({
      ...value,
      [activeZone]: { hue: 0, sat: 0, lum: 0 },
    });
    onCommit();
  };

  // Tọa độ chấm tròn điều khiển trên bánh xe
  const angleRad = ((current.hue - 90) * Math.PI) / 180;
  const radiusPct = (current.sat / 100) * 50;
  const puckLeft = 50 + Math.cos(angleRad) * radiusPct;
  const puckTop = 50 + Math.sin(angleRad) * radiusPct;

  return (
    <div className="cg-container">
      {/* 3 Tab chọn vùng Shadows / Midtones / Highlights */}
      <div className="cg-zone-tabs">
        {ZONE_LABELS.map((z) => {
          const zVal = value[z.id];
          const isModified = zVal.sat > 0 || zVal.lum !== 0;
          return (
            <button
              key={z.id}
              type="button"
              className={`cg-zone-btn ${activeZone === z.id ? 'active' : ''}`}
              onClick={() => setActiveZone(z.id)}
            >
              <span>{z.label}</span>
              {isModified && (
                <span
                  className="cg-zone-dot"
                  style={{
                    backgroundColor:
                      zVal.sat > 0 ? `hsl(${zVal.hue}, 85%, 55%)` : 'var(--accent-blue-text)',
                  }}
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Bánh xe màu tròn */}
      <div className="cg-wheel-stage">
        <div
          ref={wheelRef}
          className="cg-color-wheel"
          title="Drag to tint · Double-click to reset zone"
          onDoubleClick={resetCurrentZone}
          onPointerDown={(e) => {
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            draggingRef.current = true;
            updateWheelFromPointer(e.clientX, e.clientY);
          }}
          onPointerMove={(e) => {
            if (!draggingRef.current) return;
            updateWheelFromPointer(e.clientX, e.clientY);
          }}
          onPointerUp={() => {
            if (draggingRef.current) {
              draggingRef.current = false;
              onCommit();
            }
          }}
        >
          <div className="cg-wheel-crosshair-h" />
          <div className="cg-wheel-crosshair-v" />
          <div
            className="cg-wheel-puck"
            style={{
              left: `${puckLeft}%`,
              top: `${puckTop}%`,
              backgroundColor:
                current.sat > 0 ? `hsl(${current.hue}, 90%, 55%)` : '#ffffff',
            }}
          />
        </div>

        <div className="cg-wheel-readout">
          <span>
            Hue: <strong>{current.hue}°</strong>
          </span>
          <span>
            Sat: <strong>{current.sat}%</strong>
          </span>
          <button type="button" className="btn-link" onClick={resetCurrentZone}>
            Reset Wheel
          </button>
        </div>
      </div>

      {/* Luminance của vùng đang chọn */}
      <div className="slider-row">
        <div className="slider-label">
          <span>Luminance ({ZONE_LABELS.find((z) => z.id === activeZone)?.label})</span>
          <EditableValueBadge
            value={current.lum}
            min={-100}
            max={100}
            defaultValue={0}
            onChange={(v) => {
              onChange({
                ...value,
                [activeZone]: { ...current, lum: v },
              });
              onCommit();
            }}
          />
        </div>
        <input
          type="range"
          min={-100}
          max={100}
          value={current.lum}
          onDoubleClick={() => {
            onChange({
              ...value,
              [activeZone]: { ...current, lum: 0 },
            });
            onCommit();
          }}
          onPointerUp={onCommit}
          onChange={(e) =>
            onChange({
              ...value,
              [activeZone]: { ...current, lum: Number(e.target.value) },
            })
          }
        />
      </div>

      {/* Blending & Balance toàn cục */}
      <div className="slider-row">
        <div className="slider-label">
          <span>Blending</span>
          <EditableValueBadge
            value={value.blending}
            min={0}
            max={100}
            defaultValue={50}
            showPlusSign={false}
            onChange={(v) => {
              onChange({ ...value, blending: v });
              onCommit();
            }}
          />
        </div>
        <input
          type="range"
          min={0}
          max={100}
          value={value.blending}
          onDoubleClick={() => {
            onChange({ ...value, blending: 50 });
            onCommit();
          }}
          onPointerUp={onCommit}
          onChange={(e) => onChange({ ...value, blending: Number(e.target.value) })}
        />
      </div>

      <div className="slider-row">
        <div className="slider-label">
          <span>Balance</span>
          <EditableValueBadge
            value={value.balance}
            min={-100}
            max={100}
            defaultValue={0}
            onChange={(v) => {
              onChange({ ...value, balance: v });
              onCommit();
            }}
          />
        </div>
        <input
          type="range"
          min={-100}
          max={100}
          value={value.balance}
          onDoubleClick={() => {
            onChange({ ...value, balance: 0 });
            onCommit();
          }}
          onPointerUp={onCommit}
          onChange={(e) => onChange({ ...value, balance: Number(e.target.value) })}
        />
      </div>
    </div>
  );
};