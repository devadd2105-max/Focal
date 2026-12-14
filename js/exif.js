// Minimal, dependency-free EXIF reader for JPEG, TIFF-based RAW, PNG, WebP and HEIC files. It runs in the browser,
// so the photo never has to leave the page. Only the tags Focal uses are read.

const TYPE_SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };

function readValue(dv, tiff, le, type, count, valOff) {
  const size = (TYPE_SIZE[type] || 1) * count, base = size <= 4 ? valOff : tiff + dv.getUint32(valOff, le);
  if (base + size > dv.byteLength) return null;
  const out = [];
  for (let i = 0; i < count; i++) {
    const p = base + i * (TYPE_SIZE[type] || 1);
    switch (type) {
      case 1: case 7: out.push(dv.getUint8(p)); break;
      case 2: out.push(dv.getUint8(p)); break;
      case 3: out.push(dv.getUint16(p, le)); break;
      case 4: out.push(dv.getUint32(p, le)); break;
      case 9: out.push(dv.getInt32(p, le)); break;
      case 5: { const d = dv.getUint32(p + 4, le); out.push(d ? dv.getUint32(p, le) / d : 0); break; }
      case 10: { const d = dv.getInt32(p + 4, le); out.push(d ? dv.getInt32(p, le) / d : 0); break; }
      default: return null;
    }
  }
  if (type === 2) { let s = ''; for (const c of out) { if (!c) break; s += String.fromCharCode(c); } return s.trim(); }
  return count === 1 ? out[0] : out;
}

function readIfd(dv, tiff, le, off, into) {
  if (off + 2 > dv.byteLength) return;
  const n = dv.getUint16(off, le);
  for (let i = 0; i < n; i++) {
    const e = off + 2 + i * 12; if (e + 12 > dv.byteLength) break;
    const tag = dv.getUint16(e, le), type = dv.getUint16(e + 2, le), count = dv.getUint32(e + 4, le);
    if (count > 4096) continue;
    const v = readValue(dv, tiff, le, type, count, e + 8);
    if (v !== null && v !== undefined) into[tag] = v;
  }
}

/** Finds the TIFF block that holds EXIF, in JPEG, TIFF-based RAW, PNG, WebP or HEIC data. Returns its offset or -1. */
function findTiff(dv) {
  const isTiff = (p) => p >= 0 && p + 8 <= dv.byteLength && ((dv.getUint16(p) === 0x4949 && dv.getUint16(p + 2) === 0x2A00) || (dv.getUint16(p) === 0x4D4D && dv.getUint16(p + 2) === 0x002A));
  if (dv.getUint16(0) === 0xFFD8) {
    let p = 2;
    while (p + 10 < dv.byteLength) {
      if (dv.getUint8(p) !== 0xFF) break;
      const marker = dv.getUint8(p + 1), len = dv.getUint16(p + 2);
      if (marker === 0xDA) break;
      if (marker === 0xE1 && dv.getUint32(p + 4) === 0x45786966 && dv.getUint16(p + 8) === 0) return isTiff(p + 10) ? p + 10 : -1;
      p += 2 + len;
    }
    return -1;
  }
  if (isTiff(0)) return 0;
  // PNG eXIf, WebP EXIF and HEIC keep a bare TIFF block behind a short marker.
  const png = dv.getUint32(0) === 0x89504E47, webp = dv.getUint32(0) === 0x52494646 && dv.getUint32(8) === 0x57454250, heic = dv.getUint32(4) === 0x66747970;
  if (!png && !webp && !heic) return -1;
  for (let p = 8; p + 14 < dv.byteLength; p++) {
    const tag = dv.getUint32(p);
    if (png && tag === 0x65584966 && isTiff(p + 4)) return p + 4; // eXIf
    if (webp && tag === 0x45584946) { if (isTiff(p + 8)) return p + 8; if (isTiff(p + 14)) return p + 14; } // EXIF
    if (heic && tag === 0x45786966 && dv.getUint16(p + 4) === 0 && isTiff(p + 6)) return p + 6; // Exif\0\0
  }
  return -1;
}

