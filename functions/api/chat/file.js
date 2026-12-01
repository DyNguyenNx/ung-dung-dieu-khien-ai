// GET /api/chat/file?key=<khóa R2> — Đọc file đã tải lên khung chat (01/12/2026).
// File lưu trong R2 (binding CHAT_FILES). Đọc công khai như tin chat
// (client chỉ mở file của phòng mình được vào).
import { err } from '../../_lib/auth.js';

export async function onRequestGet(context) {
  if (!context.env.CHAT_FILES) {
    return err('Chưa cấu hình kho file (R2).', 503);
  }
  const key = String(new URL(context.request.url).searchParams.get('key') || '');
  if (!key || (!key.startsWith('chat/') && !key.startsWith('avatars/')) || key.includes('..')) {
    return err('Khóa file không hợp lệ.', 400);
  }
  const obj = await context.env.CHAT_FILES.get(key);
  if (!obj) return err('Không tìm thấy file.', 404);
  const headers = new Headers();
  obj.writeHttpMetadata(headers);
  headers.set('Cache-Control', 'public, max-age=86400');
  const name = key.split('/').pop() || 'file';
  headers.set('Content-Disposition', `inline; filename="${encodeURIComponent(name)}"`);
  return new Response(obj.body, { headers });
}
