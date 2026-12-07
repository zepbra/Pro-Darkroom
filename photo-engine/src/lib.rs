use std::f32::consts::PI;
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub struct ColorAdjustments {
    pub exposure: f32,
    pub contrast: f32,
    pub highlights: f32,
    pub shadows: f32,
    pub whites: f32,
    pub blacks: f32,
    pub temperature: f32,
    pub tint: f32,
    pub vibrance: f32,
    pub saturation: f32,
}

#[wasm_bindgen]
impl ColorAdjustments {
    #[wasm_bindgen(constructor)]
    pub fn new() -> ColorAdjustments {
        ColorAdjustments {
            exposure: 0.0,
            contrast: 0.0,
            highlights: 0.0,
            shadows: 0.0,
            whites: 0.0,
            blacks: 0.0,
            temperature: 0.0,
            tint: 0.0,
            vibrance: 0.0,
            saturation: 0.0,
        }
    }
}

#[wasm_bindgen]
pub struct Lut3D {
    size: usize,
    data: Vec<f32>,
}

#[wasm_bindgen]
impl Lut3D {
    #[wasm_bindgen]
    pub fn from_cube_str(content: &str) -> Result<Lut3D, JsValue> {
        let mut size: usize = 0;
        let mut data: Vec<f32> = Vec::new();

        for raw_line in content.lines() {
            let line = raw_line.trim();
            if line.is_empty() || line.starts_with('#') {
                continue;
            }
            if line.starts_with("TITLE")
                || line.starts_with("DOMAIN_MIN")
                || line.starts_with("DOMAIN_MAX")
            {
                continue;
            }
            if line.starts_with("LUT_3D_SIZE") {
                let parts: Vec<&str> = line.split_whitespace().collect();
                if parts.len() >= 2 {
                    size = parts[1]
                        .parse::<usize>()
                        .map_err(|_| JsValue::from_str("Sai định dạng LUT_3D_SIZE"))?;
                    data.reserve(size * size * size * 3);
                }
                continue;
            }

            let nums: Vec<f32> = line
                .split_whitespace()
                .filter_map(|s| s.parse::<f32>().ok())
                .collect();

            if nums.len() >= 3 {
                data.push(nums[0]);
                data.push(nums[1]);
                data.push(nums[2]);
            }
        }

        if size == 0 || data.len() != size * size * size * 3 {
            return Err(JsValue::from_str(
                "File .cube không hợp lệ hoặc thiếu dữ liệu",
            ));
        }

        Ok(Lut3D { size, data })
    }

    #[inline]
    fn sample(&self, r: f32, g: f32, b: f32) -> (f32, f32, f32) {
        let max_idx = (self.size - 1) as f32;
        let rf = r.clamp(0.0, 1.0) * max_idx;
        let gf = g.clamp(0.0, 1.0) * max_idx;
        let bf = b.clamp(0.0, 1.0) * max_idx;

        let r0 = rf.floor() as usize;
        let g0 = gf.floor() as usize;
        let b0 = bf.floor() as usize;

        let r1 = (r0 + 1).min(self.size - 1);
        let g1 = (g0 + 1).min(self.size - 1);
        let b1 = (b0 + 1).min(self.size - 1);

        let dr = rf - r0 as f32;
        let dg = gf - g0 as f32;
        let db = bf - b0 as f32;

        let s = self.size;
        let idx = |ri: usize, gi: usize, bi: usize| -> usize { ((bi * s + gi) * s + ri) * 3 };

        let c000 = idx(r0, g0, b0);
        let c100 = idx(r1, g0, b0);
        let c010 = idx(r0, g1, b0);
        let c110 = idx(r1, g1, b0);
        let c001 = idx(r0, g0, b1);
        let c101 = idx(r1, g0, b1);
        let c011 = idx(r0, g1, b1);
        let c111 = idx(r1, g1, b1);

        let mut out = [0.0_f32; 3];
        for ch in 0..3 {
            let c00 = self.data[c000 + ch] * (1.0 - dr) + self.data[c100 + ch] * dr;
            let c10 = self.data[c010 + ch] * (1.0 - dr) + self.data[c110 + ch] * dr;
            let c01 = self.data[c001 + ch] * (1.0 - dr) + self.data[c101 + ch] * dr;
            let c11 = self.data[c011 + ch] * (1.0 - dr) + self.data[c111 + ch] * dr;

            let c0 = c00 * (1.0 - dg) + c10 * dg;
            let c1 = c01 * (1.0 - dg) + c11 * dg;

            out[ch] = c0 * (1.0 - db) + c1 * db;
        }

        (out[0], out[1], out[2])
    }
}

fn run_pipeline(pixels: &mut [u8], adj: &ColorAdjustments, lut: Option<(&Lut3D, f32)>) -> Vec<u32> {
    let exp_mult = 2.0_f32.powf(adj.exposure / 50.0);

    let c = adj.contrast * 2.55;
    let contrast_factor = (259.0 * (c + 255.0)) / (255.0 * (259.0 - c));

    let hi = adj.highlights / 100.0;
    let sh = adj.shadows / 100.0;
    let wh = adj.whites / 100.0;
    let bl = adj.blacks / 100.0;

    let temp = adj.temperature * 0.004;
    let tint = adj.tint * 0.004;

    let vib = adj.vibrance / 100.0;
    let sat = (adj.saturation + 100.0) / 100.0;

    let mut hist = vec![0_u32; 1024];

    for chunk in pixels.chunks_exact_mut(4) {
        let mut r = chunk[0] as f32 / 255.0;
        let mut g = chunk[1] as f32 / 255.0;
        let mut b = chunk[2] as f32 / 255.0;

        // 1. White Balance
        r += temp + tint * 0.5;
        g -= tint;
        b -= temp - tint * 0.5;

        // 2. Exposure
        r *= exp_mult;
        g *= exp_mult;
        b *= exp_mult;

        let lum = (0.2126 * r + 0.7152 * g + 0.0722 * b).clamp(0.0, 1.0);

        // 3. Shadows & Highlights
        let shadow_weight = (1.0 - lum).powi(2);
        let highlight_weight = lum.powi(2);
        let tone_shift = sh * shadow_weight * 0.45 + hi * highlight_weight * 0.45;
        r += tone_shift;
        g += tone_shift;
        b += tone_shift;

        // 4. Blacks & Whites
        let black_weight = (1.0 - lum).powi(4);
        let white_weight = lum.powi(4);
        let extreme_shift = bl * black_weight * 0.35 + wh * white_weight * 0.35;
        r += extreme_shift;
        g += extreme_shift;
        b += extreme_shift;

        // 5. Contrast
        r = (r - 0.5) * contrast_factor + 0.5;
        g = (g - 0.5) * contrast_factor + 0.5;
        b = (b - 0.5) * contrast_factor + 0.5;

        // 6. Vibrance & Saturation
        let gray = (0.2126 * r + 0.7152 * g + 0.0722 * b).clamp(0.0, 1.0);
        let max_c = r.max(g).max(b);
        let min_c = r.min(g).min(b);
        let current_sat = max_c - min_c;

        let vib_mult = 1.0 + vib * (1.0 - current_sat);
        let total_sat = (sat * vib_mult).max(0.0);

        r = gray + (r - gray) * total_sat;
        g = gray + (g - gray) * total_sat;
        b = gray + (b - gray) * total_sat;

        // 7. 3D LUT
        if let Some((lut_table, intensity)) = lut {
            let alpha = intensity.clamp(0.0, 1.0);
            if alpha > 0.001 {
                let (lr, lg, lb) = lut_table.sample(r, g, b);
                r = r * (1.0 - alpha) + lr * alpha;
                g = g * (1.0 - alpha) + lg * alpha;
                b = b * (1.0 - alpha) + lb * alpha;
            }
        }

        let out_r = (r.clamp(0.0, 1.0) * 255.0) as u8;
        let out_g = (g.clamp(0.0, 1.0) * 255.0) as u8;
        let out_b = (b.clamp(0.0, 1.0) * 255.0) as u8;

        chunk[0] = out_r;
        chunk[1] = out_g;
        chunk[2] = out_b;

        let out_l =
            (0.2126 * out_r as f32 + 0.7152 * out_g as f32 + 0.0722 * out_b as f32) as usize;
        hist[out_r as usize] += 1;
        hist[256 + out_g as usize] += 1;
        hist[512 + out_b as usize] += 1;
        hist[768 + out_l.min(255)] += 1;
    }

    hist
}

