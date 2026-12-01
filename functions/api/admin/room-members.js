// /api/admin/room-members — Quản lý người được mời vào phòng riêng của
// Sếp Dy (01/12/2026). Chỉ admin (session admin hoặc mã PIN phòng riêng).
// GET ?room=sep-dy — danh sách người được mời.
// POST { room, member_name } — mời 1 người (chỉ phòng 'sep-dy' ở đợt 1).
// DELETE ?room=sep-dy&member=<tên> — thu hồi lời mời.
import { json, err, requireAdmin } from '../../_lib/auth.js';

export async function onRequestGet(context) {
  const { response } = await requireAdmin(context.env, context.request);
  if (response) return response;
  const room = String(new URL(context.request.url).searchParams.get('room') || 'sep-dy').trim();
  if (room !== 'sep-dy') return err('Đợt 1 chỉ quản lý lời mời phòng sep-dy.', 400);
  const { results } = await context.env.DB.prepare(
    'SELECT room, member_name, invited_by, created_at FROM room_members WHERE room = ? ORDER BY created_at ASC',
  ).bind(room).all();
  return json({ ok: true, room, members: results || [] });
}

export async function onRequestPost(context) {
  const { user, response } = await requireAdmin(context.env, context.request);
  if (response) return response;
  let body;
  try {
    body = await context.request.json();
  } catch {
    return err('Dữ liệu gửi lên không hợp lệ.', 400);
  }
  const room = String(body.room || '').trim();
  const member = String(body.member_name || '').trim();
  if (room !== 'sep-dy') return err('Đợt 1 chỉ mời vào phòng sep-dy.', 400);
  if (!member) return err('Thiếu tên người được mời (member_name).', 400);
  if (member.length > 100) return err('Tên dài quá 100 ký tự.', 400);
  await context.env.DB.prepare(
    'INSERT OR IGNORE INTO room_members (room, member_name, invited_by, created_at) VALUES (?, ?, ?, ?)',
  ).bind(room, member, user.name || 'Admin', Date.now()).run();
  return json({ ok: true, room, member_name: member }, 201);
}

export async function onRequestDelete(context) {
  const { response } = await requireAdmin(context.env, context.request);
  if (response) return response;
  const url = new URL(context.request.url);
  const room = String(url.searchParams.get('room') || '').trim();
  const member = String(url.searchParams.get('member') || '').trim();
  if (room !== 'sep-dy' || !member) return err('Thiếu room hoặc member.', 400);
  await context.env.DB.prepare('DELETE FROM room_members WHERE room = ? AND member_name = ?')
    .bind(room, member).run();
  return json({ ok: true, room, member_name: member });
}
