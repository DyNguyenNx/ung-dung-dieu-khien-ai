// POST /api/avatar/upload — Tải ảnh đại diện lên kho của app (01/12/2026,
// anh chốt 17:34 "mỗi tài khoản tự thay đổi avatar của mình").
// Form multipart: file (1 ảnh), who (muse/admin/luna), code (khi who=muse).
// Ảnh lưu vào R2 (binding CHAT_FILES) dưới khóa avatars/<uuid>-<tên file>,
// trả URL tuyệt đối để lưu qua POST /api/avatar/set.
// Chỉ nhận ảnh (image/* hoặc đuôi ảnh), tối đa 5 MB.
// Quyền: muse → mã kết nối còn hiệu lực; admin → session admin hoặc mã PIN
// phòng riêng (requireAdmin); luna → header X-Luna-Secret.
// LƯU Ý (01/12, như /api/chat/upload): formData() của runtime này trả phần
// file thành CHUỖI nên phải tự tách multipart theo byte khi cần.
import { json, err, uuid, lunaSecretOk, requireAdmin } from '../../_lib/auth.js';
import { findLinkByCode } from '../../_lib/muse-links.js';

const MAX_AVATAR_BYTES = 5 * 1024 * 1024;

function safeName(name) {
  return String(name || 'file')
    .replace(/[^\w.\-À-ỹà-ỹ ]+/g, '_')
    .replace(/\s+/g, '_')
    .slice(0, 120) || 'file';
}

function isImage(type, name) {
  const m = String(type || '').toLowerCase();
  const n = String(name || '').toLowerCase();
  return m.startsWith('image/') || /\.(png|jpe?g|gif|webp|avif|bmp|ico)$/.test(n);
}

function indexOfBytes(hay, needle, from) {
  if (!needle.length) return -1;
  outer: for (let i = from; i + needle.length <= hay.length; i++) {
    for (let j = 0; j < needle.length; j++) {
      if (hay[i + j] !== needle[j]) continue outer;
    }
    return i;
  }
  return -1;
}

// Tách multipart theo byte (không qua formData): trả { fields, files }.
function parseMultipartBytes(buf, boundary) {
  const enc = new TextEncoder();
  const dec = new TextDecoder('utf-8');
  const bnd = enc.encode('--' + boundary);
  const fields = new Map();
  const files = new Map();
  let pos = indexOfBytes(buf, bnd, 0);
  if (pos < 0) return { fields, files };
  pos += bnd.length;
  if (buf[pos] === 13 && buf[pos + 1] === 10) pos += 2;
  const hdrEnd = [13, 10, 13, 10];
  const crlfBnd = [13, 10, ...bnd];
  while (pos < buf.length) {
    const he = indexOfBytes(buf, hdrEnd, pos);
    if (he < 0) break;
    const headers = dec.decode(buf.subarray(pos, he));
    const bodyStart = he + 4;
    const next = indexOfBytes(buf, crlfBnd, bodyStart);
    const bodyEnd = next < 0 ? buf.length : next;
    const data = buf.subarray(bodyStart, bodyEnd);
    const nameM = /name="([^"]*)"/.exec(headers);
    const name = nameM ? nameM[1] : '';
    if (name) {
      const fileM = /filename="([^"]*)"/.exec(headers);
      let filename = fileM ? fileM[1] : '';
      if (!filename) {
        const starM = /filename\*\s*=\s*([^;\r\n]+)/i.exec(headers);
        if (starM) {
          try { filename = decodeURIComponent(String(starM[1]).trim().replace(/^[^']*'[^']*'/, '')); } catch { filename = ''; }
        }
      }
      const typeM = /Content-Type:\s*([^\r\n;]+)/i.exec(headers);
      if (filename) {
        files.set(name, {
          filename,
          type: (typeM ? typeM[1].trim() : '') || 'application/octet-stream',
          data,
        });
      } else {
        fields.set(name, dec.decode(data));
      }
    }
    if (next < 0) break;
    pos = next + 2 + bnd.length;
    if (buf[pos] === 45 && buf[pos + 1] === 45) break; // biên kết thúc --
    if (buf[pos] === 13 && buf[pos + 1] === 10) pos += 2;
  }
  return { fields, files };
}

export async function onRequestPost(context) {
  if (!context.env.CHAT_FILES) {
    return err('Chưa cấu hình kho file (R2).', 503);
  }
  const ct = context.request.headers.get('Content-Type') || '';
  const bndM = /multipart\/form-data;\s*boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(ct);
  const boundary = bndM ? String(bndM[1] || bndM[2] || '').trim() : '';
  if (!boundary) {
    return err('Dữ liệu gửi lên không hợp lệ (cần form multipart với file).', 400);
  }
  let rawClone = null;
  try { rawClone = context.request.clone(); } catch { rawClone = null; }
  let file = null; // { name, type, data: Uint8Array }
  let who = '';
  let code = '';
  // Đường 1: formData() có sẵn của runtime.
  try {
    const form = await context.request.formData();
    const f = form.get('file');
    if (f && typeof f !== 'string' && f.name) {
      file = { name: f.name, type: f.type || '', data: new Uint8Array(await f.arrayBuffer()) };
    }
    who = String(form.get('who') || '').trim();
    code = String(form.get('code') || '').trim();
  } catch { /* rơi xuống đường 2 */ }
  // Đường 2: tự tách multipart theo byte (runtime này trả file thành chuỗi).
  if (!file) {
    let buf = null;
    try { buf = new Uint8Array(await (rawClone || context.request).arrayBuffer()); } catch { buf = null; }
    if (!buf) return err('Dữ liệu gửi lên không hợp lệ (cần form multipart với file).', 400);
    const { fields, files } = parseMultipartBytes(buf, boundary);
    const f = files.get('file');
    if (f && f.filename) file = { name: f.filename, type: f.type, data: f.data };
    if (!who) who = String(fields.get('who') || '').trim();
    if (!code) code = String(fields.get('code') || '').trim();
  }
  if (!file || !file.name) return err('Thiếu file tải lên.', 400);
  if (!isImage(file.type, file.name)) return err('Chỉ nhận file ảnh (PNG, JPG, GIF, WebP…).', 400);
  if (file.data.byteLength === 0) return err('File rỗng.', 400);
  if (file.data.byteLength > MAX_AVATAR_BYTES) return err('Ảnh nặng quá 5 MB — chọn ảnh nhẹ hơn.', 413);
  // Xác thực theo đúng tài khoản đổi avatar của mình.
  if (who === 'muse') {
    const row = await findLinkByCode(context.env, code);
    if (!row || row.status !== 'linked') return err('Mã chưa kết nối hoặc đã thu hồi.', 401);
  } else if (who === 'admin') {
    const { response } = await requireAdmin(context.env, context.request);
    if (response) return response;
  } else if (who === 'luna') {
    if (!(await lunaSecretOk(context.env, context.request))) return err('Không có quyền đổi ảnh này.', 403);
  } else {
    return err('Thiếu loại tài khoản (who).', 400);
  }
  const key = `avatars/${uuid()}-${safeName(file.name)}`;
  await context.env.CHAT_FILES.put(key, file.data, {
    httpMetadata: { contentType: file.type || 'application/octet-stream' },
  });
  const origin = new URL(context.request.url).origin;
  return json({
    ok: true,
    url: `${origin}/api/chat/file?key=${encodeURIComponent(key)}`,
    size: file.data.byteLength,
  }, 201);
}