#[wasm_bindgen]
pub fn process_image(pixels: &mut [u8], adj: &ColorAdjustments) -> Vec<u32> {
    run_pipeline(pixels, adj, None)
}

#[wasm_bindgen]
pub fn process_image_with_lut(
    pixels: &mut [u8],
    adj: &ColorAdjustments,
    lut: &Lut3D,
    lut_intensity: f32,
) -> Vec<u32> {
    run_pipeline(pixels, adj, Some((lut, lut_intensity)))
}

#[wasm_bindgen]
pub fn apply_ai_mask(
    pixels: &mut [u8],
    mask: &[u8],
    feather: f32,
    bg_mode: u8,
    bg_r: u8,
    bg_g: u8,
    bg_b: u8,
) {
    let pixel_count = pixels.len() / 4;
    if mask.len() != pixel_count {
        return;
    }

    let contrast = 1.0 + (feather.clamp(-50.0, 50.0) / 50.0) * 1.5;

    for (i, chunk) in pixels.chunks_exact_mut(4).enumerate() {
        let raw_alpha = mask[i] as f32 / 255.0;
        let adjusted_alpha = ((raw_alpha - 0.5) * contrast + 0.5).clamp(0.0, 1.0);

        if bg_mode == 0 {
            chunk[3] = (adjusted_alpha * 255.0).round() as u8;
        } else {
            let inv_alpha = 1.0 - adjusted_alpha;
            chunk[0] = (chunk[0] as f32 * adjusted_alpha + bg_r as f32 * inv_alpha).round() as u8;
            chunk[1] = (chunk[1] as f32 * adjusted_alpha + bg_g as f32 * inv_alpha).round() as u8;
            chunk[2] = (chunk[2] as f32 * adjusted_alpha + bg_b as f32 * inv_alpha).round() as u8;
            chunk[3] = 255;
        }
    }
}

#[wasm_bindgen]
pub fn apply_tone_curve_and_fx(
    pixels: &mut [u8],
    width: u32,
    height: u32,
    curve_lut: &[u8],
    dehaze: f32,
    fade: f32,
    clarity: f32,
    sharpen: f32,
    vignette: f32,
    grain: f32,
) {
    let w = width as usize;
    let h = height as usize;
    if w == 0 || h == 0 || pixels.len() != w * h * 4 {
        return;
    }

    let has_curve = curve_lut.len() == 1024;
    let dehaze_amt = dehaze / 100.0;
    let fade_floor = (fade.clamp(0.0, 100.0) / 100.0) * 55.0;
    let clarity_amt = (clarity / 100.0) * 0.65;
    let sharpen_amt = (sharpen.clamp(0.0, 100.0) / 100.0) * 0.85;
    let vig_amt = vignette / 100.0;
    let grain_amt = (grain.clamp(0.0, 100.0) / 100.0) * 38.0;

    let need_spatial = clarity_amt.abs() > 0.001 || sharpen_amt > 0.001;
    let luma_buf: Vec<f32> = if need_spatial {
        pixels
            .chunks_exact(4)
            .map(|c| 0.2126 * c[0] as f32 + 0.7152 * c[1] as f32 + 0.0722 * c[2] as f32)
            .collect()
    } else {
        Vec::new()
    };

    let cx = w as f32 * 0.5;
    let cy = h as f32 * 0.5;
    let max_dist_sq = cx * cx + cy * cy;

    for y in 0..h {
        for x in 0..w {
            let idx = y * w + x;
            let p = idx * 4;
            let mut r = pixels[p] as f32;
            let mut g = pixels[p + 1] as f32;
            let mut b = pixels[p + 2] as f32;

            if has_curve {
                let mr = curve_lut[r.round().clamp(0.0, 255.0) as usize] as usize;
                let mg = curve_lut[g.round().clamp(0.0, 255.0) as usize] as usize;
                let mb = curve_lut[b.round().clamp(0.0, 255.0) as usize] as usize;
                r = curve_lut[256 + mr] as f32;
                g = curve_lut[512 + mg] as f32;
                b = curve_lut[768 + mb] as f32;
            }

            if dehaze_amt.abs() > 0.001 {
                let c = 1.0 + dehaze_amt * 0.35;
                let shift = -dehaze_amt * 18.0;
                r = (r - 128.0) * c + 128.0 + shift;
                g = (g - 128.0) * c + 128.0 + shift;
                b = (b - 128.0) * c + 128.0 + shift;
            }

            if need_spatial && x > 0 && x + 1 < w && y > 0 && y + 1 < h {
                let center = luma_buf[idx];
                let blur = (luma_buf[(y - 1) * w + x]
                    + luma_buf[(y + 1) * w + x]
                    + luma_buf[y * w + (x - 1)]
                    + luma_buf[y * w + (x + 1)])
                    * 0.25;
                let detail = center - blur;
                let mid_weight = 1.0 - ((center - 128.0).abs() / 128.0).min(1.0);
                let boost = detail * (clarity_amt * mid_weight + sharpen_amt);
                r += boost;
                g += boost;
                b += boost;
            }

            if fade_floor > 0.01 {
                let scale = (255.0 - fade_floor) / 255.0;
                r = fade_floor + r * scale;
                g = fade_floor + g * scale;
                b = fade_floor + b * scale;
            }

            if vig_amt.abs() > 0.001 {
                let dx = x as f32 - cx;
                let dy = y as f32 - cy;
                let dist = ((dx * dx + dy * dy) / max_dist_sq).powf(1.35);
                let factor = (1.0 + vig_amt * dist * 0.85).max(0.0);
                r *= factor;
                g *= factor;
                b *= factor;
            }

            if grain_amt > 0.01 {
                let seed = ((idx as u32)
                    .wrapping_mul(747796405)
                    .wrapping_add(2891336453))
                    >> 16;
                let noise = ((seed & 255) as f32 / 127.5 - 1.0) * grain_amt;
                r += noise;
                g += noise;
                b += noise;
            }

            pixels[p] = r.round().clamp(0.0, 255.0) as u8;
            pixels[p + 1] = g.round().clamp(0.0, 255.0) as u8;
            pixels[p + 2] = b.round().clamp(0.0, 255.0) as u8;
        }
    }
}

// ============================================================================
// 8-BAND HSL COLOR MIXER (Lightroom Style: Red, Orange, Yellow, Green, Aqua, Blue, Purple, Magenta)
// hsl_params: mảng 24 f32 gồm [hue_0..7, sat_0..7, lum_0..7], mỗi giá trị trong khoảng [-100.0, 100.0]
// ============================================================================