/** Returns normalised photo details, or null if the file has no EXIF block. */
export function parseExif(buf) {
  const dv = new DataView(buf instanceof ArrayBuffer ? buf : buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  if (dv.byteLength < 12) return null;
  const tiff = findTiff(dv); if (tiff < 0) return null;
  const le = dv.getUint16(tiff) === 0x4949, t0 = {}, t1 = {};
  readIfd(dv, tiff, le, tiff + dv.getUint32(tiff + 4, le), t0);
  if (t0[0x8769] !== undefined) readIfd(dv, tiff, le, tiff + t0[0x8769], t1);
  return normalise(t0, t1);
}

const PROGRAMS = ['unknown', 'manual', 'program', 'aperture priority', 'shutter priority', 'creative', 'action', 'portrait', 'landscape'];
const METERING = { 1: 'average', 2: 'centre-weighted', 3: 'spot', 4: 'multi-spot', 5: 'pattern (whole frame)', 6: 'partial' };

const PHONE = /iphone|ipad|pixel|galaxy|^sm-|redmi|xiaomi|poco|oneplus|oppo|vivo|huawei|honor|realme|motorola|moto |nokia|xperia|nothing|asus_|phone|^cph\d|^rmx\d/i;
const PHONE_MAKE = /^(apple|google|samsung|xiaomi|oneplus|oppo|vivo|huawei|honor|realme|motorola|nothing)\b/i;
const CAMERA = /canon|nikon|^sony.*(ilce|ilme|dsc|slt|nex|zv)|ilce-|fujifilm|olympus|om digital|om-?system|panasonic|leica|pentax|ricoh|hasselblad|sigma|phase one/i;
const ACTION = /gopro|dji|insta360/i;

/** What kind of device a make and model point to. */
export function deviceType(make = '', model = '') {
  const both = `${make} ${model}`.trim();
  if (!both) return null;
  if (ACTION.test(both)) return 'action camera or drone';
  if (PHONE.test(model) || PHONE.test(both)) return 'phone';
  if (CAMERA.test(both)) return 'camera';
  return PHONE_MAKE.test(make) ? 'phone' : 'unknown device';
}

/** "2026:12:14 09:47:05" becomes "14 Dec 2026, 09:47". The camera's own clock, shown as written. */
export function formatDate(d, offset) {
  const m = /^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d)/.exec(d || '');
  if (!m || m[1] === '0000' || !+m[2] || +m[2] > 12) return null;
  const month = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+m[2] - 1];
  return `${+m[3]} ${month} ${m[1]}, ${m[4]}:${m[5]}${/^[+-]\d\d:\d\d$/.test(offset || '') ? ` (UTC${offset})` : ''}`;
}

function normalise(a, b) {
  const num = (v) => (typeof v === 'number' && isFinite(v) && v > 0 ? v : null);
  const str = (v) => (typeof v === 'string' && v ? v : null);
  const flash = b[0x9209], make = str(a[0x010F]) || '', model = str(a[0x0110]) || '';
  // many cameras repeat the maker's name inside the model name
  const name = model.toLowerCase().startsWith(make.split(' ')[0].toLowerCase()) && make ? model : [make, model].filter(Boolean).join(' ');
  const out = {
    source: 'exif',
    camera: name.replace(/\s+/g, ' ').trim() || null,
    device: deviceType(make, model),
    software: str(a[0x0131]),
    lens: str(b[0xA434]),
    shutter: num(b[0x829A]),
    aperture: num(b[0x829D]),
    iso: num(Array.isArray(b[0x8827]) ? b[0x8827][0] : b[0x8827]),
    focal: num(b[0x920A]),
    focal35: num(b[0xA405]),
    ev: typeof b[0x9204] === 'number' ? b[0x9204] : null,
    wb: b[0xA403] === 0 ? 'auto' : b[0xA403] === 1 ? 'manual' : null,
    flash: typeof flash === 'number' ? !!(flash & 1) : null,
    program: PROGRAMS[b[0x8822]] || null,
    exposureMode: ['auto', 'manual', 'auto bracket'][b[0xA402]] || null,
    metering: METERING[b[0x9207]] || null,
    orientation: a[0x0112] || 1,
    date: str(b[0x9003]) || str(a[0x0132]),
    modified: str(a[0x0132]),
    offset: str(b[0x9011]),
    location: a[0x8825] !== undefined, // only that a GPS block exists; the coordinates are never read
  };
  const found = ['shutter', 'aperture', 'iso', 'focal', 'ev', 'wb', 'flash'].filter((k) => out[k] !== null).length;
  return found || out.camera || out.date ? out : null;
}

/** How the exposure was controlled, in plain words, or null when the file does not say. */
export function shootingMode(s) {
  if (!s) return null;
  const hand = s.program === 'manual' || s.exposureMode === 'manual';
  if (hand) return s.device === 'phone' ? 'Manual / Pro mode' : 'Manual';
  if (s.program === 'aperture priority' || s.program === 'shutter priority') return s.program[0].toUpperCase() + s.program.slice(1);
  if (s.program === 'program') return s.device === 'phone' ? 'Automatic' : 'Program auto';
  return s.exposureMode === 'auto' ? 'Automatic' : null;
}

export function formatShutter(s) {
  if (!s) return '–';
  return s >= 0.4 ? `${+s.toFixed(1)} s` : `1/${Math.round(1 / s)} s`;
}
