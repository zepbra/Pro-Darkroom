import React, { useState } from 'react';
import { EditableValueBadge } from './EditableValueBadge';

export interface HslBandValue {
  hue: number;
  sat: number;
  lum: number;
}

export type HslColorKey =
  | 'red'
  | 'orange'
  | 'yellow'
  | 'green'
  | 'aqua'
  | 'blue'
  | 'purple'
  | 'magenta';

export type HslState = Record<HslColorKey, HslBandValue>;

export const HSL_BANDS: { key: HslColorKey; label: string; color: string }[] = [
  { key: 'red', label: 'Red', color: '#ef4444' },
  { key: 'orange', label: 'Orange', color: '#f97316' },
  { key: 'yellow', label: 'Yellow', color: '#eab308' },
  { key: 'green', label: 'Green', color: '#22c55e' },
  { key: 'aqua', label: 'Aqua', color: '#06b6d4' },
  { key: 'blue', label: 'Blue', color: '#3b82f6' },
  { key: 'purple', label: 'Purple', color: '#8b5cf6' },
  { key: 'magenta', label: 'Magenta', color: '#ec4899' },
];

export function createDefaultHsl(): HslState {
  return {
    red: { hue: 0, sat: 0, lum: 0 },
    orange: { hue: 0, sat: 0, lum: 0 },
    yellow: { hue: 0, sat: 0, lum: 0 },
    green: { hue: 0, sat: 0, lum: 0 },
    aqua: { hue: 0, sat: 0, lum: 0 },
    blue: { hue: 0, sat: 0, lum: 0 },
    purple: { hue: 0, sat: 0, lum: 0 },
    magenta: { hue: 0, sat: 0, lum: 0 },
  };
}

export function cloneHsl(hsl: HslState): HslState {
  const next = createDefaultHsl();
  for (const band of HSL_BANDS) {
    next[band.key] = { ...hsl[band.key] };
  }
  return next;
}

/** Chuyển HslState thành Float32Array[24] khớp thứ tự [hue_0..7, sat_0..7, lum_0..7] của Rust */
export function buildHslFloatArray(hsl: HslState): Float32Array {
  const arr = new Float32Array(24);
  HSL_BANDS.forEach((band, idx) => {
    const val = hsl[band.key];
    arr[idx] = val.hue;
    arr[8 + idx] = val.sat;
    arr[16 + idx] = val.lum;
  });
  return arr;
}

interface HslMixerProps {
  hsl: HslState;
  onChange: (next: HslState) => void;
  onCommit: () => void;
  resetBandLabel?: string;
}

export const HslMixer: React.FC<HslMixerProps> = ({
  hsl,
  onChange,
  onCommit,
  resetBandLabel = 'Reset Band',
}) => {
  const [selectedBand, setSelectedBand] = useState<HslColorKey>('red');
  const current = hsl[selectedBand];

  const updateChannel = (field: keyof HslBandValue, value: number) => {
    onChange({
      ...hsl,
      [selectedBand]: {
        ...current,
        [field]: value,
      },
    });
  };

  return (
    <div className="hsl-mixer-box">
      <div className="hsl-swatches-row">
        {HSL_BANDS.map((band) => {
          const bandData = hsl[band.key];
          const isModified =
            bandData.hue !== 0 || bandData.sat !== 0 || bandData.lum !== 0;
          return (
            <button
              key={band.key}
              type="button"
              title={band.label}
              className={`hsl-dot ${selectedBand === band.key ? 'active' : ''} ${
                isModified ? 'modified' : ''
              }`}
              style={{ backgroundColor: band.color }}
              onClick={() => setSelectedBand(band.key)}
            />
          );
        })}
      </div>

      <div className="hsl-band-header">
        <span className="hsl-band-name">
          {HSL_BANDS.find((b) => b.key === selectedBand)?.label}
        </span>
        <button
          type="button"
          className="btn-link"
          onClick={() => {
            onChange({
              ...hsl,
              [selectedBand]: { hue: 0, sat: 0, lum: 0 },
            });
            onCommit();
          }}
        >
          {resetBandLabel}
        </button>
      </div>

      {(
        [
          { key: 'hue', label: 'Hue' },
          { key: 'sat', label: 'Saturation' },
          { key: 'lum', label: 'Luminance' },
        ] as { key: keyof HslBandValue; label: string }[]
      ).map(({ key, label }) => (
        <div key={key} className="slider-row">
          <div className="slider-label">
            <span>{label}</span>
            <EditableValueBadge
              value={current[key]}
              min={-100}
              max={100}
              defaultValue={0}
              onChange={(v) => {
                updateChannel(key, v);
                onCommit();
              }}
            />
          </div>
          <input
            type="range"
            min={-100}
            max={100}
            value={current[key]}
            onDoubleClick={() => {
              updateChannel(key, 0);
              onCommit();
            }}
            onPointerUp={onCommit}
            onChange={(e) => updateChannel(key, Number(e.target.value))}
          />
        </div>
      ))}
    </div>
  );
};