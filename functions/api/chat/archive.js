// GET /api/chat/archive?room=<phòng> — Kho lưu trữ kiểu Zalo (01/12/2026):
// toàn bộ file đã gửi trong phòng, chia mục Ảnh & video / File / Link.
// Bấm 1 mục trong app sẽ nhảy tới đúng tin gốc (client dùng message_id).
// Đọc công khai như GET /api/chat (client chỉ mở kho của phòng mình được vào).
import { json, err } from '../../_lib/auth.js';
import { parseRoom, chatMessageRow } from '../../_lib/chat-rooms.js';

export async function onRequestGet(context) {
  const url = new URL(context.request.url);
  const room = String(url.searchParams.get('room') || '').trim();
  if (!parseRoom(room)) return err('Thiếu room hoặc phòng không hợp lệ.', 400);
  const { results } = await context.env.DB.prepare(
    "SELECT * FROM chat_messages WHERE room = ? AND attachment IS NOT NULL ORDER BY created_at ASC LIMIT 500",
  ).bind(room).all();
  const items = (results || []).map(chatMessageRow).filter((m) => m.attachment).map((m) => ({
    message_id: m.id,
    kind: m.attachment.kind,
    name: m.attachment.name,
    url: m.attachment.url,
    size: m.attachment.size || 0,
    sender_name: m.sender_name,
    sender_kind: m.sender_kind,
    created_at: m.created_at,
  }));
  return json({
    ok: true,
    room,
    images: items.filter((i) => i.kind === 'image'),
    videos: items.filter((i) => i.kind === 'video'),
    files: items.filter((i) => i.kind === 'file'),
    links: items.filter((i) => i.kind === 'link'),
    total: items.length,
  });
}
