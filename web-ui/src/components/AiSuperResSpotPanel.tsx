import React, { useState } from 'react';
import initWasm, { spot_heal_and_denoise, resize_buffer_lanczos3 } from '../wasm/photo_engine';
import { EditableValueBadge } from './EditableValueBadge';

export const AiSuperResSpotPanel: React.FC<{ hasImage: boolean }> = ({ hasImage }) => {
  const [denoiseLevel, setDenoiseLevel] = useState(0);
  const [colorDenoiseLevel, setColorDenoiseLevel] = useState(0);
  const [isUpscaling, setIsUpscaling] = useState(false);
  const [statusText, setStatusText] = useState('');

  // Khử nhiễu độ sáng (Luma) + nhiễu màu (Chroma) trực tiếp bằng Rust Wasm
  const handleApplyDenoise = async () => {
    const api = (window as any).__STUDIO_API__;
    const orig = api?.getOriginalImage?.();
    if (!orig || (denoiseLevel <= 0 && colorDenoiseLevel <= 0)) return;

    await initWasm();
    const copy = new Uint8Array(orig.data);
    spot_heal_and_denoise(
      copy,
      orig.width,
      orig.height,
      denoiseLevel,
      colorDenoiseLevel,
      -1,
      -1,
      0
    );
    api.loadProcessedBuffer(copy.buffer, orig.width, orig.height);
    setStatusText(`✓ Denoised (Luma: ${denoiseLevel}, Chroma: ${colorDenoiseLevel})`);
  };

  // Nâng cấp độ phân giải 2x (Lanczos-3)
  const handleUpscale2x = async () => {
    const api = (window as any).__STUDIO_API__;
    const orig = api?.getOriginalImage?.();
    if (!orig || isUpscaling) return;

    if (orig.width * 2 > 8192 || orig.height * 2 > 8192) {
      setStatusText('⚠️ Image exceeds 8K limit (8192px)');
      return;
    }

    setIsUpscaling(true);
    setStatusText('⚙️ Upscaling 2x...');

    try {
      await initWasm();
      const dstW = orig.width * 2;
      const dstH = orig.height * 2;
      const upscaled = resize_buffer_lanczos3(
        new Uint8Array(orig.data),
        orig.width,
        orig.height,
        4,
        dstW,
        dstH
      );
      api.loadProcessedBuffer(upscaled.buffer, dstW, dstH);
      setStatusText(`✓ Upscaled to ${dstW} × ${dstH}px`);
    } catch {
      setStatusText('✕ Upscale failed');
    } finally {
      setIsUpscaling(false);
    }
  };

  const hasDenoiseChanges = denoiseLevel > 0 || colorDenoiseLevel > 0;

  return (
    <div className="panel-section">
      <div className="panel-header">
        <h3>✨ AI Upscale & Denoise</h3>
        <span className="panel-tag">Wasm Detail</span>
      </div>

      <button
        type="button"
        className="btn btn-ai"
        disabled={!hasImage || isUpscaling}
        onClick={handleUpscale2x}
        style={{ marginBottom: 10 }}
      >
        {isUpscaling ? 'Upscaling 2x...' : '🔍 2× Super Resolution (HD+)'}
      </button>

      <div className="slider-row">
        <div className="slider-label">
          <span>Luma Denoise</span>
          <EditableValueBadge
            value={denoiseLevel}
            min={0}
            max={100}
            defaultValue={0}
            showPlusSign={false}
            disabled={!hasImage}
            onChange={setDenoiseLevel}
          />
        </div>
        <input
          type="range"
          min={0}
          max={100}
          value={denoiseLevel}
          disabled={!hasImage}
          onDoubleClick={() => setDenoiseLevel(0)}
          onChange={(e) => setDenoiseLevel(Number(e.target.value))}
        />
      </div>

      <div className="slider-row">
        <div className="slider-label">
          <span>Color Denoise</span>
          <EditableValueBadge
            value={colorDenoiseLevel}
            min={0}
            max={100}
            defaultValue={0}
            showPlusSign={false}
            disabled={!hasImage}
            onChange={setColorDenoiseLevel}
          />
        </div>
        <input
          type="range"
          min={0}
          max={100}
          value={colorDenoiseLevel}
          disabled={!hasImage}
          onDoubleClick={() => setColorDenoiseLevel(0)}
          onChange={(e) => setColorDenoiseLevel(Number(e.target.value))}
        />
      </div>

      <button
        type="button"
        className="btn-tool full"
        disabled={!hasImage || !hasDenoiseChanges}
        onClick={handleApplyDenoise}
        style={{ marginTop: 6 }}
      >
        ✓ Apply Denoise
      </button>

      {statusText && (
        <div style={{ fontSize: 11, color: 'var(--accent-blue-text)', marginTop: 6 }}>
          {statusText}
        </div>
      )}
    </div>
  );
};