#[inline]
fn rgb_to_hsl(r: f32, g: f32, b: f32) -> (f32, f32, f32) {
    let max = r.max(g).max(b);
    let min = r.min(g).min(b);
    let l = (max + min) * 0.5;
    let d = max - min;

    if d < 1e-6 {
        return (0.0, 0.0, l);
    }

    let s = if l > 0.5 {
        d / (2.0 - max - min).max(1e-6)
    } else {
        d / (max + min).max(1e-6)
    };

    let mut h = if (max - r).abs() < 1e-6 {
        (g - b) / d + if g < b { 6.0 } else { 0.0 }
    } else if (max - g).abs() < 1e-6 {
        (b - r) / d + 2.0
    } else {
        (r - g) / d + 4.0
    };
    h *= 60.0;
    if h < 0.0 {
        h += 360.0;
    }

    (h, s.clamp(0.0, 1.0), l.clamp(0.0, 1.0))
}

#[inline]
fn hue_to_rgb(p: f32, q: f32, mut t: f32) -> f32 {
    if t < 0.0 {
        t += 1.0;
    }
    if t > 1.0 {
        t -= 1.0;
    }
    if t < 1.0 / 6.0 {
        return p + (q - p) * 6.0 * t;
    }
    if t < 0.5 {
        return q;
    }
    if t < 2.0 / 3.0 {
        return p + (q - p) * (2.0 / 3.0 - t) * 6.0;
    }
    p
}

#[inline]
fn hsl_to_rgb(h_deg: f32, s: f32, l: f32) -> (f32, f32, f32) {
    if s < 1e-6 {
        return (l, l, l);
    }
    let h = ((h_deg % 360.0) + 360.0) % 360.0 / 360.0;
    let q = if l < 0.5 {
        l * (1.0 + s)
    } else {
        l + s - l * s
    };
    let p = 2.0 * l - q;
    (
        hue_to_rgb(p, q, h + 1.0 / 3.0),
        hue_to_rgb(p, q, h),
        hue_to_rgb(p, q, h - 1.0 / 3.0),
    )
}

#[wasm_bindgen]
pub fn apply_hsl_mixer(pixels: &mut [u8], hsl_params: &[f32]) {
    if hsl_params.len() < 24 {
        return;
    }

    if hsl_params.iter().take(24).all(|&v| v.abs() < 0.05) {
        return;
    }

    const BAND_CENTERS: [f32; 8] = [0.0, 30.0, 60.0, 120.0, 180.0, 240.0, 275.0, 320.0];
    const BAND_WIDTHS: [f32; 8] = [30.0, 30.0, 35.0, 55.0, 55.0, 45.0, 40.0, 40.0];

    for chunk in pixels.chunks_exact_mut(4) {
        let r = chunk[0] as f32 / 255.0;
        let g = chunk[1] as f32 / 255.0;
        let b = chunk[2] as f32 / 255.0;

        let (h, s, l) = rgb_to_hsl(r, g, b);
        if s < 0.015 {
            continue;
        }

        let mut d_hue = 0.0_f32;
        let mut d_sat = 0.0_f32;
        let mut d_lum = 0.0_f32;

        for band in 0..8 {
            let center = BAND_CENTERS[band];
            let width = BAND_WIDTHS[band];
            let mut diff = (h - center).abs();
            if diff > 180.0 {
                diff = 360.0 - diff;
            }
            if diff < width {
                let t = 1.0 - diff / width;
                let w = t * t * (3.0 - 2.0 * t);
                d_hue += hsl_params[band] * w;
                d_sat += hsl_params[8 + band] * w;
                d_lum += hsl_params[16 + band] * w;
            }
        }

        if d_hue.abs() < 0.01 && d_sat.abs() < 0.01 && d_lum.abs() < 0.01 {
            continue;
        }

        let new_h = h + (d_hue / 100.0) * 35.0;
        let new_s = (s * (1.0 + d_sat / 100.0)).clamp(0.0, 1.0);
        let sat_factor = s.sqrt();
        let new_l = (l + (d_lum / 100.0) * 0.32 * sat_factor).clamp(0.0, 1.0);

        let (nr, ng, nb) = hsl_to_rgb(new_h, new_s, new_l);
        chunk[0] = (nr.clamp(0.0, 1.0) * 255.0).round() as u8;
        chunk[1] = (ng.clamp(0.0, 1.0) * 255.0).round() as u8;
        chunk[2] = (nb.clamp(0.0, 1.0) * 255.0).round() as u8;
    }
}

// ============================================================================
// 3-WAY COLOR GRADING WHEELS (Shadows / Midtones / Highlights)
// ============================================================================

#[inline]
fn wheel_tint_rgb(hue_deg: f32, sat: f32) -> (f32, f32, f32) {
    if sat <= 0.0001 {
        return (0.0, 0.0, 0.0);
    }
    let h = hue_deg.rem_euclid(360.0) / 60.0;
    let c = sat;
    let x = c * (1.0 - ((h % 2.0) - 1.0).abs());
    let (r1, g1, b1) = if h < 1.0 {
        (c, x, 0.0)
    } else if h < 2.0 {
        (x, c, 0.0)
    } else if h < 3.0 {
        (0.0, c, x)
    } else if h < 4.0 {
        (0.0, x, c)
    } else if h < 5.0 {
        (x, 0.0, c)
    } else {
        (c, 0.0, x)
    };
    let avg = (r1 + g1 + b1) / 3.0;
    (r1 - avg, g1 - avg, b1 - avg)
}

#[wasm_bindgen]
pub fn apply_color_grading(pixels: &mut [u8], cg_params: &[f32]) {
    if cg_params.len() < 11 {
        return;
    }

    let sh_sat = cg_params[1] / 100.0;
    let sh_lum = cg_params[2] / 100.0;
    let mid_sat = cg_params[4] / 100.0;
    let mid_lum = cg_params[5] / 100.0;
    let hi_sat = cg_params[7] / 100.0;
    let hi_lum = cg_params[8] / 100.0;

    if sh_sat.abs() < 0.001
        && sh_lum.abs() < 0.001
        && mid_sat.abs() < 0.001
        && mid_lum.abs() < 0.001
        && hi_sat.abs() < 0.001
        && hi_lum.abs() < 0.001
    {
        return;
    }

    let blend = (cg_params[9] / 100.0).clamp(0.05, 1.0);
    let balance = (cg_params[10] / 100.0) * 0.25;
    let edge = 0.25 + 0.25 * blend;

    let (sr, sg, sb) = wheel_tint_rgb(cg_params[0], sh_sat * 0.45);
    let (mr, mg, mb) = wheel_tint_rgb(cg_params[3], mid_sat * 0.45);
    let (hr, hg, hb) = wheel_tint_rgb(cg_params[6], hi_sat * 0.45);

    for chunk in pixels.chunks_exact_mut(4) {
        let r = chunk[0] as f32 / 255.0;
        let g = chunk[1] as f32 / 255.0;
        let b = chunk[2] as f32 / 255.0;

        let luma = (0.2126 * r + 0.7152 * g + 0.0722 * b).clamp(0.0, 1.0);
        let shifted = (luma - balance).clamp(0.0, 1.0);

        let w_shadow = (1.0 - (shifted / edge)).clamp(0.0, 1.0).powf(1.5);
        let w_highlight = ((shifted - (1.0 - edge)) / edge).clamp(0.0, 1.0).powf(1.5);
        let w_midtone = (1.0 - w_shadow - w_highlight).max(0.0);

        let lum_shift = (w_shadow * sh_lum + w_midtone * mid_lum + w_highlight * hi_lum) * 0.18;

        let out_r =
            (r + w_shadow * sr + w_midtone * mr + w_highlight * hr + lum_shift).clamp(0.0, 1.0);
        let out_g =
            (g + w_shadow * sg + w_midtone * mg + w_highlight * hg + lum_shift).clamp(0.0, 1.0);
        let out_b =
            (b + w_shadow * sb + w_midtone * mb + w_highlight * hb + lum_shift).clamp(0.0, 1.0);

        chunk[0] = (out_r * 255.0).round() as u8;
        chunk[1] = (out_g * 255.0).round() as u8;
        chunk[2] = (out_b * 255.0).round() as u8;
    }
}

