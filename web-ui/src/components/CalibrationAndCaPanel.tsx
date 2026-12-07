import React, { useEffect, useRef, useState } from 'react';

export interface CalibrationState {
  redHue: number;
  redSat: number;
  greenHue: number;
  greenSat: number;
  blueHue: number;
  blueSat: number;
  defringePurple: number;
  defringeGreen: number;
}

export interface CalibrationAndCaPanelProps {
  onCommit?: () => void;
}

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

function normalizeCalibration(
  incoming: Partial<CalibrationState> | undefined,
  fallback: CalibrationState
): CalibrationState {
  return {
    redHue: incoming?.redHue ?? fallback.redHue,
    redSat: incoming?.redSat ?? fallback.redSat,
    greenHue: incoming?.greenHue ?? fallback.greenHue,
    greenSat: incoming?.greenSat ?? fallback.greenSat,
    blueHue: incoming?.blueHue ?? fallback.blueHue,
    blueSat: incoming?.blueSat ?? fallback.blueSat,
    defringePurple: incoming?.defringePurple ?? fallback.defringePurple,
    defringeGreen: incoming?.defringeGreen ?? fallback.defringeGreen,
  };
}

declare global {
  interface Window {
    __STUDIO_API__?: {
      getState?: () => Record<string, unknown>;
      applyPresetState?: (preset: Record<string, unknown>) => void;
      triggerRender?: () => void;
    };
  }
}

export const CalibrationAndCaPanel: React.FC<CalibrationAndCaPanelProps> = ({ onCommit }) => {
  const [cal, setCal] = useState<CalibrationState>(() => {
    const incoming = window.__STUDIO_API__?.getState?.()?.calibration as
      | Partial<CalibrationState>
      | undefined;
    return normalizeCalibration(incoming, DEFAULT_CALIBRATION);
  });
  const debounceTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const syncFromStudio = () => {
      const st = window.__STUDIO_API__?.getState?.();
      const incoming = st?.calibration as Partial<CalibrationState> | undefined;
      if (incoming) {
        setCal((prev) => normalizeCalibration(incoming, prev));
      }
    };
    window.addEventListener('studio-state-sync', syncFromStudio);
    return () => {
      window.removeEventListener('studio-state-sync', syncFromStudio);
      if (debounceTimerRef.current) {
        window.clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  const pushCalibrationToStudio = (next: CalibrationState, commitAfter = false) => {
    const api = window.__STUDIO_API__;
    if (!api?.applyPresetState) return;

    const currentState = api.getState?.() ?? {};
    const currentAdj = (currentState.adjustments as Record<string, unknown>) ?? {};

    api.applyPresetState({
      calibration: next,
      adjustments: {
        ...currentAdj,
        defringePurple: next.defringePurple,
        defringeGreen: next.defringeGreen,
      },
    });

    if (debounceTimerRef.current) {
      window.clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = window.setTimeout(() => {
      api.triggerRender?.();
      if (commitAfter) onCommit?.();
    }, 30);
  };

  const updateField = (key: keyof CalibrationState, value: number, commitAfter = false) => {
    setCal((prev) => {
      const next = { ...prev, [key]: value };
      pushCalibrationToStudio(next, commitAfter);
      return next;
    });
  };

  const resetAll = () => {
    setCal(DEFAULT_CALIBRATION);
    pushCalibrationToStudio(DEFAULT_CALIBRATION, true);
  };

  const renderSlider = (
    label: string,
    key: keyof CalibrationState,
    min: number,
    max: number,
    accentDot?: string
  ) => {
    const val = cal[key];
    return (
      <div className="cal-row" style={{ marginBottom: 8 }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            fontSize: 11,
            marginBottom: 3,
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            {accentDot && (
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  backgroundColor: accentDot,
                  display: 'inline-block',
                }}
              />
            )}
            {label}
          </span>
          <span
            onDoubleClick={() => updateField(key, 0, true)}
            title="Double-click để reset"
            style={{ cursor: 'pointer', opacity: 0.85, fontVariantNumeric: 'tabular-nums' }}
          >
            {val > 0 ? `+${val}` : val}
          </span>
        </div>
        <input
          type="range"
          min={min}
          max={max}
          step={1}
          value={val}
          onDoubleClick={() => updateField(key, 0, true)}
          onPointerUp={() => onCommit?.()}
          onChange={(e) => updateField(key, Number(e.target.value))}
          style={{ width: '100%' }}
        />
      </div>
    );
  };

  return (
    <div className="inspector-section calibration-ca-panel" style={{ padding: '10px 12px' }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 10,
        }}
      >
        <strong style={{ fontSize: 12, letterSpacing: 0.4 }}>
          CALIBRATION & CHROMATIC ABERRATION
        </strong>
        <button
          type="button"
          onClick={resetAll}
          style={{
            fontSize: 11,
            padding: '2px 8px',
            cursor: 'pointer',
            background: 'transparent',
            border: '1px solid currentColor',
            borderRadius: 4,
            opacity: 0.8,
          }}
        >
          Reset
        </button>
      </div>

      <div style={{ fontSize: 11, opacity: 0.7, marginBottom: 6 }}>
        Camera Primary (RGB)
      </div>
      {renderSlider('Red Primary Hue', 'redHue', -100, 100, '#ef4444')}
      {renderSlider('Red Primary Saturation', 'redSat', -100, 100, '#ef4444')}
      {renderSlider('Green Primary Hue', 'greenHue', -100, 100, '#22c55e')}
      {renderSlider('Green Primary Saturation', 'greenSat', -100, 100, '#22c55e')}
      {renderSlider('Blue Primary Hue', 'blueHue', -100, 100, '#3b82f6')}
      {renderSlider('Blue Primary Saturation', 'blueSat', -100, 100, '#3b82f6')}

      <div
        style={{
          fontSize: 11,
          opacity: 0.7,
          marginTop: 10,
          marginBottom: 6,
          borderTop: '1px solid rgba(148,163,184,0.2)',
          paddingTop: 8,
        }}
      >
        Defringe (Chromatic Aberration)
      </div>
      {renderSlider('Purple / Magenta Fringe', 'defringePurple', 0, 100, '#a855f7')}
      {renderSlider('Green Fringe', 'defringeGreen', 0, 100, '#10b981')}
    </div>
  );
};

export default CalibrationAndCaPanel;