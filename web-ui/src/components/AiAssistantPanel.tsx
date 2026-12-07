import React, { useState, useEffect } from 'react';

type AiProvider = 'gemini' | 'openai' | 'claude' | 'ollama';
type AssistantTab = 'byok' | 'mcp';
type McpClientType = 'claude' | 'cursor' | 'cline';

interface ProviderConfig {
  label: string;
  defaultModel: string;
  placeholder: string;
  needsKey: boolean;
}

const PROVIDERS: Record<AiProvider, ProviderConfig> = {
  gemini: {
    label: 'Google Gemini (Flash)',
    defaultModel: 'gemini-2.5-flash',
    placeholder: 'AIzaSy...',
    needsKey: true,
  },
  openai: {
    label: 'OpenAI (GPT-4o mini)',
    defaultModel: 'gpt-4o-mini',
    placeholder: 'sk-proj-...',
    needsKey: true,
  },
  claude: {
    label: 'Anthropic Claude (Sonnet)',
    defaultModel: 'claude-sonnet-4-20250514',
    placeholder: 'sk-ant-...',
    needsKey: true,
  },
  ollama: {
    label: 'Ollama Local (localhost:11434)',
    defaultModel: 'llava',
    placeholder: 'http://localhost:11434',
    needsKey: false,
  },
};

const QUICK_PROMPTS = [
  {
    label: '🎞️ Vintage Warm Film',
    text: 'Apply a warm vintage film look with subtle fade, softer highlights, and natural skin tones.',
  },
  {
    label: '🌃 Cyberpunk Neon',
    text: 'Boost contrast, shift white balance cooler, add teal shadows and magenta-pink highlights.',
  },
  {
    label: '☀️ Clean Portrait',
    text: 'Gently brighten overall exposure, recover shadow detail, add subtle vibrance, and keep skin glowing naturally.',
  },
  {
    label: '🎬 Cinematic Moody',
    text: 'Create a moody cinematic color grade with muted saturation, crisp clarity, and a subtle vignette.',
  },
];

const SYSTEM_PROMPT = `You are a professional colorist and Lightroom photo retoucher inside "Rust + Wasm AI Photo Studio".
Analyze the attached preview photo and the user's editing request, then return ONLY a valid JSON object (no markdown fences, no commentary) matching this exact schema:

{
  "summary": "Short English explanation of the edits applied",
  "adjustments": {
    "temperature": number (-100 to 100),
    "tint": number (-100 to 100),
    "exposure": number (-100 to 100),
    "contrast": number (-100 to 100),
    "highlights": number (-100 to 100),
    "shadows": number (-100 to 100),
    "whites": number (-100 to 100),
    "blacks": number (-100 to 100),
    "vibrance": number (-100 to 100),
    "saturation": number (-100 to 100),
    "clarity": number (-100 to 100),
    "dehaze": number (-100 to 100),
    "sharpen": number (0 to 100),
    "vignette": number (-100 to 100),
    "fade": number (0 to 100),
    "grain": number (0 to 100)
  },
  "selectedLutId": "none" | "cinematic" | "film" | "moody" | "teal_orange",
  "lutIntensity": number (0 to 100)
}

Rules:
- Only include fields in "adjustments" that need to change from 0 (or adjust relative to current state).
- Keep edits tasteful, realistic, and well-balanced (avoid clipping highlights or crushing blacks unless requested).
- Output raw JSON only.`;

