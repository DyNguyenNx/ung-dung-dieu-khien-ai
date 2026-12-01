// POST /api/chat/react — Thả/gỡ cảm xúc lên 1 tin nhắn trong khung chat
// (migration 016, anh chốt 01/12 "cho thả tim hay like tin nhắn trên chat
// app, có thêm phần thả icon càng tốt").
// Body { message_id, emoji, sender_name? }. Xác thực như POST /api/chat
// (X-Luna-Secret → Mỹ Linh; session → tên + role; sender_name tự khai).
// 1 icon / 1 người / 1 tin: bấm icon khác thì đổi, bấm lại icon đã thả
// thì gỡ. Chỉ ai gửi được vào phòng đó mới thả được (canSendToRoom).
// Trả reactions mới của tin đó.
import { json, err } from '../../_lib/auth.js';
import { canSendToRoom, fetchReactions, REACTION_EMOJIS } from '../../_lib/chat-rooms.js';
import { whoSends } from './index.js';

export async function onRequestPost(context) {
  let body;
  try {
    body = await context.request.json();
  } catch {
    return err('Dữ liệu gửi lên không hợp lệ.', 400);
  }
  const sender = await whoSends(context.env, context.request, body);
  if (!sender) return err('Thiếu tên người gửi (sender_name).', 400);
  const emoji = String(body.emoji || '').trim();
  if (!REACTION_EMOJIS.includes(emoji)) return err('Icon cảm xúc không hợp lệ.', 400);
  const messageId = String(body.message_id || '').trim().slice(0, 100);
  if (!messageId) return err('Thiếu message_id.', 400);
  const msg = await context.env.DB.prepare(
    'SELECT id, room FROM chat_messages WHERE id = ?',
  ).bind(messageId).first();
  if (!msg) return err('Tin nhắn không tồn tại.', 404);
  const perm = await canSendToRoom(context.env, msg.room, sender);
  if (!perm.ok) return err(perm.error, 403);
  const existing = await context.env.DB.prepare(
    'SELECT emoji FROM chat_reactions WHERE message_id = ? AND reactor = ?',
  ).bind(messageId, sender.name).first();
  let action;
  if (existing && existing.emoji === emoji) {
    await context.env.DB.prepare(
      'DELETE FROM chat_reactions WHERE message_id = ? AND reactor = ?',
    ).bind(messageId, sender.name).run();
    action = 'removed';
  } else {
    await context.env.DB.prepare(
      'INSERT OR REPLACE INTO chat_reactions (message_id, reactor, emoji, created_at) VALUES (?, ?, ?, ?)',
    ).bind(messageId, sender.name, emoji, Date.now()).run();
    action = existing ? 'changed' : 'added';
  }
  const reactions = await fetchReactions(context.env, [messageId], sender.name);
  return json({ ok: true, action, message_id: messageId, reactions: reactions[messageId] || [] });
}
