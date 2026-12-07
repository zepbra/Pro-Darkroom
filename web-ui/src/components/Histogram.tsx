import { useEffect, useRef } from 'react';

interface HistogramProps {
  data: Uint32Array | null;
}

export function Histogram({ data }: HistogramProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Lưới quang học HUD (4 cột dọc + 3 hàng ngang)
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.12)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      const x = (w / 4) * i;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let j = 1; j < 3; j++) {
      const y = (h / 3) * j;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // Dấu chữ thập định vị tâm HUD
    const cx = w / 2;
    const cy = h / 2;
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.28)';
    ctx.beginPath();
    ctx.moveTo(cx - 5, cy);
    ctx.lineTo(cx + 5, cy);
    ctx.moveTo(cx, cy - 5);
    ctx.lineTo(cx, cy + 5);
    ctx.stroke();

    if (!data || data.length < 1024) {
      // Đường sóng chờ (standby baseline) khi chưa nạp ảnh
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(0, h - 10);
      ctx.lineTo(w, h - 10);
      ctx.stroke();
      ctx.setLineDash([]);
      return;
    }

    let maxVal = 1;
    for (let i = 2; i < 254; i++) {
      maxVal = Math.max(maxVal, data[i], data[256 + i], data[512 + i]);
    }

    const drawChannel = (
      offset: number,
      topColor: string,
      bottomColor: string,
      strokeStyle: string,
      glowColor: string
    ) => {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, topColor);
      grad.addColorStop(1, bottomColor);

      ctx.beginPath();
      ctx.moveTo(0, h);

      for (let i = 0; i < 256; i++) {
        const val = data[offset + i];
        const norm = Math.min(val / maxVal, 1);
        const x = (i / 255) * w;
        const y = h - norm * (h - 8);
        ctx.lineTo(x, y);
      }

      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();

      ctx.save();
      ctx.shadowColor = glowColor;
      ctx.shadowBlur = 6;
      ctx.strokeStyle = strokeStyle;
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.restore();
    };

    ctx.globalCompositeOperation = 'lighter';
    drawChannel(0, 'rgba(255, 69, 100, 0.48)', 'rgba(255, 69, 100, 0.04)', 'rgba(255, 92, 120, 0.95)', 'rgba(255, 69, 100, 0.6)');
    drawChannel(256, 'rgba(16, 231, 165, 0.45)', 'rgba(16, 231, 165, 0.04)', 'rgba(52, 245, 185, 0.95)', 'rgba(16, 231, 165, 0.55)');
    drawChannel(512, 'rgba(56, 189, 248, 0.50)', 'rgba(56, 189, 248, 0.05)', 'rgba(96, 210, 255, 0.98)', 'rgba(56, 189, 248, 0.65)');
    ctx.globalCompositeOperation = 'source-over';
  }, [data]);

  return (
    <div className="hud-scope-card">
      <div className="hud-scope-corners" />
      <div className="hud-scope-header">
        <span className="hud-scope-title">
          <span className="hud-pulse-dot" />
          OPTICAL SPECTRUM · RGB
        </span>
        <span className="hud-scope-range">0 ── 255</span>
      </div>
      <div className="hud-scope-viewport">
        <canvas
          ref={canvasRef}
          width={280}
          height={104}
          className="hud-scope-canvas"
        />
      </div>
      <div className="hud-scope-footer">
        <span>SHADOWS</span>
        <span>MIDTONES</span>
        <span>HIGHLIGHTS</span>
      </div>
    </div>
  );
}