// ============================================================================
// AI LENS BLUR / BOKEH (Xóa phông hậu cảnh giả lập khẩu độ ống kính)
// ============================================================================

fn box_blur_horizontal(src: &[f32], dst: &mut [f32], w: usize, h: usize, radius: usize) {
    let iarr = 1.0 / (radius + radius + 1) as f32;
    for y in 0..h {
        let row = y * w;
        let mut ti = row;
        let mut li = row;
        let mut ri = row + radius.min(w - 1);

        let fv_r = src[row * 3];
        let fv_g = src[row * 3 + 1];
        let fv_b = src[row * 3 + 2];

        let lv_r = src[(row + w - 1) * 3];
        let lv_g = src[(row + w - 1) * 3 + 1];
        let lv_b = src[(row + w - 1) * 3 + 2];

        let mut val_r = (radius + 1) as f32 * fv_r;
        let mut val_g = (radius + 1) as f32 * fv_g;
        let mut val_b = (radius + 1) as f32 * fv_b;

        for j in 0..radius {
            let idx = (row + j.min(w - 1)) * 3;
            val_r += src[idx];
            val_g += src[idx + 1];
            val_b += src[idx + 2];
        }

        for _ in 0..=radius.min(w - 1) {
            let r_idx = ri * 3;
            val_r += src[r_idx] - fv_r;
            val_g += src[r_idx + 1] - fv_g;
            val_b += src[r_idx + 2] - fv_b;

            let t_idx = ti * 3;
            dst[t_idx] = val_r * iarr;
            dst[t_idx + 1] = val_g * iarr;
            dst[t_idx + 2] = val_b * iarr;

            ri = (ri + 1).min(row + w - 1);
            ti += 1;
        }

        if w > radius * 2 + 1 {
            for _ in (radius + 1)..(w - radius) {
                let r_idx = ri * 3;
                let l_idx = li * 3;
                val_r += src[r_idx] - src[l_idx];
                val_g += src[r_idx + 1] - src[l_idx + 1];
                val_b += src[r_idx + 2] - src[l_idx + 2];

                let t_idx = ti * 3;
                dst[t_idx] = val_r * iarr;
                dst[t_idx + 1] = val_g * iarr;
                dst[t_idx + 2] = val_b * iarr;

                ri += 1;
                li += 1;
                ti += 1;
            }
        }

        while ti < row + w {
            let l_idx = li * 3;
            val_r += lv_r - src[l_idx];
            val_g += lv_g - src[l_idx + 1];
            val_b += lv_b - src[l_idx + 2];

            let t_idx = ti * 3;
            dst[t_idx] = val_r * iarr;
            dst[t_idx + 1] = val_g * iarr;
            dst[t_idx + 2] = val_b * iarr;

            li = (li + 1).min(row + w - 1);
            ti += 1;
        }
    }
}

fn box_blur_vertical(src: &[f32], dst: &mut [f32], w: usize, h: usize, radius: usize) {
    let iarr = 1.0 / (radius + radius + 1) as f32;
    for x in 0..w {
        let mut ti = x;
        let mut li = x;
        let mut ri = x + radius.min(h - 1) * w;

        let fv_r = src[x * 3];
        let fv_g = src[x * 3 + 1];
        let fv_b = src[x * 3 + 2];

        let lv_r = src[((h - 1) * w + x) * 3];
        let lv_g = src[((h - 1) * w + x) * 3 + 1];
        let lv_b = src[((h - 1) * w + x) * 3 + 2];

        let mut val_r = (radius + 1) as f32 * fv_r;
        let mut val_g = (radius + 1) as f32 * fv_g;
        let mut val_b = (radius + 1) as f32 * fv_b;

        for j in 0..radius {
            let idx = (j.min(h - 1) * w + x) * 3;
            val_r += src[idx];
            val_g += src[idx + 1];
            val_b += src[idx + 2];
        }

        for _ in 0..=radius.min(h - 1) {
            let r_idx = ri * 3;
            val_r += src[r_idx] - fv_r;
            val_g += src[r_idx + 1] - fv_g;
            val_b += src[r_idx + 2] - fv_b;

            let t_idx = ti * 3;
            dst[t_idx] = val_r * iarr;
            dst[t_idx + 1] = val_g * iarr;
            dst[t_idx + 2] = val_b * iarr;

            ri = (ri + w).min((h - 1) * w + x);
            ti += w;
        }

        if h > radius * 2 + 1 {
            for _ in (radius + 1)..(h - radius) {
                let r_idx = ri * 3;
                let l_idx = li * 3;
                val_r += src[r_idx] - src[l_idx];
                val_g += src[r_idx + 1] - src[l_idx + 1];
                val_b += src[r_idx + 2] - src[l_idx + 2];

                let t_idx = ti * 3;
                dst[t_idx] = val_r * iarr;
                dst[t_idx + 1] = val_g * iarr;
                dst[t_idx + 2] = val_b * iarr;

                ri += w;
                li += w;
                ti += w;
            }
        }

        while ti < h * w {
            let l_idx = li * 3;
            val_r += lv_r - src[l_idx];
            val_g += lv_g - src[l_idx + 1];
            val_b += lv_b - src[l_idx + 2];

            let t_idx = ti * 3;
            dst[t_idx] = val_r * iarr;
            dst[t_idx + 1] = val_g * iarr;
            dst[t_idx + 2] = val_b * iarr;

            li = (li + w).min((h - 1) * w + x);
            ti += w;
        }
    }
}

#[wasm_bindgen]
pub fn apply_ai_lens_blur(
    pixels: &mut [u8],
    width: u32,
    height: u32,
    mask: &[u8],
    blur_amount: f32,
    bokeh_boost: f32,
) {
    let w = width as usize;
    let h = height as usize;
    let count = w * h;
    if w == 0 || h == 0 || pixels.len() != count * 4 || mask.len() != count {
        return;
    }
    if blur_amount <= 0.5 && bokeh_boost <= 0.5 {
        return;
    }

    let scale = (w.max(h) as f32 / 1200.0).max(0.5);
    let radius = ((blur_amount / 100.0) * 26.0 * scale).round().max(1.0) as usize;
    let boost = bokeh_boost.clamp(0.0, 100.0) / 100.0;

    let mut buf_a = vec![0.0_f32; count * 3];
    let mut buf_b = vec![0.0_f32; count * 3];

    for i in 0..count {
        let p = i * 4;
        let fg = mask[i] as f32 / 255.0;
        let bg = (1.0 - fg).clamp(0.0, 1.0);

        let mut r = pixels[p] as f32;
        let mut g = pixels[p + 1] as f32;
        let mut b = pixels[p + 2] as f32;

        if boost > 0.001 && bg > 0.1 {
            let max_c = r.max(g).max(b) / 255.0;
            if max_c > 0.35 {
                let norm = ((max_c - 0.35) / 0.65).clamp(0.0, 1.0);
                let extra = 1.0 + boost * norm.powf(1.5) * 4.5;
                r *= extra;
                g *= extra;
                b *= extra;
            }
        }

        let idx3 = i * 3;
        buf_a[idx3] = r;
        buf_a[idx3 + 1] = g;
        buf_a[idx3 + 2] = b;
    }

    if blur_amount > 0.5 {
        for _ in 0..3 {
            box_blur_horizontal(&buf_a, &mut buf_b, w, h, radius);
            box_blur_vertical(&buf_b, &mut buf_a, w, h, radius);
        }
    }

    for i in 0..count {
        let fg = (mask[i] as f32 / 255.0).clamp(0.0, 1.0);
        let sharp_fg = ((fg - 0.45) * 1.4 + 0.45).clamp(0.0, 1.0);
        let bg = 1.0 - sharp_fg;

        let p = i * 4;
        let idx3 = i * 3;

        let mut br = buf_a[idx3];
        let mut bg_c = buf_a[idx3 + 1];
        let mut bb = buf_a[idx3 + 2];

        if boost > 0.001 {
            let blurred_lum = (0.2126 * br + 0.7152 * bg_c + 0.0722 * bb) / 255.0;
            if blurred_lum > 0.38 {
                let glow = ((blurred_lum - 0.38) / 0.62).clamp(0.0, 1.5) * boost * 135.0;
                br += glow;
                bg_c += glow;
                bb += glow;
            }
        }

        pixels[p] = (pixels[p] as f32 * sharp_fg + br * bg)
            .round()
            .clamp(0.0, 255.0) as u8;
        pixels[p + 1] = (pixels[p + 1] as f32 * sharp_fg + bg_c * bg)
            .round()
            .clamp(0.0, 255.0) as u8;
        pixels[p + 2] = (pixels[p + 2] as f32 * sharp_fg + bb * bg)
            .round()
            .clamp(0.0, 255.0) as u8;
    }
}

