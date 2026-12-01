// POST /api/chat/upload — Tải file từ máy tính lên kho của app (01/12/2026).
// Form multipart: file (1 file/lần gọi), room, sender_name (khách link).
// File lưu vào R2 (binding CHAT_FILES; preview dùng bucket chat-files-preview,
// production dùng chat-files — xem wrangler.toml). Trả URL để gửi kèm tin nhắn.
// Giới hạn 100 MB/file (giới hạn request của Functions); lớn hơn thì chia nhỏ.
// Chưa có binding R2 thì trả 503 kèm hướng dẫn (không rớt 500 khó hiểu).
// Quyền gửi file = quyền gửi tin vào phòng đó (xem _lib/chat-rooms.js).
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

export async function onRequestPost(context) {
  if (!context.env.CHAT_FILES) {
    return err('Chưa cấu hình kho file (R2) — tạo bucket chat-files và gắn binding CHAT_FILES trên Dashboard rồi triển khai lại.', 503);
  }
  let form;
  try {
    form = await context.request.formData();
  } catch {
    return err('Dữ liệu gửi lên không hợp lệ (cần form multipart với file).', 400);
  }
  const file = form.get('file');
  if (!file || typeof file === 'string' || !file.name) {
    // Chẩn đoán tạm (01/12): QA báo tải file lỗi đúng câu này dù client đã
    // chọn file — ghi lại nội dung form thật nhận được để tìm nguyên nhân.
    const dbg = [];
    try {
      for (const [k, v] of form.entries()) {
        dbg.push(k + ':' + typeof v + ':' + (v && v.name ? 'file:' + v.name + ':' + v.size : String(v).slice(0, 40)));
      }
    } catch (e) { dbg.push('iter-err:' + e.message); }
    return err('Thiếu file tải lên. [debug ct=' + (context.request.headers.get('Content-Type') || '') + ' keys=' + dbg.join(' | ') + ']', 400);
  }
  const room = String(form.get('room') || '').trim();
  if (!parseRoom(room)) return err('Phòng không hợp lệ.', 400);
  // Xác thực người gửi (giống POST /api/chat).
  let sender = null;
  if (await lunaSecretOk(context.env, context.request)) {
    sender = { kind: 'luna', name: 'Mỹ Linh' };
  } else {
    const { user } = await optionalAuth(context.env, context.request);
    if (user) sender = { kind: user.role === 'admin' ? 'admin' : 'muse', name: user.name };
    else {
      const name = String(form.get('sender_name') || '').trim();
      if (name) sender = { kind: isAdminName(name) ? 'admin' : 'muse', name: name.slice(0, 100) };
    }
  }
  if (!sender) return err('Thiếu tên người gửi (sender_name).', 400);
  const perm = await canSendToRoom(context.env, room, sender);
  if (!perm.ok) return err(perm.error, 403);
  const buf = await file.arrayBuffer();
  if (buf.byteLength === 0) return err('File rỗng.', 400);
  if (buf.byteLength > MAX_UPLOAD_BYTES) return err('File nặng quá 100 MB — hãy nén nhỏ lại hoặc chia nhỏ file.', 413);
  const key = `chat/${room.replace(':', '-')}/${uuid()}-${safeName(file.name)}`;
  await context.env.CHAT_FILES.put(key, buf, {
    httpMetadata: { contentType: file.type || 'application/octet-stream' },
  });
  const kind = kindOf(file.type, file.name);
  return json({
    ok: true,
    attachment: {
      kind,
      name: file.name.slice(0, 200),
      url: `/api/chat/file?key=${encodeURIComponent(key)}`,
      size: buf.byteLength,
    },
  }, 201);
}
