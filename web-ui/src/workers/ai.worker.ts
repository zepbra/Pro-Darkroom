/// <reference lib="webworker" />
import { AutoModel, AutoProcessor, env, RawImage } from '@huggingface/transformers';

// Cho phép tải model từ HuggingFace Hub và cache tự động trên trình duyệt
env.allowLocalModels = false;
env.useBrowserCache = true;

let model: any = null;
let processor: any = null;
const MODEL_ID = 'briaai/RMBG-1.4';

async function initModel() {
  if (model && processor) return;

  self.postMessage({ type: 'AI_STATUS', payload: { status: 'loading', progress: 0, message: 'Loading RMBG-1.4 AI model...' } });

  // Tự động chọn WebGPU nếu trình duyệt hỗ trợ, nếu không dùng Wasm
  const hasWebGPU = 'gpu' in navigator;

  model = await AutoModel.from_pretrained(MODEL_ID, {
    device: hasWebGPU ? 'webgpu' : 'wasm',
    progress_callback: (info: any) => {
      if (info.status === 'progress') {
        self.postMessage({
          type: 'AI_STATUS',
          payload: {
            status: 'loading',
            progress: Math.round(info.progress || 0),
            message: `Downloading AI weights (${Math.round(info.progress || 0)}%)...`,
          },
        });
      }
    },
  });

  processor = await AutoProcessor.from_pretrained(MODEL_ID);
  self.postMessage({ type: 'AI_STATUS', payload: { status: 'ready', progress: 100, message: 'AI ready' } });
}

self.onmessage = async (e: MessageEvent) => {
  const { type, payload } = e.data;

  if (type === 'PRELOAD') {
    try {
      await initModel();
    } catch (err: any) {
      self.postMessage({ type: 'AI_ERROR', payload: err?.message || 'AI initialization failed' });
    }
    return;
  }

  if (type === 'REMOVE_BG') {
    try {
      const startTime = performance.now();
      await initModel();

      self.postMessage({ type: 'AI_STATUS', payload: { status: 'processing', progress: 100, message: 'Segmenting subject...' } });

      const { pixels, width, height } = payload as { pixels: ArrayBuffer; width: number; height: number };
      const uint8Pixels = new Uint8ClampedArray(pixels);

      // Tạo đối tượng RawImage từ buffer RGBA
      const image = new RawImage(uint8Pixels, width, height, 4);

      // Tiền xử lý ảnh sang tensor 1024x1024
      const { pixel_values } = await processor(image);

      // Chạy suy luận mạng nơ-ron
      const { output } = await model({ input: pixel_values });

      // Đưa mask về đúng kích thước (width x height) gốc của ảnh
      const maskTensor = output[0].mul(255).to('uint8');
      const maskRawImage = await RawImage.fromTensor(maskTensor).resize(width, height);

      // Copy dữ liệu 1 kênh (Grayscale Alpha) vào Uint8Array để transfer zero-copy
      const alphaMask = new Uint8Array(maskRawImage.data);
      const inferenceTime = Math.round(performance.now() - startTime);

      self.postMessage(
        {
          type: 'MASK_DONE',
          payload: {
            mask: alphaMask.buffer,
            inferenceTime,
          },
        },
        [alphaMask.buffer]
      );
    } catch (err: any) {
      self.postMessage({ type: 'AI_ERROR', payload: err?.message || 'AI background removal failed' });
    }
  }
};