// ============================================================================
// LANCZOS-3 RESAMPLING
// ============================================================================

#[inline]
fn lanczos3_kernel(x: f32) -> f32 {
    let ax = x.abs();
    if ax < 1e-6 {
        return 1.0;
    }
    if ax >= 3.0 {
        return 0.0;
    }
    let pix = PI * ax;
    (pix.sin() / pix) * ((pix / 3.0).sin() / (pix / 3.0))
}

#[wasm_bindgen]
pub fn resize_buffer_lanczos3(
    src: &[u8],
    src_w: u32,
    src_h: u32,
    channels: u32,
    dst_w: u32,
    dst_h: u32,
) -> Vec<u8> {
    let sw = src_w as usize;
    let sh = src_h as usize;
    let dw = dst_w.max(1) as usize;
    let dh = dst_h.max(1) as usize;
    let ch = channels as usize;

    if sw == 0 || sh == 0 || ch == 0 || src.len() != sw * sh * ch {
        return src.to_vec();
    }
    if sw == dw && sh == dh {
        return src.to_vec();
    }

    let mut temp = vec![0.0_f32; dw * sh * ch];
    let ratio_x = sw as f32 / dw as f32;
    let filter_scale_x = ratio_x.max(1.0);
    let support_x = 3.0 * filter_scale_x;

    for dx in 0..dw {
        let center = (dx as f32 + 0.5) * ratio_x - 0.5;
        let left = (center - support_x).floor() as isize;
        let right = (center + support_x).ceil() as isize;

        let mut weights = Vec::with_capacity((right - left + 1) as usize);
        let mut w_sum = 0.0_f32;
        for sx in left..=right {
            let w = lanczos3_kernel((sx as f32 - center) / filter_scale_x);
            weights.push((sx.clamp(0, (sw - 1) as isize) as usize, w));
            w_sum += w;
        }
        let inv_w = if w_sum.abs() > 1e-6 { 1.0 / w_sum } else { 1.0 };

        for y in 0..sh {
            let out_base = (y * dw + dx) * ch;
            for c in 0..ch {
                let mut acc = 0.0_f32;
                for &(sx, w) in &weights {
                    acc += src[(y * sw + sx) * ch + c] as f32 * w;
                }
                temp[out_base + c] = acc * inv_w;
            }
        }
    }

    let mut dst = vec![0_u8; dw * dh * ch];
    let ratio_y = sh as f32 / dh as f32;
    let filter_scale_y = ratio_y.max(1.0);
    let support_y = 3.0 * filter_scale_y;

    for dy in 0..dh {
        let center = (dy as f32 + 0.5) * ratio_y - 0.5;
        let top = (center - support_y).floor() as isize;
        let bottom = (center + support_y).ceil() as isize;

        let mut weights = Vec::with_capacity((bottom - top + 1) as usize);
        let mut w_sum = 0.0_f32;
        for sy in top..=bottom {
            let w = lanczos3_kernel((sy as f32 - center) / filter_scale_y);
            weights.push((sy.clamp(0, (sh - 1) as isize) as usize, w));
            w_sum += w;
        }
        let inv_w = if w_sum.abs() > 1e-6 { 1.0 / w_sum } else { 1.0 };

        for dx in 0..dw {
            let out_base = (dy * dw + dx) * ch;
            for c in 0..ch {
                let mut acc = 0.0_f32;
                for &(sy, w) in &weights {
                    acc += temp[(sy * dw + dx) * ch + c] * w;
                }
                dst[out_base + c] = (acc * inv_w).round().clamp(0.0, 255.0) as u8;
            }
        }
    }

    dst
}

// ============================================================================
// BIẾN ĐỔI HÌNH HỌC (CROP / ROTATE / FLIP / STRAIGHTEN)
// ============================================================================

#[wasm_bindgen]
pub fn straighten_buffer(
    src: &[u8],
    width: u32,
    height: u32,
    channels: u32,
    angle_deg: f32,
) -> Vec<u8> {
    let w = width as usize;
    let h = height as usize;
    let ch = channels as usize;
    if w == 0 || h == 0 || ch == 0 || src.len() != w * h * ch {
        return src.to_vec();
    }
    if angle_deg.abs() < 0.01 {
        return src.to_vec();
    }

    let rad = angle_deg.to_radians();
    let cos_a = rad.cos();
    let sin_a = rad.sin();
    let abs_cos = cos_a.abs();
    let abs_sin = sin_a.abs();

    let wf = w as f32;
    let hf = h as f32;

    let scale_w = (wf * abs_cos + hf * abs_sin) / wf;
    let scale_h = (wf * abs_sin + hf * abs_cos) / hf;
    let inv_scale = 1.0 / scale_w.max(scale_h);

    let cx = (wf - 1.0) * 0.5;
    let cy = (hf - 1.0) * 0.5;

    let mut dst = vec![0_u8; w * h * ch];

    for y in 0..h {
        let dy = (y as f32 - cy) * inv_scale;
        for x in 0..w {
            let dx = (x as f32 - cx) * inv_scale;

            let sx = (dx * cos_a + dy * sin_a + cx).clamp(0.0, wf - 1.0);
            let sy = (-dx * sin_a + dy * cos_a + cy).clamp(0.0, hf - 1.0);

            let x0 = sx.floor() as usize;
            let y0 = sy.floor() as usize;
            let x1 = (x0 + 1).min(w - 1);
            let y1 = (y0 + 1).min(h - 1);

            let fx = sx - x0 as f32;
            let fy = sy - y0 as f32;
            let w00 = (1.0 - fx) * (1.0 - fy);
            let w10 = fx * (1.0 - fy);
            let w01 = (1.0 - fx) * fy;
            let w11 = fx * fy;

            let i00 = (y0 * w + x0) * ch;
            let i10 = (y0 * w + x1) * ch;
            let i01 = (y1 * w + x0) * ch;
            let i11 = (y1 * w + x1) * ch;
            let out_idx = (y * w + x) * ch;

            for c in 0..ch {
                let val = src[i00 + c] as f32 * w00
                    + src[i10 + c] as f32 * w10
                    + src[i01 + c] as f32 * w01
                    + src[i11 + c] as f32 * w11;
                dst[out_idx + c] = val.round().clamp(0.0, 255.0) as u8;
            }
        }
    }

    dst
}

