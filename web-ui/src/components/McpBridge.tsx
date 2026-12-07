import React, { useEffect, useState } from 'react';

const MCP_WS_URL = 'ws://localhost:3333';

function capturePreviewBase64(maxEdge = 640): string | null {
  const canvas = document.querySelector('.main-canvas') as HTMLCanvasElement | null;
  if (!canvas || canvas.width === 0 || canvas.height === 0) return null;

  const scale = Math.min(1, maxEdge / Math.max(canvas.width, canvas.height));
  const w = Math.max(1, Math.round(canvas.width * scale));
  const h = Math.max(1, Math.round(canvas.height * scale));

  const tmp = document.createElement('canvas');
  tmp.width = w;
  tmp.height = h;
  const ctx = tmp.getContext('2d');
  if (!ctx) return null;

  ctx.drawImage(canvas, 0, 0, w, h);
  const dataUrl = tmp.toDataURL('image/jpeg', 0.8);
  return dataUrl.split(',')[1] || null;
}

function triggerCanvasDownload(
  format: 'jpeg' | 'png' | 'webp',
  quality: number,
  fileName: string
): { fileName: string; width: number; height: number } {
  const canvas = document.querySelector('.main-canvas') as HTMLCanvasElement | null;
  if (!canvas || canvas.width === 0 || canvas.height === 0) {
    throw new Error('No image is currently open in Studio.');
  }

  const offscreen = document.createElement('canvas');
  offscreen.width = canvas.width;
  offscreen.height = canvas.height;
  const ctx = offscreen.getContext('2d');
  if (!ctx) throw new Error('Failed to initialize 2D canvas.');

  if (format === 'jpeg') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, offscreen.width, offscreen.height);
  }
  ctx.drawImage(canvas, 0, 0);

  const ext = format === 'jpeg' ? 'jpg' : format;
  const finalName = `${fileName.trim() || 'mcp-edited-photo'}.${ext}`;
  const mime = `image/${format}`;
  const q = format === 'png' ? undefined : quality / 100;

  offscreen.toBlob(
    (blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = finalName;
      a.click();
      URL.revokeObjectURL(url);
    },
    mime,
    q
  );

  return { fileName: finalName, width: canvas.width, height: canvas.height };
}

export const McpBridge: React.FC = () => {
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let unmounted = false;

    const connect = () => {
      if (unmounted) return;
      try {
        ws = new WebSocket(MCP_WS_URL);

        ws.onopen = () => {
          if (!unmounted) setConnected(true);
        };

        ws.onmessage = (event) => {
          let req: { id?: string; command?: string; params?: any };
          try {
            req = JSON.parse(event.data);
          } catch {
            return;
          }

          const { id, command, params } = req;
          if (!id || !command) return;

          const sendReply = (payload: { result?: any; error?: string }) => {
            if (ws && ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ id, ...payload }));
            }
          };

          try {
            const api = (window as any).__STUDIO_API__;
            if (!api) {
              throw new Error('Studio API is not ready.');
            }

            if (command === 'GET_IMAGE_AND_STATE') {
              const state = api.getState?.() || {};
              const previewBase64 = capturePreviewBase64(640);
              sendReply({ result: { state, previewBase64 } });
            } else if (command === 'SET_COLOR_ADJUSTMENTS') {
              api.applyPresetState?.({
                ...(params?.adjustments ? { adjustments: params.adjustments } : {}),
                ...(params?.selectedLutId ? { selectedLutId: params.selectedLutId } : {}),
                ...(typeof params?.lutIntensity === 'number'
                  ? { lutIntensity: params.lutIntensity }
                  : {}),
              });
              api.triggerRender?.();
              sendReply({ result: { renderTime: 'Wasm triggered' } });
            } else if (command === 'EXPORT_IMAGE') {
              const info = triggerCanvasDownload(
                params?.format || 'jpeg',
                params?.quality ?? 92,
                params?.fileName || 'mcp-edited-photo'
              );
              sendReply({ result: info });
            } else {
              sendReply({ error: `Unsupported MCP command: ${command}` });
            }
          } catch (err: any) {
            sendReply({ error: err?.message || 'MCP execution error inside Studio' });
          }
        };

        ws.onclose = () => {
          if (!unmounted) {
            setConnected(false);
            reconnectTimer = window.setTimeout(connect, 3000);
          }
        };

        ws.onerror = () => {
          ws?.close();
        };
      } catch {
        if (!unmounted) {
          reconnectTimer = window.setTimeout(connect, 3000);
        }
      }
    };

    connect();

    return () => {
      unmounted = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, []);

  return (
    <span
      className="status-pill"
      title={
        connected
          ? 'MCP Server connected (ws://localhost:3333)'
          : 'Waiting for MCP Server (ws://localhost:3333)'
      }
      style={{ marginLeft: 8 }}
    >
      <i className={`dot ${connected ? 'green' : ''}`} style={!connected ? { opacity: 0.35 } : undefined} />
      MCP: <strong>{connected ? 'Connected' : 'Standby'}</strong>
    </span>
  );
};
