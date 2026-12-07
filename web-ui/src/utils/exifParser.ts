export interface PhotoExifInfo {
  cameraMake?: string;
  cameraModel?: string;
  lensModel?: string;
  iso?: string;
  fNumber?: string;
  exposureTime?: string;
  focalLength?: string;
  dateTimeOriginal?: string;
  software?: string;
  fileSizeText?: string;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function readAscii(view: DataView, offset: number, length: number): string {
  let out = '';
  const max = Math.min(view.byteLength, offset + length);
  for (let i = offset; i < max; i++) {
    const code = view.getUint8(i);
    if (code === 0) break;
    if (code >= 32 && code <= 126) {
      out += String.fromCharCode(code);
    }
  }
  return out.trim();
}

function readRational(view: DataView, offset: number, littleEndian: boolean): number | null {
  if (offset + 8 > view.byteLength) return null;
  const num = view.getUint32(offset, littleEndian);
  const den = view.getUint32(offset + 4, littleEndian);
  if (den === 0) return null;
  return num / den;
}

function formatShutterSpeed(sec: number): string {
  if (sec >= 1) return `${Number(sec.toFixed(1))}s`;
  const denom = Math.round(1 / sec);
  return denom > 1 ? `1/${denom}s` : `${sec.toFixed(2)}s`;
}

export async function extractExifFromFile(file: File): Promise<PhotoExifInfo> {
  const info: PhotoExifInfo = {
    fileSizeText: formatBytes(file.size),
  };

  try {
    // Chỉ đọc 128KB đầu tiên của file để lấy header EXIF cực nhanh
    const slice = file.slice(0, 131072);
    const buffer = await slice.arrayBuffer();
    const view = new DataView(buffer);

    if (view.byteLength < 12) return info;

    // Kiểm tra JPEG SOI marker (0xFFD8)
    if (view.getUint16(0, false) !== 0xffd8) return info;

    let offset = 2;
    while (offset + 4 < view.byteLength) {
      const marker = view.getUint16(offset, false);
      offset += 2;

      if (marker === 0xffe1) {
        // APP1 segment
        const length = view.getUint16(offset, false);
        const exifHeader = readAscii(view, offset + 2, 6);
        if (exifHeader === 'Exif') {
          const tiffStart = offset + 8;
          parseTiffExif(view, tiffStart, info);
        }
        offset += length;
      } else if ((marker & 0xff00) === 0xff00) {
        if (marker === 0xffda || marker === 0xffd9) break;
        const segLen = view.getUint16(offset, false);
        offset += segLen;
      } else {
        break;
      }
    }
  } catch {
    // Bỏ qua nếu ảnh không chứa EXIF (PNG, WebP, ảnh tải từ mạng)
  }

  return info;
}

function parseTiffExif(view: DataView, tiffStart: number, info: PhotoExifInfo) {
  if (tiffStart + 8 > view.byteLength) return;

  const endianMark = view.getUint16(tiffStart, false);
  const littleEndian = endianMark === 0x4949; // 'II'
  if (!littleEndian && endianMark !== 0x4d4d) return; // 'MM'

  const firstIfdOffset = view.getUint32(tiffStart + 4, littleEndian);
  let exifSubIfdOffset: number | null = null;

  const readIfd = (ifdOffset: number) => {
    const dirStart = tiffStart + ifdOffset;
    if (dirStart + 2 > view.byteLength) return;
    const entryCount = view.getUint16(dirStart, littleEndian);

    for (let i = 0; i < entryCount; i++) {
      const entryOffset = dirStart + 2 + i * 12;
      if (entryOffset + 12 > view.byteLength) break;

      const tag = view.getUint16(entryOffset, littleEndian);
      const type = view.getUint16(entryOffset + 2, littleEndian);
      const count = view.getUint32(entryOffset + 4, littleEndian);
      const valueOffsetField = entryOffset + 8;

      const getDataOffset = (byteSize: number) => {
        if (byteSize <= 4) return valueOffsetField;
        const rel = view.getUint32(valueOffsetField, littleEndian);
        return tiffStart + rel;
      };

      if (tag === 0x010f && type === 2) {
        // Make
        info.cameraMake = readAscii(view, getDataOffset(count), count);
      } else if (tag === 0x0110 && type === 2) {
        // Model
        info.cameraModel = readAscii(view, getDataOffset(count), count);
      } else if (tag === 0x0131 && type === 2) {
        // Software
        info.software = readAscii(view, getDataOffset(count), count);
      } else if (tag === 0x8769) {
        // ExifIFD Pointer
        exifSubIfdOffset = view.getUint32(valueOffsetField, littleEndian);
      } else if (tag === 0x829a && type === 5) {
        // ExposureTime
        const val = readRational(view, getDataOffset(8), littleEndian);
        if (val && val > 0) info.exposureTime = formatShutterSpeed(val);
      } else if (tag === 0x829d && type === 5) {
        // FNumber
        const val = readRational(view, getDataOffset(8), littleEndian);
        if (val && val > 0) info.fNumber = `f/${Number(val.toFixed(1))}`;
      } else if (tag === 0x8827 && type === 3) {
        // ISOSpeedRatings
        const iso = view.getUint16(valueOffsetField, littleEndian);
        if (iso > 0) info.iso = `ISO ${iso}`;
      } else if (tag === 0x9003 && type === 2) {
        // DateTimeOriginal
        info.dateTimeOriginal = readAscii(view, getDataOffset(count), count);
      } else if (tag === 0x920a && type === 5) {
        // FocalLength
        const val = readRational(view, getDataOffset(8), littleEndian);
        if (val && val > 0) info.focalLength = `${Math.round(val)}mm`;
      } else if (tag === 0xa434 && type === 2) {
        // LensModel
        info.lensModel = readAscii(view, getDataOffset(count), count);
      }
    }
  };

  readIfd(firstIfdOffset);
  if (exifSubIfdOffset !== null) {
    readIfd(exifSubIfdOffset);
  }
}