#[wasm_bindgen]
pub fn rotate_90_buffer(
    src: &[u8],
    width: u32,
    height: u32,
    channels: u32,
    clockwise: bool,
) -> Vec<u8> {
    let w = width as usize;
    let h = height as usize;
    let ch = channels as usize;
    if w == 0 || h == 0 || ch == 0 || src.len() != w * h * ch {
        return src.to_vec();
    }

    let mut dst = vec![0_u8; w * h * ch];
    let new_w = h;

    for y in 0..h {
        for x in 0..w {
            let (nx, ny) = if clockwise {
                (h - 1 - y, x)
            } else {
                (y, w - 1 - x)
            };
            let src_idx = (y * w + x) * ch;
            let dst_idx = (ny * new_w + nx) * ch;
            dst[dst_idx..dst_idx + ch].copy_from_slice(&src[src_idx..src_idx + ch]);
        }
    }

    dst
}

#[wasm_bindgen]
pub fn flip_buffer(
    src: &[u8],
    width: u32,
    height: u32,
    channels: u32,
    horizontal: bool,
) -> Vec<u8> {
    let w = width as usize;
    let h = height as usize;
    let ch = channels as usize;
    if w == 0 || h == 0 || ch == 0 || src.len() != w * h * ch {
        return src.to_vec();
    }

    let mut dst = vec![0_u8; w * h * ch];

    for y in 0..h {
        for x in 0..w {
            let (nx, ny) = if horizontal {
                (w - 1 - x, y)
            } else {
                (x, h - 1 - y)
            };
            let src_idx = (y * w + x) * ch;
            let dst_idx = (ny * w + nx) * ch;
            dst[dst_idx..dst_idx + ch].copy_from_slice(&src[src_idx..src_idx + ch]);
        }
    }

    dst
}

#[wasm_bindgen]
pub fn crop_buffer(
    src: &[u8],
    width: u32,
    height: u32,
    channels: u32,
    crop_x: u32,
    crop_y: u32,
    crop_w: u32,
    crop_h: u32,
) -> Vec<u8> {
    let w = width as usize;
    let h = height as usize;
    let ch = channels as usize;
    let cx = (crop_x as usize).min(w.saturating_sub(1));
    let cy = (crop_y as usize).min(h.saturating_sub(1));
    let cw = (crop_w as usize).max(1).min(w - cx);
    let ch_out = (crop_h as usize).max(1).min(h - cy);

    if w == 0 || h == 0 || ch == 0 || src.len() != w * h * ch {
        return src.to_vec();
    }

    let mut dst = vec![0_u8; cw * ch_out * ch];
    let row_bytes = cw * ch;

    for y in 0..ch_out {
        let src_start = ((cy + y) * w + cx) * ch;
        let dst_start = y * row_bytes;
        dst[dst_start..dst_start + row_bytes]
            .copy_from_slice(&src[src_start..src_start + row_bytes]);
    }

    dst
}

// ============================================================================
// LOCAL ADJUSTMENT BRUSH
// ============================================================================

#[wasm_bindgen]
pub fn apply_local_brush(
    pixels: &mut [u8],
    width: u32,
    height: u32,
    brush_mask: &[u8],
    exposure: f32,
    contrast: f32,
    saturation: f32,
    temperature: f32,
    clarity: f32,
) {
    let w = width as usize;
    let h = height as usize;
    let count = w * h;
    if w == 0 || h == 0 || pixels.len() != count * 4 || brush_mask.len() != count {
        return;
    }

    if exposure.abs() < 0.05
        && contrast.abs() < 0.05
        && saturation.abs() < 0.05
        && temperature.abs() < 0.05
        && clarity.abs() < 0.05
    {
        return;
    }

    let exp_mult = 2.0_f32.powf(exposure / 36.0);
    let c = (contrast * 1.25).clamp(-100.0, 100.0) * 2.55;
    let contrast_factor = (259.0 * (c + 255.0)) / (255.0 * (259.0 - c));
    let sat = ((saturation * 1.35) + 100.0) / 100.0;
    let temp = temperature * 0.006;
    let clarity_amt = (clarity / 100.0) * 1.35;

    let luma_buf: Vec<f32> = if clarity_amt.abs() > 0.001 {
        pixels
            .chunks_exact(4)
            .map(|px| 0.2126 * px[0] as f32 + 0.7152 * px[1] as f32 + 0.0722 * px[2] as f32)
            .collect()
    } else {
        Vec::new()
    };

    for y in 0..h {
        for x in 0..w {
            let idx = y * w + x;
            let raw_alpha = brush_mask[idx] as f32 / 255.0;
            if raw_alpha < 0.004 {
                continue;
            }
            let alpha = (raw_alpha * 1.45).min(1.0).powf(0.75);

            let p = idx * 4;
            let orig_r = pixels[p] as f32 / 255.0;
            let orig_g = pixels[p + 1] as f32 / 255.0;
            let orig_b = pixels[p + 2] as f32 / 255.0;

            let mut r = orig_r + temp;
            let mut g = orig_g;
            let mut b = orig_b - temp;

            r *= exp_mult;
            g *= exp_mult;
            b *= exp_mult;

            r = (r - 0.5) * contrast_factor + 0.5;
            g = (g - 0.5) * contrast_factor + 0.5;
            b = (b - 0.5) * contrast_factor + 0.5;

            let gray = (0.2126 * r + 0.7152 * g + 0.0722 * b).clamp(0.0, 1.0);
            r = gray + (r - gray) * sat;
            g = gray + (g - gray) * sat;
            b = gray + (b - gray) * sat;

            if clarity_amt.abs() > 0.001 && x > 0 && x + 1 < w && y > 0 && y + 1 < h {
                let center = luma_buf[idx];
                let blur = (luma_buf[(y - 1) * w + x]
                    + luma_buf[(y + 1) * w + x]
                    + luma_buf[y * w + (x - 1)]
                    + luma_buf[y * w + (x + 1)])
                    * 0.25;
                let detail = ((center - blur) / 255.0) * clarity_amt;
                r += detail;
                g += detail;
                b += detail;
            }

            let final_r = orig_r * (1.0 - alpha) + r.clamp(0.0, 1.0) * alpha;
            let final_g = orig_g * (1.0 - alpha) + g.clamp(0.0, 1.0) * alpha;
            let final_b = orig_b * (1.0 - alpha) + b.clamp(0.0, 1.0) * alpha;

            pixels[p] = (final_r * 255.0).round().clamp(0.0, 255.0) as u8;
            pixels[p + 1] = (final_g * 255.0).round().clamp(0.0, 255.0) as u8;
            pixels[p + 2] = (final_b * 255.0).round().clamp(0.0, 255.0) as u8;
        }
    }
}

