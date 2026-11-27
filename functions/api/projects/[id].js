// /api/projects/:id — Chi tiết 1 dự án video (trang riêng, vào bằng nút
// Mở dự án ở màn Quản lý dự án — không có mục riêng trong điều hướng).
// GET → {ok, project, characters, library, data, tasks}.
// PUT {name?, description?, skill_template?, assignee_name?, status?}.
// DELETE → xóa liên đới characters/library_items/project_data bằng code
// (D1 không bật ép khóa ngoại mặc định); nhiệm vụ giữ nguyên.
import { json, err, optionalAuth, nowIso } from '../../_lib/auth.js';
import { loadProject, projectRow, characterRow, libraryRow, dataRow, readBody, badBody } from '../../_lib/projects-api.js';
import { taskRow } from '../../_lib/task-row.js';

export async function onRequestGet(context) {
  await optionalAuth(context.env, context.request);
  const p = await loadProject(context.env, context.params.id);
  if (!p) return err('Không tìm thấy dự án.', 404);
  const db = context.env.DB;
  const charsQ = await db.prepare('SELECT * FROM characters WHERE project_id = ? ORDER BY created_at ASC').bind(p.id).all();
  const libQ = await db.prepare('SELECT * FROM library_items WHERE project_id = ? ORDER BY created_at ASC').bind(p.id).all();
  const dataQ = await db.prepare('SELECT * FROM project_data WHERE project_id = ? ORDER BY created_at ASC').bind(p.id).all();
  const tasksQ = await db.prepare(
    `SELECT t.*, u.name AS user_name, u.email AS user_email FROM tasks t JOIN users u ON u.id = t.user_id
     WHERE json_extract(t.payload, '$.project_id') = ? ORDER BY t.created_at ASC`,
  ).bind(p.id).all();
  return json({
    ok: true,
    project: await projectRow(context.env, p),
    characters: (charsQ.results || []).map(characterRow),
    library: (libQ.results || []).map(libraryRow),
    data: (dataQ.results || []).map(dataRow),
    tasks: (tasksQ.results || []).map(taskRow),
  });
}

export async function onRequestPut(context) {
  await optionalAuth(context.env, context.request);
  const p = await loadProject(context.env, context.params.id);
  if (!p) return err('Không tìm thấy dự án.', 404);
  const body = await readBody(context.request);
  if (!body) return badBody();
  const sets = [];
  const args = [];
  if (body.name !== undefined) {
    const name = String(body.name || '').trim();
    if (!name) return err('Tên dự án không được rỗng.', 400);
    sets.push('name = ?');
    args.push(name);
  }
  if (body.description !== undefined) {
    sets.push('description = ?');
    args.push(String(body.description || '').trim());
  }
  if (body.skill_template !== undefined) {
    sets.push('skill_template = ?');
    args.push(String(body.skill_template || '').trim());
  }
  if (body.assignee_name !== undefined) {
    sets.push('assignee_name = ?');
    args.push(String(body.assignee_name || '').trim());
  }
  if (body.status !== undefined) {
    if (!['active', 'done', 'archived'].includes(body.status)) return err('Trạng thái không hợp lệ.', 400);
    sets.push('status = ?');
    args.push(body.status);
  }
  if (!sets.length) return err('Không có trường nào để cập nhật.', 400);
  sets.push('updated_at = ?');
  args.push(nowIso(), context.params.id);
  await context.env.DB.prepare(`UPDATE video_projects SET ${sets.join(', ')} WHERE id = ?`).bind(...args).run();
  const updated = await loadProject(context.env, context.params.id);
  return json({ ok: true, project: await projectRow(context.env, updated) });
}

export async function onRequestDelete(context) {
  await optionalAuth(context.env, context.request);
  const p = await loadProject(context.env, context.params.id);
  if (!p) return err('Không tìm thấy dự án.', 404);
  const db = context.env.DB;
  await db.prepare('DELETE FROM characters WHERE project_id = ?').bind(p.id).run();
  await db.prepare('DELETE FROM library_items WHERE project_id = ?').bind(p.id).run();
  await db.prepare('DELETE FROM project_data WHERE project_id = ?').bind(p.id).run();
  await db.prepare('DELETE FROM video_projects WHERE id = ?').bind(p.id).run();
  return json({ ok: true });
}
