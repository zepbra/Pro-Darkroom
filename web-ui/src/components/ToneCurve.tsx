import React, { useEffect, useRef, useState } from 'react';

export interface CurvePoint {
  x: number;
  y: number;
}

export type CurveChannel = 'rgb' | 'r' | 'g' | 'b';

export interface CurveState {
  rgb: CurvePoint[];
  r: CurvePoint[];
  g: CurvePoint[];
  b: CurvePoint[];
}

export const DEFAULT_CURVES: CurveState = {
  rgb: [{ x: 0, y: 0 }, { x: 255, y: 255 }],
  r: [{ x: 0, y: 0 }, { x: 255, y: 255 }],
  g: [{ x: 0, y: 0 }, { x: 255, y: 255 }],
  b: [{ x: 0, y: 0 }, { x: 255, y: 255 }],
};

export function evaluateCurve256(points: CurvePoint[]): Uint8Array {
  const pts = [...points].sort((a, b) => a.x - b.x);
  const lut = new Uint8Array(256);
  const n = pts.length;

  if (n === 0) {
    for (let i = 0; i < 256; i++) lut[i] = i;
    return lut;
  }

  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const dxs: number[] = [];
  const dys: number[] = [];
  const ms: number[] = [];

  for (let i = 0; i < n - 1; i++) {
    const dx = Math.max(1e-5, xs[i + 1] - xs[i]);
    const dy = ys[i + 1] - ys[i];
    dxs.push(dx);
    dys.push(dy);
    ms.push(dy / dx);
  }

  const c1s = [ms[0] || 0];
  for (let i = 0; i < dxs.length - 1; i++) {
    const m = ms[i];
    const mNext = ms[i + 1];
    if (m * mNext <= 0) {
      c1s.push(0);
    } else {
      const common = dxs[i] + dxs[i + 1];
      c1s.push((3 * common) / ((common + dxs[i + 1]) / m + (common + dxs[i]) / mNext));
    }
  }
  c1s.push(ms[ms.length - 1] || 0);

  for (let x = 0; x < 256; x++) {
    if (x <= xs[0]) {
      lut[x] = Math.round(Math.min(255, Math.max(0, ys[0])));
      continue;
    }
    if (x >= xs[n - 1]) {
      lut[x] = Math.round(Math.min(255, Math.max(0, ys[n - 1])));
      continue;
    }

    let i = 0;
    while (i < n - 2 && x > xs[i + 1]) i++;

    const h = dxs[i];
    const t = (x - xs[i]) / h;
    const t2 = t * t;
    const t3 = t2 * t;

    const h00 = 2 * t3 - 3 * t2 + 1;
    const h10 = t3 - 2 * t2 + t;
    const h01 = -2 * t3 + 3 * t2;
    const h11 = t3 - t2;

    const y = h00 * ys[i] + h10 * h * c1s[i] + h01 * ys[i + 1] + h11 * h * c1s[i + 1];
    lut[x] = Math.round(Math.min(255, Math.max(0, y)));
  }

  return lut;
}

export function buildFullCurveLut(curves: CurveState): Uint8Array {
  const out = new Uint8Array(1024);
  out.set(evaluateCurve256(curves.rgb), 0);
  out.set(evaluateCurve256(curves.r), 256);
  out.set(evaluateCurve256(curves.g), 512);
  out.set(evaluateCurve256(curves.b), 768);
  return out;
}

interface ToneCurveProps {
  curves: CurveState;
  onChange: (next: CurveState) => void;
  resetChannelLabel?: string;
}

const CHANNEL_COLORS: Record<CurveChannel, { stroke: string; glow: string; fill: string }> = {
  rgb: { stroke: '#38bdf8', glow: 'rgba(56, 189, 248, 0.65)', fill: 'rgba(56, 189, 248, 0.12)' },
  r: { stroke: '#fb7185', glow: 'rgba(251, 113, 133, 0.65)', fill: 'rgba(251, 113, 133, 0.12)' },
  g: { stroke: '#34d399', glow: 'rgba(52, 211, 153, 0.65)', fill: 'rgba(52, 211, 153, 0.12)' },
  b: { stroke: '#60a5fa', glow: 'rgba(96, 165, 250, 0.65)', fill: 'rgba(96, 165, 250, 0.12)' },
};