#[wasm_bindgen]
pub fn spot_heal_and_denoise(
    pixels: &mut [u8],
    width: usize,
    height: usize,
    denoise_strength: f32,
    color_denoise_strength: f32,
    heal_x: i32,
    heal_y: i32,
    heal_radius: i32,
) {
    if width < 3 || height < 3 {
        return;
    }

    // 1. Edge-Preserving Bilateral-style Luma Denoise
    if denoise_strength > 0.01 {
        let src = pixels.to_vec();
        let sigma_r = (denoise_strength * 0.45).max(1.0);
        let inv_2sigma_r2 = 1.0 / (2.0 * sigma_r * sigma_r);

        for y in 1..(height - 1) {
            for x in 1..(width - 1) {
                let idx = (y * width + x) * 4;
                let r0 = src[idx] as f32;
                let g0 = src[idx + 1] as f32;
                let b0 = src[idx + 2] as f32;
                let l0 = 0.2126 * r0 + 0.7152 * g0 + 0.0722 * b0;

                let mut sum_r = 0.0;
                let mut sum_g = 0.0;
                let mut sum_b = 0.0;
                let mut sum_w = 0.0;

                for dy in -1..=1 {
                    for dx in -1..=1 {
                        let n_idx =
                            (((y as i32 + dy) as usize) * width + ((x as i32 + dx) as usize)) * 4;
                        let nr = src[n_idx] as f32;
                        let ng = src[n_idx + 1] as f32;
                        let nb = src[n_idx + 2] as f32;
                        let nl = 0.2126 * nr + 0.7152 * ng + 0.0722 * nb;

                        let dl = nl - l0;
                        let spatial_w = if dx == 0 && dy == 0 { 2.0 } else { 1.0 };
                        let w = spatial_w * (-dl * dl * inv_2sigma_r2).exp();

                        sum_r += nr * w;
                        sum_g += ng * w;
                        sum_b += nb * w;
                        sum_w += w;
                    }
                }

                if sum_w > 0.0 {
                    pixels[idx] = (sum_r / sum_w).round().clamp(0.0, 255.0) as u8;
                    pixels[idx + 1] = (sum_g / sum_w).round().clamp(0.0, 255.0) as u8;
                    pixels[idx + 2] = (sum_b / sum_w).round().clamp(0.0, 255.0) as u8;
                }
            }
        }
    }

    // 2. Chroma (Color) Noise Reduction in YCbCr Space (5x5 Edge-Preserving)
    if color_denoise_strength > 0.01 && width >= 5 && height >= 5 {
        let src = pixels.to_vec();
        let sigma_y = (color_denoise_strength * 0.55).max(1.5);
        let inv_2sigma_y2 = 1.0 / (2.0 * sigma_y * sigma_y);

        for y in 2..(height - 2) {
            for x in 2..(width - 2) {
                let idx = (y * width + x) * 4;
                let r0 = src[idx] as f32;
                let g0 = src[idx + 1] as f32;
                let b0 = src[idx + 2] as f32;

                let y0 = 0.299 * r0 + 0.587 * g0 + 0.114 * b0;

                let mut sum_cb = 0.0;
                let mut sum_cr = 0.0;
                let mut sum_w = 0.0;

                for dy in -2..=2 {
                    for dx in -2..=2 {
                        let n_idx =
                            (((y as i32 + dy) as usize) * width + ((x as i32 + dx) as usize)) * 4;
                        let nr = src[n_idx] as f32;
                        let ng = src[n_idx + 1] as f32;
                        let nb = src[n_idx + 2] as f32;

                        let ny = 0.299 * nr + 0.587 * ng + 0.114 * nb;
                        let ncb = -0.168736 * nr - 0.331264 * ng + 0.5 * nb + 128.0;
                        let ncr = 0.5 * nr - 0.418688 * ng - 0.081312 * nb + 128.0;

                        let dy_diff = ny - y0;
                        let dist2 = (dx * dx + dy * dy) as f32;
                        let spatial_w = (-dist2 / 8.0).exp();
                        let w = spatial_w * (-dy_diff * dy_diff * inv_2sigma_y2).exp();

                        sum_cb += ncb * w;
                        sum_cr += ncr * w;
                        sum_w += w;
                    }
                }

                if sum_w > 0.0 {
                    let cb = (sum_cb / sum_w) - 128.0;
                    let cr = (sum_cr / sum_w) - 128.0;

                    let out_r = y0 + 1.402 * cr;
                    let out_g = y0 - 0.344136 * cb - 0.714136 * cr;
                    let out_b = y0 + 1.772 * cb;

                    pixels[idx] = out_r.round().clamp(0.0, 255.0) as u8;
                    pixels[idx + 1] = out_g.round().clamp(0.0, 255.0) as u8;
                    pixels[idx + 2] = out_b.round().clamp(0.0, 255.0) as u8;
                }
            }
        }
    }

    // 3. Radial Patch Healing
    if heal_radius > 1 && heal_x >= 0 && heal_y >= 0 {
        let r2 = heal_radius * heal_radius;
        let outer_r = heal_radius + 4;
        let mut ring_r = 0.0;
        let mut ring_g = 0.0;
        let mut ring_b = 0.0;
        let mut ring_count = 0.0;

        for dy in -outer_r..=outer_r {
            for dx in -outer_r..=outer_r {
                let d2 = dx * dx + dy * dy;
                if d2 > r2 && d2 <= outer_r * outer_r {
                    let sx = (heal_x + dx).clamp(0, (width - 1) as i32) as usize;
                    let sy = (heal_y + dy).clamp(0, (height - 1) as i32) as usize;
                    let s_idx = (sy * width + sx) * 4;
                    ring_r += pixels[s_idx] as f32;
                    ring_g += pixels[s_idx + 1] as f32;
                    ring_b += pixels[s_idx + 2] as f32;
                    ring_count += 1.0;
                }
            }
        }

        if ring_count > 0.0 {
            let avg_r = ring_r / ring_count;
            let avg_g = ring_g / ring_count;
            let avg_b = ring_b / ring_count;

            for dy in -heal_radius..=heal_radius {
                for dx in -heal_radius..=heal_radius {
                    let d2 = dx * dx + dy * dy;
                    if d2 <= r2 {
                        let px = heal_x + dx;
                        let py = heal_y + dy;
                        if px >= 0 && px < width as i32 && py >= 0 && py < height as i32 {
                            let dist_norm = (d2 as f32).sqrt() / (heal_radius as f32);
                            let alpha = (1.0 - dist_norm * dist_norm).clamp(0.0, 1.0);
                            let idx = ((py as usize) * width + (px as usize)) * 4;

                            pixels[idx] = (pixels[idx] as f32 * (1.0 - alpha) + avg_r * alpha)
                                .round()
                                .clamp(0.0, 255.0) as u8;
                            pixels[idx + 1] =
                                (pixels[idx + 1] as f32 * (1.0 - alpha) + avg_g * alpha)
                                    .round()
                                    .clamp(0.0, 255.0) as u8;
                            pixels[idx + 2] =
                                (pixels[idx + 2] as f32 * (1.0 - alpha) + avg_b * alpha)
                                    .round()
                                    .clamp(0.0, 255.0) as u8;
                        }
                    }
                }
            }
        }
    }
}

// ============================================================================
// CHẶNG 1 (B): CAMERA CALIBRATION (RGB PRIMARY) & CHROMATIC ABERRATION DEFRINGE
// ============================================================================

#[inline]
fn rotate_hue_rgb(r: f32, g: f32, b: f32, deg: f32) -> (f32, f32, f32) {
    if deg.abs() < 0.01 {
        return (r, g, b);
    }
    let rad = deg * PI / 180.0;
    let cos_a = rad.cos();
    let sin_a = rad.sin();
    let sqrt3_inv = 1.0 / 3.0_f32.sqrt();

    let m00 = cos_a + (1.0 - cos_a) / 3.0;
    let m01 = (1.0 - cos_a) / 3.0 - sqrt3_inv * sin_a;
    let m02 = (1.0 - cos_a) / 3.0 + sqrt3_inv * sin_a;

    let m10 = (1.0 - cos_a) / 3.0 + sqrt3_inv * sin_a;
    let m11 = cos_a + (1.0 - cos_a) / 3.0;
    let m12 = (1.0 - cos_a) / 3.0 - sqrt3_inv * sin_a;

    let m20 = (1.0 - cos_a) / 3.0 - sqrt3_inv * sin_a;
    let m21 = (1.0 - cos_a) / 3.0 + sqrt3_inv * sin_a;
    let m22 = cos_a + (1.0 - cos_a) / 3.0;

    (
        r * m00 + g * m01 + b * m02,
        r * m10 + g * m11 + b * m12,
        r * m20 + g * m21 + b * m22,
    )
}

