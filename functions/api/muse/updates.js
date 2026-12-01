// GET /api/muse/updates?code=… — Muse đã kết nối hỏi "có việc mới cho tôi
// không" (30/11/2026, theo phác thảo Word "Bước kết nối Muse" đã duyệt).
// App KHÔNG đẩy thẳng vào Muse được (không có kênh đẩy riêng) — cơ chế là
// Muse hỏi, app trả ngay. Mỗi lần hỏi cập nhật last_seen_at = giờ hỏi.
// Việc mới = nhiệm vụ + tin Hộp thư giao cho đúng staff_name gắn với mã,
// có created_at (tin nhắn: updated_at khi Luna trả lời) sau lần hỏi trước.
// - new_tasks: nhiệm vụ xây kênh (kenh/truyen/anh) — không tính tin nhắn,
  // không tính nhiệm vụ cũ web/page/designweb (đã ẩn khỏi app từ 01/12).
// - new_messages: tin hộp thư feature='chat' mà Luna đã trả lời
//   (status='review', updated_at sau lần hỏi trước) — tin nhân viên tự gửi
//   cho Luna không tính là việc mới của Muse.
// Mã sai / chưa kết nối / đã thu hồi → 401.
import { json, err } from '../../_lib/auth.js';
import { findLinkByCode } from '../../_lib/muse-links.js';

export async function onRequestGet(context) {
  const url = new URL(context.request.url);
  const row = await findLinkByCode(context.env, url.searchParams.get('code'));
  if (!row || row.status !== 'linked') {
    return err('Mã chưa kết nối hoặc đã thu hồi.', 401);
  }
  const baselineMs = row.last_seen_at || row.connected_at || 0;
  const baselineIso = new Date(baselineMs).toISOString();
  const name = row.staff_name;
  const { results: newTasks } = await context.env.DB.prepare(
    `SELECT id, feature, title, status, created_at FROM tasks
     WHERE assignee_name = ? AND feature IN ('kenh','truyen','anh') AND created_at > ?
     ORDER BY created_at ASC LIMIT 50`,
  ).bind(name, baselineIso).all();
  const { results: newMessages } = await context.env.DB.prepare(
    `SELECT id, title, status, created_at, updated_at, result_text FROM tasks
     WHERE assignee_name = ? AND feature = 'chat' AND status = 'review' AND updated_at > ?
     ORDER BY updated_at ASC LIMIT 50`,
  ).bind(name, baselineIso).all();
  const now = Date.now();
  await context.env.DB.prepare('UPDATE muse_links SET last_seen_at = ? WHERE id = ?')
    .bind(now, row.id).run();
  const tasks = newTasks || [];
  const messages = newMessages || [];
  return json({
    ok: true,
    staff_name: name,
    has_new: tasks.length > 0 || messages.length > 0,
    new_tasks: tasks,
    new_messages: messages,
    last_seen_at: new Date(now).toISOString(),
  });
}
