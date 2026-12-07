export interface AutoToneResult {
  temperature: number;
  tint: number;
  exposure: number;
  contrast: number;
  highlights: number;
  shadows: number;
  whites: number;
  blacks: number;
  vibrance: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Phân tích pixel RGBA của ảnh gốc (lấy mẫu tối đa ~90.000 điểm để chạy < 3ms)
 * và trả về bộ thông số Auto White Balance + Auto Tone.
 */
export function computeAutoTone(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): AutoToneResult {
  const totalPixels = width * height;
  if (totalPixels <= 0) {
    return {
      temperature: 0,
      tint: 0,
      exposure: 0,
      contrast: 0,
      highlights: 0,
      shadows: 0,
      whites: 0,
      blacks: 0,
      vibrance: 0,
    };
  }

  // Lấy mẫu đều để đảm bảo tốc độ tức thì kể cả ảnh 24MP
  const step = Math.max(1, Math.floor(Math.sqrt(totalPixels / 90000)));
  const lumaHist = new Uint32Array(256);

  let sampleCount = 0;
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let sumSat = 0;

  for (let y = 0; y < height; y += step) {
    const rowOffset = y * width * 4;
    for (let x = 0; x < width; x += step) {
      const i = rowOffset + x * 4;
      const a = rgba[i + 3];
      if (a < 16) continue;

      const r = rgba[i];
      const g = rgba[i + 1];
      const b = rgba[i + 2];

      const luma = Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b);
      lumaHist[clamp(luma, 0, 255)]++;

      // Bỏ qua vùng cháy sáng hoặc tối đen khi tính cân bằng trắng
      if (luma > 18 && luma < 240) {
        sumR += r;
        sumG += g;
        sumB += b;
      }

      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      if (maxC > 0) {
        sumSat += (maxC - minC) / maxC;
      }

      sampleCount++;
    }
  }

  if (sampleCount === 0) {
    return {
      temperature: 0,
      tint: 0,
      exposure: 0,
      contrast: 0,
      highlights: 0,
      shadows: 0,
      whites: 0,
      blacks: 0,
      vibrance: 0,
    };
  }

  // 1. Tính các mốc phân vị (Percentile) của độ sáng
  const findPercentile = (p: number): number => {
    const target = sampleCount * p;
    let acc = 0;
    for (let i = 0; i < 256; i++) {
      acc += lumaHist[i];
      if (acc >= target) return i;
    }
    return 255;
  };

  const p01 = findPercentile(0.01); // Điểm đen thực tế
  const p15 = findPercentile(0.15); // Vùng tối (Shadows)
  const p50 = findPercentile(0.5);  // Trung vị (Midtones)
  const p85 = findPercentile(0.85); // Vùng sáng (Highlights)
  const p99 = findPercentile(0.99); // Điểm trắng thực tế

  // 2. Exposure: đưa trung vị về quanh mức cân bằng ~124
  const midDiff = 124 - p50;
  const exposure = Math.round(clamp((midDiff / 128) * 58, -45, 45));

  // 3. Contrast & Dynamic Range: mở rộng dải tương phản nếu ảnh bị xám/phẳng
  const dynamicSpan = p99 - p01;
  const contrast =
    dynamicSpan < 195
      ? Math.round(clamp(((195 - dynamicSpan) / 195) * 34, 4, 28))
      : dynamicSpan > 246
      ? -8
      : 6;

  // 4. Highlights & Whites: cứu chi tiết vùng cháy hoặc kéo trắng tới ngưỡng sạch
  const highlights =
    p85 > 215
      ? Math.round(clamp(-((p85 - 215) / 40) * 55, -55, -8))
      : p85 < 175
      ? Math.round(clamp(((175 - p85) / 60) * 25, 0, 22))
      : -6;

  const whites =
    p99 < 242
      ? Math.round(clamp(((245 - p99) / 50) * 36, 4, 32))
      : p99 > 253
      ? -12
      : 0;

  // 5. Shadows & Blacks: nhấc vùng tối bết và neo điểm đen
  const shadows =
    p15 < 48
      ? Math.round(clamp(((52 - p15) / 52) * 48, 8, 45))
      : p15 > 95
      ? -12
      : 8;

  const blacks =
    p01 > 16
      ? Math.round(clamp(-((p01 - 12) / 45) * 34, -32, -4))
      : p01 < 3
      ? 10
      : 0;

  // 6. Auto White Balance (Gray-World nhẹ 45% để giữ không khí tự nhiên của ảnh)
  const avgGray = (sumR + sumG + sumB) / 3 || 1;
  const rBias = (sumR - avgGray) / avgGray; // dương = ám đỏ/vàng
  const bBias = (sumB - avgGray) / avgGray; // dương = ám xanh dương
  const gBias = (sumG - avgGray) / avgGray; // dương = ám xanh lá

  const temperature = Math.round(clamp((bBias - rBias) * 42, -28, 28));
  const tint = Math.round(clamp(-gBias * 48, -22, 22));

  // 7. Vibrance: tăng nhẹ độ tươi nếu ảnh hơi nhạt màu
  const avgSat = sumSat / sampleCount;
  const vibrance =
    avgSat < 0.28
      ? Math.round(clamp(((0.32 - avgSat) / 0.32) * 26, 6, 22))
      : avgSat > 0.58
      ? 0
      : 10;

  return {
    temperature,
    tint,
    exposure,
    contrast,
    highlights,
    shadows,
    whites,
    blacks,
    vibrance,
  };
}