const STANDALONE_MCP_SERVER_JS = `import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { WebSocketServer } from 'ws';
import { z } from 'zod';

const WS_PORT = 3333;
const wss = new WebSocketServer({ port: WS_PORT });
let activeClient = null;
const pendingRequests = new Map();
let reqCounter = 1;

wss.on('connection', (ws) => {
  activeClient = ws;
  console.error(\`[MCP Bridge] Studio connected on ws://localhost:\${WS_PORT}\`);
  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(raw.toString());
      if (msg.id && pendingRequests.has(msg.id)) {
        const { resolve, reject, timer } = pendingRequests.get(msg.id);
        clearTimeout(timer);
        pendingRequests.delete(msg.id);
        msg.error ? reject(new Error(msg.error)) : resolve(msg.result);
      }
    } catch {}
  });
  ws.on('close', () => {
    if (activeClient === ws) activeClient = null;
  });
});

function callStudio(command, params = {}, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    if (!activeClient || activeClient.readyState !== 1) {
      reject(new Error('Pro Darkroom Studio is not open or not connected on ws://localhost:3333.'));
      return;
    }
    const id = \`mcp_\${reqCounter++}\`;
    const timer = setTimeout(() => {
      pendingRequests.delete(id);
      reject(new Error(\`Command "\${command}" timed out.\`));
    }, timeoutMs);
    pendingRequests.set(id, { resolve, reject, timer });
    activeClient.send(JSON.stringify({ id, command, params }));
  });
}

const server = new McpServer({ name: 'rust-wasm-photo-studio', version: '2.9.0' });

server.tool(
  'get_current_image_and_state',
  'Get current color grading parameters along with a JPEG base64 preview image from Studio.',
  {},
  async () => {
    const res = await callStudio('GET_IMAGE_AND_STATE');
    const content = [{ type: 'text', text: JSON.stringify(res.state, null, 2) }];
    if (res.previewBase64) {
      content.push({ type: 'image', data: res.previewBase64, mimeType: 'image/jpeg' });
    }
    return { content };
  }
);

server.tool(
  'set_color_adjustments',
  'Apply color, tone, film effect, or 3D LUT adjustments to the active image in Studio.',
  {
    adjustments: z.object({
      temperature: z.number().min(-100).max(100).optional(),
      tint: z.number().min(-100).max(100).optional(),
      exposure: z.number().min(-100).max(100).optional(),
      contrast: z.number().min(-100).max(100).optional(),
      highlights: z.number().min(-100).max(100).optional(),
      shadows: z.number().min(-100).max(100).optional(),
      whites: z.number().min(-100).max(100).optional(),
      blacks: z.number().min(-100).max(100).optional(),
      vibrance: z.number().min(-100).max(100).optional(),
      saturation: z.number().min(-100).max(100).optional(),
      clarity: z.number().min(-100).max(100).optional(),
      dehaze: z.number().min(-100).max(100).optional(),
      sharpen: z.number().min(0).max(100).optional(),
      vignette: z.number().min(-100).max(100).optional(),
      fade: z.number().min(0).max(100).optional(),
      grain: z.number().min(0).max(100).optional(),
    }).optional(),
    selectedLutId: z.enum(['none', 'cinematic', 'film', 'moody', 'teal_orange']).optional(),
    lutIntensity: z.number().min(0).max(100).optional(),
  },
  async (params) => {
    const res = await callStudio('SET_COLOR_ADJUSTMENTS', params);
    return { content: [{ type: 'text', text: \`Adjustments applied: \${res.renderTime ?? 'OK'}\` }] };
  }
);

server.tool(
  'export_edited_image',
  'Export the edited image to a downloadable file from Studio.',
  {
    format: z.enum(['jpeg', 'png', 'webp']).default('jpeg'),
    quality: z.number().min(10).max(100).default(92),
    fileName: z.string().default('mcp-edited-photo'),
  },
  async (params) => {
    const res = await callStudio('EXPORT_IMAGE', params);
    return { content: [{ type: 'text', text: \`Exported image: \${res.fileName} (\${res.width}x\${res.height}px)\` }] };
  }
);

await server.connect(new StdioServerTransport());
`;

const MCP_CLIENT_GUIDES: Record<
  McpClientType,
  { name: string; configPathWin: string; configPathMac: string }
