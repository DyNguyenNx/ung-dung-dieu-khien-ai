// GET /api/tasks/:id/scenes — Các cảnh (nhiệm vụ con) của 1 video dài,
// sắp xếp theo payload.scene.index. Khách link dùng được (optionalAuth);
// nhiệm vụ page vẫn chỉ admin.
import { json, err, optionalAuth } from '../../../_lib/auth.js';
import { taskRow, loadTask } from '../../../_lib/task-row.js';

export async function onRequestGet(context) {
  const { user } = await optionalAuth(context.env, context.request);
  const parent = await loadTask(context.env, context.params.id);
  if (!parent) return err('Không tìm thấy nhiệm vụ.', 404);
  if (parent.feature === 'page' && (!user || user.role !== 'admin')) {
    return err('Chăm sóc page chỉ Admin dùng.', 403);
  }
  const { results } = await context.env.DB.prepare(
    `SELECT t.*, u.name AS user_name, u.email AS user_email
     FROM tasks t JOIN users u ON u.id = t.user_id
     WHERE t.parent_task_id = ?
     ORDER BY CAST(json_extract(t.payload, '$.scene.index') AS INTEGER) ASC, t.created_at ASC`,
  ).bind(context.params.id).all();
  return json({ ok: true, scenes: (results || []).map(taskRow) });
}
