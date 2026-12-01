// POST /api/chat/upload — Tải file từ máy tính lên kho của app (01/12/2026).
// Form multipart: file (1 file/lần gọi), room, sender_name (khách link).
// File lưu vào R2 (binding CHAT_FILES; preview dùng bucket chat-files-preview,
// production dùng chat-files — xem wrangler.toml). Trả URL để gửi kèm tin nhắn.
// Giới hạn 100 MB/file (giới hạn request của Functions); lớn hơn thì chia nhỏ.
// Chưa có binding R2 thì trả 503 kèm hướng dẫn (không rớt 500 khó hiểu).
// Quyền gửi file = quyền gửi tin vào phòng đó (xem _lib/chat-rooms.js).
// LƯU Ý (01/12, kiểm chứng bằng curl + trình duyệt thật): formData() của
// runtime này trả phần file thành CHUỖI (nội dung file) thay vì đối tượng File
// nên form.get('file') luôn rớt nhánh "Thiếu file tải lên." — vì vậy endpoint
// tự tách multipart theo byte (đường 2) khi formData() không cho ra File thật.
import { json, err, uuid, lunaSecretOk, optionalAuth } from '../../_lib/auth.js';
import { parseRoom, isAdminName, canSendToRoom, MAX_UPLOAD_BYTES } from '../../_lib/chat-rooms.js';

function kindOf(mime, name) {
  const m = String(mime || '').toLowerCase();
  const n = String(name || '').toLowerCase();
  if (m.startsWith('image/') || /\.(png|jpe?g|gif|webp|avif|svg|bmp|ico)$/.test(n)) return 'image';
  if (m.startsWith('video/') || /\.(mp4|webm|mov|m4v|avi|mkv)$/.test(n)) return 'video';
  return 'file';
}

function safeName(name) {
  return String(name || 'file')
    .replace(/[^\w.\-À-ỹà-ỹ ]+/g, '_')
    .replace(/\s+/g, '_')
    .slice(0, 120) || 'file';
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
// fields: Map tên -> chuỗi; files: Map tên -> { filename, type, data }.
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
    return err('Chưa cấu hình kho file (R2) — tạo bucket chat-files và gắn binding CHAT_FILES trên Dashboard rồi triển khai lại.', 503);
  }
  const ct = context.request.headers.get('Content-Type') || '';
  const bndM = /multipart\/form-data;\s*boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(ct);
  const boundary = bndM ? String(bndM[1] || bndM[2] || '').trim() : '';
  if (!boundary) {
    return err('Dữ liệu gửi lên không hợp lệ (cần form multipart với file).', 400);
  }
  // Clone trước khi đọc body để còn đường tách tay khi formData() hỏng.
  let rawClone = null;
  try { rawClone = context.request.clone(); } catch { rawClone = null; }
  let file = null; // { name, type, data: Uint8Array }
  let room = '';
  let senderName = '';
  // Đường 1: formData() có sẵn của runtime.
  try {
    const form = await context.request.formData();
    const f = form.get('file');
    if (f && typeof f !== 'string' && f.name) {
      file = { name: f.name, type: f.type || '', data: new Uint8Array(await f.arrayBuffer()) };
    }
    room = String(form.get('room') || '').trim();
    senderName = String(form.get('sender_name') || '').trim();
  } catch { /* rơi xuống đường 2 */ }
  // Đường 2: tự tách multipart theo byte (runtime này trả file thành chuỗi).
  if (!file) {
    let buf = null;
    try { buf = new Uint8Array(await (rawClone || context.request).arrayBuffer()); } catch { buf = null; }
    if (!buf) return err('Dữ liệu gửi lên không hợp lệ (cần form multipart với file).', 400);
    const { fields, files } = parseMultipartBytes(buf, boundary);
    const f = files.get('file');
    if (f && f.filename) file = { name: f.filename, type: f.type, data: f.data };
    if (!room) room = String(fields.get('room') || '').trim();
    if (!senderName) senderName = String(fields.get('sender_name') || '').trim();
  }
  if (!file || !file.name) {
    return err('Thiếu file tải lên.', 400);
  }
  if (!parseRoom(room)) return err('Phòng không hợp lệ.', 400);
  // Xác thực người gửi (giống POST /api/chat).
  let sender = null;
  if (await lunaSecretOk(context.env, context.request)) {
    sender = { kind: 'luna', name: 'Mỹ Linh' };
  } else {
    const { user } = await optionalAuth(context.env, context.request);
    if (user) sender = { kind: user.role === 'admin' ? 'admin' : 'muse', name: user.name };
    else if (senderName) sender = { kind: isAdminName(senderName) ? 'admin' : 'muse', name: senderName.slice(0, 100) };
  }
  if (!sender) return err('Thiếu tên người gửi (sender_name).', 400);
  const perm = await canSendToRoom(context.env, room, sender);
  if (!perm.ok) return err(perm.error, 403);
  if (file.data.byteLength === 0) return err('File rỗng.', 400);
  if (file.data.byteLength > MAX_UPLOAD_BYTES) return err('File nặng quá 100 MB — hãy nén nhỏ lại hoặc chia nhỏ file.', 413);
  const key = `chat/${room.replace(':', '-')}/${uuid()}-${safeName(file.name)}`;
  await context.env.CHAT_FILES.put(key, file.data, {
    httpMetadata: { contentType: file.type || 'application/octet-stream' },
  });
  const kind = kindOf(file.type, file.name);
  return json({
    ok: true,
    attachment: {
      kind,
      name: file.name.slice(0, 200),
      url: `/api/chat/file?key=${encodeURIComponent(key)}`,
      size: file.data.byteLength,
    },
  }, 201);
}