> = {
  claude: {
    name: 'Claude Desktop',
    configPathWin: '%APPDATA%\\Claude\\claude_desktop_config.json',
    configPathMac: '~/Library/Application Support/Claude/claude_desktop_config.json',
  },
  cursor: {
    name: 'Cursor IDE',
    configPathWin: '~/.cursor/mcp.json (or .cursor/mcp.json in project)',
    configPathMac: '~/.cursor/mcp.json',
  },
  cline: {
    name: 'Cline / Windsurf',
    configPathWin: 'Cline MCP Settings -> cline_mcp_settings.json',
    configPathMac: '~/.codeium/windsurf/mcp_config.json',
  },
};

function capturePreviewBase64(maxEdge = 512): string | null {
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
  const dataUrl = tmp.toDataURL('image/jpeg', 0.78);
  return dataUrl.split(',')[1] || null;
}

function extractJsonObject(raw: string): any {
  const cleaned = raw
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1) {
    throw new Error('AI did not return a valid JSON object.');
  }
  return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
}

export const AiAssistantPanel: React.FC<{ hasImage: boolean }> = ({ hasImage }) => {
  const [activeMode, setActiveMode] = useState<AssistantTab>('byok');
  const [provider, setProvider] = useState<AiProvider>(
    () => (localStorage.getItem('studio_ai_provider') as AiProvider) || 'gemini'
  );
  const [apiKey, setApiKey] = useState<string>(
    () => localStorage.getItem(`studio_ai_key_${provider}`) || ''
  );
  const [modelName, setModelName] = useState<string>(
    () => localStorage.getItem(`studio_ai_model_${provider}`) || PROVIDERS[provider].defaultModel
  );
  const [ollamaUrl, setOllamaUrl] = useState<string>(
    () => localStorage.getItem('studio_ollama_url') || 'http://localhost:11434'
  );
  const [showSettings, setShowSettings] = useState<boolean>(false);
  const [prompt, setPrompt] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // MCP Tab State
  const [mcpClient, setMcpClient] = useState<McpClientType>('claude');
  const [serverFolderPath, setServerFolderPath] = useState<string>(
    'C:\\mcp-photo-studio\\server.js'
  );
  const [showJsCode, setShowJsCode] = useState<boolean>(false);
  const [copyNote, setCopyNote] = useState<string>('');

  useEffect(() => {
    localStorage.setItem('studio_ai_provider', provider);
    setApiKey(localStorage.getItem(`studio_ai_key_${provider}`) || '');
    setModelName(
      localStorage.getItem(`studio_ai_model_${provider}`) || PROVIDERS[provider].defaultModel
    );
  }, [provider]);

  const handleSaveKey = (val: string) => {
    setApiKey(val);
    localStorage.setItem(`studio_ai_key_${provider}`, val);
  };

  const handleSaveModel = (val: string) => {
    setModelName(val);
    localStorage.setItem(`studio_ai_model_${provider}`, val);
  };

  const callAiModel = async (userPrompt: string, base64Jpeg: string | null, currentState: any) => {
    const contextText = `Current studio state:\n${JSON.stringify({
      adjustments: currentState?.adjustments,
      selectedLutId: currentState?.selectedLutId,
      lutIntensity: currentState?.lutIntensity,
    })}\n\nUser request: ${userPrompt}`;

    if (provider === 'gemini') {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        modelName.trim()
      )}:generateContent?key=${encodeURIComponent(apiKey.trim())}`;

      const parts: any[] = [{ text: `${SYSTEM_PROMPT}\n\n${contextText}` }];
      if (base64Jpeg) {
        parts.push({ inline_data: { mime_type: 'image/jpeg', data: base64Jpeg } });
      }

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: {
            temperature: 0.35,
            responseMimeType: 'application/json',
          },
        }),
      });
      if (!res.ok) {
        const err = await res.text();
        throw new Error(`Gemini API (${res.status}): ${err.slice(0, 140)}`);
      }
      const data = await res.json();
      return data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    }

    if (provider === 'openai') {
      const content: any[] = [{ type: 'text', text: contextText }];
      if (base64Jpeg) {
        content.push({
          type: 'image_url',
          image_url: { url: `data:image/jpeg;base64,${base64Jpeg}` },
        });
      }

      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey.trim()}`,
        },
        body: JSON.stringify({
          model: modelName.trim(),
          temperature: 0.35,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: SYSTEM_PROMPT },
            { role: 'user', content },
          ],
        }),
      });
      if (!res.ok) {
        const err = await res.text();
        throw new Error(`OpenAI API (${res.status}): ${err.slice(0, 140)}`);
      }
      const data = await res.json();
      return data?.choices?.[0]?.message?.content || '';
    }

    if (provider === 'claude') {
      const content: any[] = [];
      if (base64Jpeg) {
        content.push({
          type: 'image',
          source: { type: 'base64', media_type: 'image/jpeg', data: base64Jpeg },
        });
      }
      content.push({ type: 'text', text: contextText });

      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey.trim(),
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        body: JSON.stringify({
          model: modelName.trim(),
          max_tokens: 1024,
          temperature: 0.35,
          system: SYSTEM_PROMPT,
          messages: [{ role: 'user', content }],
        }),
      });
      if (!res.ok) {
        const err = await res.text();
        throw new Error(`Claude API (${res.status}): ${err.slice(0, 140)}`);
      }
      const data = await res.json();
      return data?.content?.[0]?.text || '';
    }

    // Ollama Local
    const baseUrl = ollamaUrl.replace(/\/+$/, '');
    const res = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: modelName.trim(),
        stream: false,
        format: 'json',
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          {
            role: 'user',
            content: contextText,
            ...(base64Jpeg ? { images: [base64Jpeg] } : {}),
          },
        ],
      }),
    });
    if (!res.ok) {
      throw new Error(`Ollama (${res.status}): Unable to connect to ${baseUrl}`);
    }
    const data = await res.json();
    return data?.message?.content || '';
  };

  const handleRunAiEdit = async (customPrompt?: string) => {
    const finalPrompt = (customPrompt ?? prompt).trim();
    if (!finalPrompt || !hasImage || isLoading) return;

    if (PROVIDERS[provider].needsKey && !apiKey.trim()) {
      setShowSettings(true);
      setFeedback({ type: 'err', text: `Please enter an API Key for ${PROVIDERS[provider].label}.` });
      return;
    }

    const api = (window as any).__STUDIO_API__;
    if (!api) return;

    setIsLoading(true);
    setFeedback(null);

    try {
      const currentState = api.getState?.();
      const previewB64 = capturePreviewBase64(512);
      const rawReply = await callAiModel(finalPrompt, previewB64, currentState);
      const parsed = extractJsonObject(rawReply);

      api.applyPresetState?.({
        adjustments: parsed.adjustments || {},
        ...(parsed.selectedLutId ? { selectedLutId: parsed.selectedLutId } : {}),
        ...(typeof parsed.lutIntensity === 'number' ? { lutIntensity: parsed.lutIntensity } : {}),
      });
      api.triggerRender?.();

      setFeedback({
        type: 'ok',
        text: `✓ ${parsed.summary || 'AI color adjustments applied.'}`,
      });
    } catch (err: any) {
      setFeedback({
        type: 'err',
        text: `✕ ${err?.message || 'AI Assistant connection error'}`,
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleDownloadServerJs = () => {
    const blob = new Blob([STANDALONE_MCP_SERVER_JS], { type: 'application/javascript' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'server.js';
    a.click();
    URL.revokeObjectURL(url);
    setCopyNote('✓ Downloaded server.js! Save it to your local MCP folder.');
  };

  const handleCopyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopyNote(`✓ Copied ${label}`);
      setTimeout(() => setCopyNote(''), 3000);
    } catch {
      setCopyNote('✕ Copy failed — please select and press Ctrl+C manually.');
    }
  };

  const generatedMcpConfigJson = JSON.stringify(
    {
      mcpServers: {
        'rust-wasm-photo-studio': {
          command: 'node',
          args: [serverFolderPath.trim() || 'C:\\mcp-photo-studio\\server.js'],
        },
      },
    },
    null,
    2
  );

  return (
    <div className="panel-section">
      <div className="panel-header">
        <h3>🤖 AI Assistant</h3>
        <div className="bg-mode-buttons">
          <button
            type="button"
            className={`btn-chip ${activeMode === 'byok' ? 'active' : ''}`}
            onClick={() => setActiveMode('byok')}
          >
            🔑 API Key
          </button>
          <button
            type="button"
            className={`btn-chip ${activeMode === 'mcp' ? 'active' : ''}`}
            onClick={() => setActiveMode('mcp')}
          >
            🔌 MCP
          </button>
        </div>
      </div>

      {/* OPTION 1: BRING YOUR OWN KEY (BYOK) */}
      {activeMode === 'byok' && (
        <>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 6,
            }}
          >
            <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
              {PROVIDERS[provider].label}
            </span>
            <button
              type="button"
              className="btn-link"
              onClick={() => setShowSettings((prev) => !prev)}
            >
              {showSettings ? 'Hide Settings' : '⚙️ Model / Key'}
            </button>
          </div>

          {showSettings && (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                padding: 8,
                marginBottom: 8,
                borderRadius: 6,
                background: 'var(--bg-surface-2, rgba(255,255,255,0.04))',
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              }}
            >
              <select
                className="lut-select"
                value={provider}
                onChange={(e) => setProvider(e.target.value as AiProvider)}
              >
                {(Object.keys(PROVIDERS) as AiProvider[]).map((k) => (
                  <option key={k} value={k}>
                    {PROVIDERS[k].label}
                  </option>
                ))}
              </select>

              {PROVIDERS[provider].needsKey ? (
                <input
                  type="password"
                  className="text-input"
                  placeholder={PROVIDERS[provider].placeholder}
                  value={apiKey}
                  onChange={(e) => handleSaveKey(e.target.value)}
                />
              ) : (
                <input
                  type="text"
                  className="text-input"
                  placeholder="http://localhost:11434"
                  value={ollamaUrl}
                  onChange={(e) => {
                    setOllamaUrl(e.target.value);
                    localStorage.setItem('studio_ollama_url', e.target.value);
                  }}
                />
              )}

              <input
                type="text"
                className="text-input"
                placeholder="Model ID"
                value={modelName}
                onChange={(e) => handleSaveModel(e.target.value)}
              />
              <span style={{ fontSize: 10, color: 'var(--text-muted, #888)' }}>
                API keys are stored 100% locally in your browser (localStorage).
              </span>
            </div>
          )}

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 6 }}>
            {QUICK_PROMPTS.map((qp) => (
              <button
                key={qp.label}
                type="button"
                className="btn-chip"
                disabled={!hasImage || isLoading}
                onClick={() => {
                  setPrompt(qp.text);
                  handleRunAiEdit(qp.text);
                }}
              >
                {qp.label}
              </button>
            ))}
          </div>

          <textarea
            rows={2}
            className="text-input"
            style={{ width: '100%', resize: 'vertical', fontFamily: 'inherit', marginBottom: 6 }}
            placeholder="Describe your desired look in any language (e.g., warm golden hour film, softer highlights)..."
            value={prompt}
            disabled={!hasImage || isLoading}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleRunAiEdit();
              }
            }}
          />

          <button
            type="button"
            className="btn btn-ai"
            disabled={!hasImage || isLoading || !prompt.trim()}
            onClick={() => handleRunAiEdit()}
          >
            {isLoading ? '✨ Analyzing image...' : '✨ Apply AI Edit'}
          </button>

          {feedback && (
            <div
              style={{
                fontSize: 11,
                marginTop: 6,
                lineHeight: 1.4,
                color: feedback.type === 'ok' ? 'var(--accent-blue-text)' : '#f87171',
              }}
            >
              {feedback.text}
            </div>
          )}
        </>
      )}

      {/* OPTION 2: LOCAL MCP SERVER SETUP */}
      {activeMode === 'mcp' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 11.5 }}>
          <div
            style={{
              padding: 8,
              borderRadius: 6,
              background: 'var(--bg-surface-2, rgba(255,255,255,0.04))',
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              lineHeight: 1.45,
            }}
          >
            <strong>Step 1 — Save bridge script <code>server.js</code>:</strong>
            <p style={{ margin: '4px 0 6px', color: 'var(--text-secondary)' }}>
              Create any folder on your machine (e.g., <code>C:\mcp-photo-studio</code>), save{' '}
              <code>server.js</code> inside it, and run in Terminal:
            </p>
            <code
              style={{
                display: 'block',
                padding: '5px 7px',
                borderRadius: 4,
                background: 'rgba(0,0,0,0.35)',
                fontSize: 10.5,
                marginBottom: 6,
                userSelect: 'all',
              }}
            >
              npm init -y && npm pkg set type=module && npm i @modelcontextprotocol/sdk ws zod
            </code>

            <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn-tool"
                style={{ flex: 1 }}
                onClick={handleDownloadServerJs}
              >
                ⬇ Download server.js
              </button>
              <button
                type="button"
                className="btn-tool"
                style={{ flex: 1 }}
                onClick={() => handleCopyText(STANDALONE_MCP_SERVER_JS, 'server.js code')}
              >
                📋 Copy JS
              </button>
              <button
                type="button"
                className="btn-chip"
                onClick={() => setShowJsCode((prev) => !prev)}
              >
                {showJsCode ? 'Hide JS' : 'View JS'}
              </button>
            </div>

            {showJsCode && (
              <pre
                style={{
                  marginTop: 6,
                  maxHeight: 150,
                  overflow: 'auto',
                  padding: 6,
                  borderRadius: 4,
                  background: 'rgba(0,0,0,0.45)',
                  fontSize: 10,
                  lineHeight: 1.35,
                }}
              >
                {STANDALONE_MCP_SERVER_JS}
              </pre>
            )}
          </div>

          <div
            style={{
              padding: 8,
              borderRadius: 6,
              background: 'var(--bg-surface-2, rgba(255,255,255,0.04))',
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              lineHeight: 1.45,
            }}
          >
            <strong>Step 2 — Paste config into your AI Client:</strong>

            <div className="bg-mode-buttons" style={{ marginTop: 6, marginBottom: 6 }}>
              {(['claude', 'cursor', 'cline'] as McpClientType[]).map((c) => (
                <button
                  key={c}
                  type="button"
                  className={`btn-chip ${mcpClient === c ? 'active' : ''}`}
                  onClick={() => setMcpClient(c)}
                >
                  {MCP_CLIENT_GUIDES[c].name}
                </button>
              ))}
            </div>

            <div style={{ fontSize: 10.5, color: 'var(--text-secondary)', marginBottom: 6 }}>
              <div>
                <strong>Windows:</strong> <code>{MCP_CLIENT_GUIDES[mcpClient].configPathWin}</code>
              </div>
              <div>
                <strong>macOS:</strong> <code>{MCP_CLIENT_GUIDES[mcpClient].configPathMac}</code>
              </div>
            </div>

            <label style={{ display: 'block', fontSize: 10.5, marginBottom: 3 }}>
              Path where you saved <code>server.js</code>:
            </label>
            <input
              type="text"
              className="text-input"
              style={{ marginBottom: 6, fontSize: 11 }}
              value={serverFolderPath}
              onChange={(e) => setServerFolderPath(e.target.value)}
            />

            <pre
              style={{
                margin: 0,
                padding: 6,
                borderRadius: 4,
                background: 'rgba(0,0,0,0.45)',
                fontSize: 10,
                overflowX: 'auto',
              }}
            >
              {generatedMcpConfigJson}
            </pre>

            <button
              type="button"
              className="btn btn-ai"
              style={{ marginTop: 6 }}
              onClick={() => handleCopyText(generatedMcpConfigJson, 'MCP JSON config')}
            >
              📋 Copy MCP Config JSON
            </button>
          </div>

          {copyNote && (
            <div style={{ fontSize: 11, color: 'var(--accent-blue-text)' }}>{copyNote}</div>
          )}
        </div>
      )}
    </div>
  );
};