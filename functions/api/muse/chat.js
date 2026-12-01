// POST /api/muse/chat — Muse đã kết nối gửi tin vào khung chat (01/12/2026).
// Body { code, room, body, attachment? }.
// - Xác thực bằng mã kết nối (findLinkByCode, status phải 'linked').
// - Phòng được gửi: 'chung' (mọi Muse đã nối) / 'rieng:<tên>' (chỉ tin riêng
//   của chính Muse đó với Mỹ Linh) / 'sep-dy' (chỉ khi anh Dy đã mời).
// - Không đụng last_seen_at: gửi tin không làm trôi trạng thái "tin mới"
//   (chỉ lần hỏi /api/muse/updates mới cập nhật last_seen_at).
// - Tin của chính Muse đó không hiện lại trong new_chat của /api/muse/updates.
import { json, err, uuid } from '../../_lib/auth.js';
import { findLinkByCode } from '../../_lib/muse-links.js';
import { parseRoom, canSendToRoom, chatMessageRow, validAttachment, MAX_CHAT_BODY } from '../../_lib/chat-rooms.js';

export async function onRequestPost(context) {
  let body;
  try {
    body = await context.request.json();
  } catch {
    return err('Dữ liệu gửi lên không hợp lệ.', 400);
  }
  const row = await findLinkByCode(context.env, body.code);
  if (!row || row.status !== 'linked') {
    return err('Mã chưa kết nối hoặc đã thu hồi.', 401);
  }
  const room = String(body.room || '').trim();
  if (!parseRoom(room)) return err('Phòng không hợp lệ.', 400);
  const text = String(body.body || '').trim();
  const attachment = validAttachment(body.attachment);
  if (!text && !attachment) return err('Tin nhắn trống — nhập nội dung hoặc đính kèm file.', 400);
  if (text.length > MAX_CHAT_BODY) return err(`Tin nhắn dài quá ${MAX_CHAT_BODY} ký tự.`, 400);
  const sender = { kind: 'muse', name: row.staff_name };
  const perm = await canSendToRoom(context.env, room, sender);
  if (!perm.ok) return err(perm.error, 403);
  const now = Date.now();
  const id = uuid();
  await context.env.DB.prepare(
    'INSERT INTO chat_messages (id, room, sender_kind, sender_name, body, attachment, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  ).bind(id, room, 'muse', row.staff_name, text, attachment ? JSON.stringify(attachment) : null, now).run();
  const saved = await context.env.DB.prepare('SELECT * FROM chat_messages WHERE id = ?').bind(id).first();
  return json({ ok: true, message: chatMessageRow(saved) }, 201);
}