export const ToneCurve: React.FC<ToneCurveProps> = ({
  curves,
  onChange,
  resetChannelLabel = 'Reset Channel',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [channel, setChannel] = useState<CurveChannel>('rgb');
  const [dragIdx, setDragIdx] = useState<number | null>(null);

  const SIZE = 240;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, SIZE, SIZE);

    // Lưới tọa độ HUD
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.11)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      const pos = (SIZE / 4) * i;
      ctx.beginPath();
      ctx.moveTo(pos, 0);
      ctx.lineTo(pos, SIZE);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, pos);
      ctx.lineTo(SIZE, pos);
      ctx.stroke();
    }

    // Đường chéo tuyến tính tham chiếu
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(0, SIZE);
    ctx.lineTo(SIZE, 0);
    ctx.stroke();
    ctx.setLineDash([]);

    const lut = evaluateCurve256(curves[channel]);
    const palette = CHANNEL_COLORS[channel];

    // Vùng đổ bóng gradient dưới đường cong
    const areaGrad = ctx.createLinearGradient(0, 0, 0, SIZE);
    areaGrad.addColorStop(0, palette.fill);
    areaGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.beginPath();
    ctx.moveTo(0, SIZE);
    for (let x = 0; x < 256; x++) {
      const px = (x / 255) * SIZE;
      const py = SIZE - (lut[x] / 255) * SIZE;
      ctx.lineTo(px, py);
    }
    ctx.lineTo(SIZE, SIZE);
    ctx.closePath();
    ctx.fillStyle = areaGrad;
    ctx.fill();

    // Đường cong phát quang laser
    ctx.save();
    ctx.shadowColor = palette.glow;
    ctx.shadowBlur = 8;
    ctx.strokeStyle = palette.stroke;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (let x = 0; x < 256; x++) {
      const px = (x / 255) * SIZE;
      const py = SIZE - (lut[x] / 255) * SIZE;
      if (x === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.restore();

    // Các điểm điều khiển dạng vòng ngắm quang học
    curves[channel].forEach((pt, idx) => {
      const px = (pt.x / 255) * SIZE;
      const py = SIZE - (pt.y / 255) * SIZE;
      const isActive = idx === dragIdx;

      ctx.save();
      ctx.shadowColor = isActive ? 'rgba(250, 204, 21, 0.85)' : palette.glow;
      ctx.shadowBlur = isActive ? 10 : 6;
      ctx.fillStyle = isActive ? '#facc15' : '#070b14';
      ctx.strokeStyle = isActive ? '#fef08a' : palette.stroke;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px, py, isActive ? 5.5 : 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    });
  }, [curves, channel, dragIdx]);

  const getCoords = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.round(Math.min(255, Math.max(0, ((e.clientX - rect.left) / rect.width) * 255)));
    const y = Math.round(Math.min(255, Math.max(0, (1 - (e.clientY - rect.top) / rect.height) * 255)));
    return { x, y };
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const { x, y } = getCoords(e);
    const pts = curves[channel];

    const foundIdx = pts.findIndex((p) => Math.hypot(p.x - x, p.y - y) < 14);
    if (foundIdx !== -1) {
      setDragIdx(foundIdx);
      return;
    }

    const nextPts = [...pts, { x, y }].sort((a, b) => a.x - b.x);
    const newIdx = nextPts.findIndex((p) => p.x === x && p.y === y);
    onChange({ ...curves, [channel]: nextPts });
    setDragIdx(newIdx);
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (dragIdx === null) return;
    const { x, y } = getCoords(e);
    const pts = [...curves[channel]];
    const isFirst = dragIdx === 0;
    const isLast = dragIdx === pts.length - 1;

    const minX = isFirst ? 0 : pts[dragIdx - 1].x + 2;
    const maxX = isLast ? 255 : pts[dragIdx + 1].x - 2;
    pts[dragIdx] = {
      x: isFirst ? 0 : isLast ? 255 : Math.min(maxX, Math.max(minX, x)),
      y,
    };
    onChange({ ...curves, [channel]: pts });
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const { x, y } = getCoords(e);
    const pts = curves[channel];
    const foundIdx = pts.findIndex((p) => Math.hypot(p.x - x, p.y - y) < 14);
    if (foundIdx > 0 && foundIdx < pts.length - 1) {
      const nextPts = pts.filter((_, idx) => idx !== foundIdx);
      onChange({ ...curves, [channel]: nextPts });
    }
  };

  return (
    <div className="tone-curve-box">
      <div className="curve-channels">
        {(['rgb', 'r', 'g', 'b'] as CurveChannel[]).map((ch) => (
          <button
            key={ch}
            type="button"
            className={`curve-ch-btn ch-${ch} ${channel === ch ? 'active' : ''}`}
            onClick={() => setChannel(ch)}
          >
            {ch.toUpperCase()}
          </button>
        ))}
        <button
          type="button"
          className="btn-link"
          style={{ marginLeft: 'auto' }}
          onClick={() =>
            onChange({
              ...curves,
              [channel]: [{ x: 0, y: 0 }, { x: 255, y: 255 }],
            })
          }
        >
          {resetChannelLabel}
        </button>
      </div>

      <div className="hud-curve-frame">
        <canvas
          ref={canvasRef}
          width={SIZE}
          height={SIZE}
          className="tone-curve-canvas"
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={() => setDragIdx(null)}
          onMouseLeave={() => setDragIdx(null)}
          onDoubleClick={handleDoubleClick}
        />
      </div>
    </div>
  );
};
