import React, { useState, useRef } from 'react';
import { BUILTIN_LUTS } from '../utils/lutPresets';
import { buildFullCurveLut } from './ToneCurve';
import { buildHslFloatArray } from './HslMixer';

interface PresetFileSchema {
  version: string;
  name: string;
  createdAt: string;
  adjustments: Record<string, number>;
  hsl: any;
  curves: any;
  selectedLutId: string;
  lutIntensity: number;
  maskOptions?: any;
}

interface BatchItem {
  id: string;
  file: File;
  name: string;
  status: 'pending' | 'processing' | 'done' | 'error';
  outputUrl?: string;
  outputSize?: string;
}

export const BatchPresetPanel: React.FC<{ hasImage?: boolean }> = () => {
  const [presetName, setPresetName] = useState('Cinematic-Mood');
  const [statusMsg, setStatusMsg] = useState('');

  // Batch processing state
  const [isBatchOpen, setIsBatchOpen] = useState(false);
  const [batchFiles, setBatchFiles] = useState<BatchItem[]>([]);
  const [batchFormat, setBatchFormat] = useState<'image/jpeg' | 'image/png' | 'image/webp'>('image/jpeg');
  const [batchQuality, setBatchQuality] = useState(90);
  const [isRunningBatch, setIsRunningBatch] = useState(false);
  const [progress, setProgress] = useState({ current: 0, total: 0 });
  const abortRef = useRef(false);

  // 1. Xuất bộ thông số hiện tại thành file Preset .json
  const handleSavePresetJson = () => {
    const api = (window as any).__STUDIO_API__;
    if (!api) return;
    const state = api.getState();

    const payload: PresetFileSchema = {
      version: '2.0',
      name: presetName.trim() || 'Custom-Preset',
      createdAt: new Date().toISOString(),
      adjustments: state.adjustments,
      hsl: state.hsl,
      curves: state.curves,
      selectedLutId: state.selectedLutId,
      lutIntensity: state.lutIntensity,
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${payload.name.replace(/\s+/g, '_')}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusMsg(`✓ Saved "${payload.name}.json"`);
  };

  // 2. Nạp Preset .json từ máy vào Studio
  const handleLoadPresetJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const parsed = JSON.parse(ev.target?.result as string) as PresetFileSchema;
        const api = (window as any).__STUDIO_API__;
        if (api && parsed.adjustments) {
          api.applyPresetState(parsed);
          if (parsed.name) setPresetName(parsed.name);
          setStatusMsg(`✓ Applied: ${parsed.name || file.name}`);
        }
      } catch {
        setStatusMsg('✕ Invalid Preset JSON file');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  // 3. Chọn nhiều ảnh cho hàng đợi Batch
  const handleSelectBatchFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).filter((f) => f.type.startsWith('image/'));
    if (files.length === 0) return;

    const items: BatchItem[] = files.map((file, idx) => ({
      id: `${Date.now()}-${idx}`,
      file,
      name: file.name,
      status: 'pending',
    }));
    setBatchFiles((prev) => [...prev, ...items]);
    e.target.value = '';
  };

  // 4. Chạy Batch bằng chính pipeline Rust Wasm trên một Worker độc lập
  const handleRunBatch = async () => {
    const api = (window as any).__STUDIO_API__;
    if (!api || batchFiles.length === 0 || isRunningBatch) return;

    setIsRunningBatch(true);
    abortRef.current = false;
    setProgress({ current: 0, total: batchFiles.length });

    const currentState = api.getState();
    const curveLut = buildFullCurveLut(currentState.curves);
    const hslParams = buildHslFloatArray(currentState.hsl);
    const lutPreset = BUILTIN_LUTS.find((p) => p.id === currentState.selectedLutId);

    // Khởi tạo Worker chuyên dụng cho Batch để không làm gián đoạn ảnh đang mở
    const batchWorker = new Worker(new URL('../workers/image.worker.ts', import.meta.url), {
      type: 'module',
    });

    const waitForReady = () =>
      new Promise<void>((resolve) => {
        const handler = (e: MessageEvent) => {
          if (e.data?.type === 'READY') {
            batchWorker.removeEventListener('message', handler);
            resolve();
          }
        };
        batchWorker.addEventListener('message', handler);
      });

    await waitForReady();

    batchWorker.postMessage({
      type: 'SET_LUT',
      payload: { cubeText: lutPreset?.cubeText || null },
    });

    const ext = batchFormat === 'image/png' ? 'png' : batchFormat === 'image/webp' ? 'webp' : 'jpg';

    for (let i = 0; i < batchFiles.length; i++) {
      if (abortRef.current) break;
      const item = batchFiles[i];

      setBatchFiles((prev) =>
        prev.map((it) => (it.id === item.id ? { ...it, status: 'processing' } : it))
      );

      try {
        const bitmap = await createImageBitmap(item.file);
        const offscreen = document.createElement('canvas');
        offscreen.width = bitmap.width;
        offscreen.height = bitmap.height;
        const ctx = offscreen.getContext('2d')!;
        ctx.drawImage(bitmap, 0, 0);
        const imgData = ctx.getImageData(0, 0, bitmap.width, bitmap.height);
        bitmap.close();

        const renderedBuffer = await new Promise<ArrayBuffer>((resolve) => {
          const onDone = (e: MessageEvent) => {
            if (e.data?.type === 'RENDER_DONE') {
              batchWorker.removeEventListener('message', onDone);
              resolve(e.data.payload.pixels);
            }
          };
          batchWorker.addEventListener('message', onDone);

          const rawBuf = new Uint8ClampedArray(imgData.data).buffer;
          batchWorker.postMessage(
            {
              type: 'LOAD_IMAGE',
              payload: { pixels: rawBuf, width: offscreen.width, height: offscreen.height },
            },
            [rawBuf]
          );

          batchWorker.postMessage({
            type: 'PROCESS',
            payload: {
              adjustments: currentState.adjustments,
              hslParams,
              curveLut,
              lutIntensity: currentState.lutIntensity,
              maskOptions: { ...currentState.maskOptions, enabled: false },
              brushOptions: { ...currentState.brushOptions, enabled: false },
            },
          });
        });

        ctx.putImageData(
          new ImageData(new Uint8ClampedArray(renderedBuffer), offscreen.width, offscreen.height),
          0,
          0
        );

        const outBlob = await new Promise<Blob | null>((res) =>
          offscreen.toBlob(res, batchFormat, batchQuality / 100)
        );

        if (outBlob) {
          const outUrl = URL.createObjectURL(outBlob);
          const baseName = item.name.replace(/\.[^/.]+$/, '');
          const link = document.createElement('a');
          link.href = outUrl;
          link.download = `${baseName}-preset.${ext}`;
          link.click();

          setBatchFiles((prev) =>
            prev.map((it) =>
              it.id === item.id
                ? {
                    ...it,
                    status: 'done',
                    outputUrl: outUrl,
                    outputSize: `${(outBlob.size / 1024).toFixed(0)} KB`,
                  }
                : it
            )
          );
        }
      } catch {
        setBatchFiles((prev) =>
          prev.map((it) => (it.id === item.id ? { ...it, status: 'error' } : it))
        );
      }

      setProgress({ current: i + 1, total: batchFiles.length });
    }

    batchWorker.terminate();
    setIsRunningBatch(false);
  };

  return (
    <div className="panel-section">
      <div className="panel-header">
        <h3>Presets (.json) & Batch</h3>
        <button
          type="button"
          className="btn-link"
          onClick={() => setIsBatchOpen(true)}
        >
          ⚡ Batch & Presets
        </button>
      </div>

      <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
        <input
          type="text"
          className="text-input"
          value={presetName}
          onChange={(e) => setPresetName(e.target.value)}
          placeholder="Preset name..."
          style={{ flex: 1, height: 30, fontSize: 12 }}
        />
        <button
          type="button"
          className="btn-tool"
          onClick={handleSavePresetJson}
          title="Save current settings as a .json preset file"
        >
          💾 Save
        </button>
        <label className="btn-tool" style={{ cursor: 'pointer', display: 'flex', alignItems: 'center' }}>
          📂 Load
          <input type="file" accept=".json" onChange={handleLoadPresetJson} hidden />
        </label>
      </div>

      {statusMsg && (
        <div style={{ fontSize: 11, color: 'var(--accent)', marginBottom: 4 }}>
          {statusMsg}
        </div>
      )}

      {isBatchOpen && (
        <div className="modal-backdrop" onClick={() => !isRunningBatch && setIsBatchOpen(false)}>
          <div className="export-modal" style={{ maxWidth: 540 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>⚡ Rust Wasm Batch Processor</h3>
              <button
                type="button"
                className="modal-close"
                disabled={isRunningBatch}
                onClick={() => setIsBatchOpen(false)}
              >
                ✕
              </button>
            </div>

            <div className="modal-body">
              <p style={{ margin: 0, fontSize: 12.5, color: 'var(--text-secondary)' }}>
                Apply the current color recipe (Basic, HSL, Tone Curve, 3D LUT) to multiple images simultaneously using Rust Wasm.
              </p>

              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <label className="btn btn-primary" style={{ cursor: 'pointer' }}>
                  + Select Multiple Images
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    disabled={isRunningBatch}
                    onChange={handleSelectBatchFiles}
                    hidden
                  />
                </label>

                <select
                  className="header-select"
                  value={batchFormat}
                  disabled={isRunningBatch}
                  onChange={(e) => setBatchFormat(e.target.value as any)}
                >
                  <option value="image/jpeg">JPEG ({batchQuality}%)</option>
                  <option value="image/webp">WebP ({batchQuality}%)</option>
                  <option value="image/png">PNG (Lossless)</option>
                </select>

                {batchFormat !== 'image/png' && (
                  <input
                    type="number"
                    className="text-input"
                    style={{ width: 64, height: 32 }}
                    min={10}
                    max={100}
                    value={batchQuality}
                    disabled={isRunningBatch}
                    onChange={(e) => setBatchQuality(Number(e.target.value))}
                  />
                )}

                {batchFiles.length > 0 && !isRunningBatch && (
                  <button
                    type="button"
                    className="btn-link"
                    style={{ marginLeft: 'auto' }}
                    onClick={() => setBatchFiles([])}
                  >
                    Clear Queue
                  </button>
                )}
              </div>

              {batchFiles.length > 0 && (
                <div
                  style={{
                    maxHeight: 220,
                    overflowY: 'auto',
                    border: '1px solid var(--border-color)',
                    borderRadius: 6,
                    padding: 6,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                  }}
                >
                  {batchFiles.map((item) => (
                    <div
                      key={item.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: 12,
                        padding: '4px 8px',
                        borderRadius: 4,
                        background: 'var(--bg-secondary)',
                      }}
                    >
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 320 }}>
                        {item.name}
                      </span>
                      <span>
                        {item.status === 'pending' && '⏳ Pending'}
                        {item.status === 'processing' && '⚙️ Rendering...'}
                        {item.status === 'done' && `✅ Xong (${item.outputSize})`}
                        {item.status === 'error' && '❌ Error'}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {isRunningBatch && (
                <div style={{ fontSize: 12, fontWeight: 600 }}>
                  Processing: {progress.current} / {progress.total} images...
                </div>
              )}
            </div>

            <div className="modal-footer">
              {isRunningBatch ? (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    abortRef.current = true;
                  }}
                >
                  Stop
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setIsBatchOpen(false)}
                  >
                    Close
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={batchFiles.length === 0}
                    onClick={handleRunBatch}
                  >
                    ▶ Process & Export {batchFiles.length} Images
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
