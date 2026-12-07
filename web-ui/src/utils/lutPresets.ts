function generateCube(
  title: string,
  size: number,
  transform: (r: number, g: number, b: number) => [number, number, number]
): string {
  const lines = [`TITLE "${title}"`, `LUT_3D_SIZE ${size}`];
  for (let b = 0; b < size; b++) {
    for (let g = 0; g < size; g++) {
      for (let r = 0; r < size; r++) {
        const nr = r / (size - 1);
        const ng = g / (size - 1);
        const nb = b / (size - 1);
        const [or, og, ob] = transform(nr, ng, nb);
        lines.push(
          `${Math.min(1, Math.max(0, or)).toFixed(5)} ${Math.min(1, Math.max(0, og)).toFixed(5)} ${Math.min(1, Math.max(0, ob)).toFixed(5)}`
        );
      }
    }
  }
  return lines.join('\n');
}

export const BUILTIN_LUTS: { id: string; name: string; cubeText: string }[] = [
  { id: 'none', name: 'None (Original)', cubeText: '' },
  {
    id: 'teal-orange',
    name: 'Cinematic Teal & Orange',
    cubeText: generateCube('Teal & Orange', 17, (r, g, b) => {
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      return [
        r + (lum - 0.35) * 0.22,
        g + (0.5 - Math.abs(lum - 0.5)) * 0.05,
        b + (0.45 - lum) * 0.28,
      ];
    }),
  },
  {
    id: 'kodak-warm',
    name: 'Kodak Portra 400 Vintage',
    cubeText: generateCube('Kodak Portra', 17, (r, g, b) => [
      r * 0.95 + 0.045,
      g * 0.93 + 0.035,
      b * 0.85 + 0.04,
    ]),
  },
  {
    id: 'fuji-classic',
    name: 'Fujifilm Classic Chrome',
    cubeText: generateCube('Fuji Classic', 17, (r, g, b) => {
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const desat = 0.82;
      return [
        lum + (r - lum) * desat + 0.015,
        lum + (g - lum) * desat + 0.025,
        lum + (b - lum) * desat + 0.035,
      ];
    }),
  },
  {
    id: 'cyber-neon',
    name: 'Cyberpunk Magenta / Cyan',
    cubeText: generateCube('Cyberpunk', 17, (r, g, b) => [
      Math.pow(r, 0.9) * 1.08,
      Math.pow(g, 1.15) * 0.88,
      Math.pow(b, 0.86) * 1.14,
    ]),
  },
  {
    id: 'moody-dark',
    name: 'Moody Dark Forest',
    cubeText: generateCube('Moody Forest', 17, (r, g, b) => [
      Math.pow(r, 1.18) * 0.84,
      Math.pow(g, 1.06) * 0.92,
      Math.pow(b, 1.16) * 0.86,
    ]),
  },
  {
    id: 'bleach-bypass',
    name: 'Bleach Bypass (High Contrast)',
    cubeText: generateCube('Bleach Bypass', 17, (r, g, b) => {
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const sc = (v: number) => v * v * (3 - 2 * v);
      return [
        sc(lum * 0.55 + r * 0.45),
        sc(lum * 0.55 + g * 0.45),
        sc(lum * 0.55 + b * 0.45),
      ];
    }),
  },
  {
    id: 'golden-hour',
    name: 'Golden Hour Sunset',
    cubeText: generateCube('Golden Hour', 17, (r, g, b) => [
      Math.pow(r, 0.88) * 1.07,
      Math.pow(g, 0.96) * 1.01,
      Math.pow(b, 1.18) * 0.82,
    ]),
  },
  {
    id: 'noir-bw',
    name: 'Leica Monochrome Noir (B&W)',
    cubeText: generateCube('Leica Noir', 17, (r, g, b) => {
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const contrast = lum * lum * (3 - 2 * lum);
      return [contrast, contrast, contrast];
    }),
  },
];