#[wasm_bindgen]
pub fn apply_calibration_and_ca(
    pixels: &mut [u8],
    width: u32,
    height: u32,
    red_hue: f32,
    red_sat: f32,
    green_hue: f32,
    green_sat: f32,
    blue_hue: f32,
    blue_sat: f32,
    defringe_purple: f32,
    defringe_green: f32,
) {
    let w = width as usize;
    let h = height as usize;
    if w < 3 || h < 3 || pixels.len() < w * h * 4 {
        return;
    }

    let has_cal = red_hue.abs() > 0.01
        || red_sat.abs() > 0.01
        || green_hue.abs() > 0.01
        || green_sat.abs() > 0.01
        || blue_hue.abs() > 0.01
        || blue_sat.abs() > 0.01;

    if has_cal {
        let (rr, rg, rb) = rotate_hue_rgb(1.0, 0.0, 0.0, red_hue * 0.35);
        let (gr, gg, gb) = rotate_hue_rgb(0.0, 1.0, 0.0, green_hue * 0.35);
        let (br, bg, bb) = rotate_hue_rgb(0.0, 0.0, 1.0, blue_hue * 0.35);

        let rs = 1.0 + red_sat * 0.0065;
        let gs = 1.0 + green_sat * 0.0065;
        let bs = 1.0 + blue_sat * 0.0065;

        for px in pixels.chunks_exact_mut(4) {
            let r = px[0] as f32 / 255.0;
            let g = px[1] as f32 / 255.0;
            let b = px[2] as f32 / 255.0;

            let luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
            let r_s = luma + (r - luma) * rs;
            let g_s = luma + (g - luma) * gs;
            let b_s = luma + (b - luma) * bs;

            let nr = (r_s * rr + g_s * gr + b_s * br).clamp(0.0, 1.0);
            let ng = (r_s * rg + g_s * gg + b_s * bg).clamp(0.0, 1.0);
            let nb = (r_s * rb + g_s * gb + b_s * bb).clamp(0.0, 1.0);

            px[0] = (nr * 255.0 + 0.5) as u8;
            px[1] = (ng * 255.0 + 0.5) as u8;
            px[2] = (nb * 255.0 + 0.5) as u8;
        }
    }

    if defringe_purple > 0.1 || defringe_green > 0.1 {
        let src = pixels.to_vec();
        let p_amt = (defringe_purple / 100.0).clamp(0.0, 1.0);
        let g_amt = (defringe_green / 100.0).clamp(0.0, 1.0);

        for y in 1..(h - 1) {
            for x in 1..(w - 1) {
                let idx = (y * w + x) * 4;
                let r = src[idx] as f32;
                let g = src[idx + 1] as f32;
                let b = src[idx + 2] as f32;

                let mut min_l = 255.0_f32;
                let mut max_l = 0.0_f32;
                for dy in -1..=1 {
                    for dx in -1..=1 {
                        let n_idx =
                            ((y as isize + dy) as usize * w + (x as isize + dx) as usize) * 4;
                        let nl = 0.2126 * src[n_idx] as f32
                            + 0.7152 * src[n_idx + 1] as f32
                            + 0.0722 * src[n_idx + 2] as f32;
                        if nl < min_l {
                            min_l = nl;
                        }
                        if nl > max_l {
                            max_l = nl;
                        }
                    }
                }

                let edge_strength = ((max_l - min_l - 28.0) / 90.0).clamp(0.0, 1.0);
                if edge_strength <= 0.01 {
                    continue;
                }

                let mut nr = r;
                let mut ng = g;
                let mut nb = b;

                if p_amt > 0.0 {
                    let purple_excess = ((r.min(b) - g) / 65.0).clamp(0.0, 1.0);
                    let w_p = edge_strength * purple_excess * p_amt;
                    if w_p > 0.01 {
                        let target = g + (r - g).max(0.0) * 0.15;
                        nr = r + (target - r) * w_p;
                        nb = b + (target - b) * w_p;
                    }
                }

                if g_amt > 0.0 {
                    let rb_max = r.max(b);
                    let green_excess = ((g - rb_max) / 65.0).clamp(0.0, 1.0);
                    let w_g = edge_strength * green_excess * g_amt;
                    if w_g > 0.01 {
                        ng = g + (rb_max - g) * w_g;
                    }
                }

                pixels[idx] = nr.clamp(0.0, 255.0) as u8;
                pixels[idx + 1] = ng.clamp(0.0, 255.0) as u8;
                pixels[idx + 2] = nb.clamp(0.0, 255.0) as u8;
            }
        }
    }
}
#[wasm_bindgen]
pub fn perspective_transform_buffer(
    pixels: &mut [u8],
    width: u32,
    height: u32,
    vertical: f32,   // -100.0 .. 100.0 (chỉnh nghiêng dọc cột nhà)
    horizontal: f32, // -100.0 .. 100.0 (chỉnh nghiêng ngang mặt tiền)
    rotate_deg: f32, // -45.0 .. 45.0 (xoay tinh chỉnh)
    scale: f32,      // 50.0 .. 150.0 (thu phóng bù viền)
) {
    let w = width as usize;
    let h = height as usize;
    if w < 2 || h < 2 || pixels.len() < w * h * 4 {
        return;
    }

    let src = pixels.to_vec();
    let cx = (w as f32) * 0.5;
    let cy = (h as f32) * 0.5;
    let inv_cx = 1.0 / cx.max(1.0);
    let inv_cy = 1.0 / cy.max(1.0);

    let kv = (vertical.clamp(-100.0, 100.0) / 100.0) * 0.42;
    let kh = (horizontal.clamp(-100.0, 100.0) / 100.0) * 0.42;
    let rad = -rotate_deg.clamp(-45.0, 45.0).to_radians();
    let cos_a = rad.cos();
    let sin_a = rad.sin();
    let inv_scale = 100.0 / scale.clamp(50.0, 150.0);

    for y in 0..h {
        let ny0 = (y as f32 - cy) * inv_cy;
        for x in 0..w {
            let nx0 = (x as f32 - cx) * inv_cx;

            // 1. Scale & Rotate quanh tâm ảnh
            let rx = (nx0 * cos_a - ny0 * sin_a) * inv_scale;
            let ry = (nx0 * sin_a + ny0 * cos_a) * inv_scale;

            // 2. Inverse Keystone / Perspective projection
            let denom = (1.0 + kv * ry + kh * rx).max(0.15);
            let sx_norm = rx / denom;
            let sy_norm = ry / denom;

            let sx = sx_norm * cx + cx;
            let sy = sy_norm * cy + cy;

            let dst_idx = (y * w + x) * 4;

            if sx < 0.0 || sy < 0.0 || sx >= (w - 1) as f32 || sy >= (h - 1) as f32 {
                // Vùng ngoài biên: phủ nền tối darkroom đồng nhất
                pixels[dst_idx] = 14;
                pixels[dst_idx + 1] = 17;
                pixels[dst_idx + 2] = 23;
                pixels[dst_idx + 3] = 255;
                continue;
            }

            // 3. Nội suy song tuyến tính (Bilinear interpolation) mượt mà
            let x0 = sx.floor() as usize;
            let y0 = sy.floor() as usize;
            let x1 = x0 + 1;
            let y1 = y0 + 1;
            let fx = sx - x0 as f32;
            let fy = sy - y0 as f32;

            let w00 = (1.0 - fx) * (1.0 - fy);
            let w10 = fx * (1.0 - fy);
            let w01 = (1.0 - fx) * fy;
            let w11 = fx * fy;

            let i00 = (y0 * w + x0) * 4;
            let i10 = (y0 * w + x1) * 4;
            let i01 = (y1 * w + x0) * 4;
            let i11 = (y1 * w + x1) * 4;

            for c in 0..4 {
                let val = src[i00 + c] as f32 * w00
                    + src[i10 + c] as f32 * w10
                    + src[i01 + c] as f32 * w01
                    + src[i11 + c] as f32 * w11;
                pixels[dst_idx + c] = val.round().clamp(0.0, 255.0) as u8;
            }
        }
    }
}
