// POST /api/projects/:id/library/:itemId/attach — Gắn 1 mục kho (cảnh /
// ảnh tham chiếu / giọng mẫu) vào 1 nhiệm vụ: reuse_count + 1. Frontend tự
// gắn file_ref vào payload nhiệm vụ sau khi gọi endpoint này.
// Body: {task_id}.
import { json, err, optionalAuth, nowIso } from '../../../../../_lib/auth.js';
import { loadProject, libraryRow, readBody, badBody } from '../../../../../_lib/projects-api.js';

export async function onRequestPost(context) {
  await optionalAuth(context.env, context.request);
  const p = await loadProject(context.env, context.params.id);
  if (!p) return err('Không tìm thấy dự án.', 404);
  const item = await context.env.DB.prepare(
    'SELECT * FROM library_items WHERE id = ? AND project_id = ?',
  ).bind(context.params.itemId, p.id).first();
  if (!item) return err('Không tìm thấy mục kho.', 404);
  const body = await readBody(context.request);
  if (!body) return badBody();
  const taskId = String(body.task_id || '').trim();
  if (!taskId) return err('Thiếu task_id.', 400);
  const task = await context.env.DB.prepare('SELECT id FROM tasks WHERE id = ?').bind(taskId).first();
  if (!task) return err('Không tìm thấy nhiệm vụ.', 404);
  await context.env.DB.prepare(
    'UPDATE library_items SET reuse_count = reuse_count + 1, updated_at = ? WHERE id = ?',
  ).bind(nowIso(), item.id).run();
  const updated = await context.env.DB.prepare('SELECT * FROM library_items WHERE id = ?').bind(item.id).first();
  return json({ ok: true, item: libraryRow(updated), task_id: taskId });
}
