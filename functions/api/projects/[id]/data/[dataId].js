// /api/projects/:id/data/:dataId — Sửa / xóa 1 mục kho dữ liệu.
import { json, err, optionalAuth, nowIso } from '../../../../_lib/auth.js';
import { loadProject, dataRow, readBody, badBody } from '../../../../_lib/projects-api.js';

const KINDS = ['script', 'timeline', 'voice', 'reference'];

async function loadData(env, projectId, dataId) {
  return env.DB.prepare('SELECT * FROM project_data WHERE id = ? AND project_id = ?').bind(dataId, projectId).first();
}

export async function onRequestPut(context) {
  await optionalAuth(context.env, context.request);
  const p = await loadProject(context.env, context.params.id);
  if (!p) return err('Không tìm thấy dự án.', 404);
  const d = await loadData(context.env, p.id, context.params.dataId);
  if (!d) return err('Không tìm thấy mục dữ liệu.', 404);
  const body = await readBody(context.request);
  if (!body) return badBody();
  const sets = [];
  const args = [];
  if (body.kind !== undefined) {
    if (!KINDS.includes(body.kind)) return err('kind phải là script, timeline, voice hoặc reference.', 400);
    sets.push('kind = ?');
    args.push(body.kind);
  }
  if (body.title !== undefined) {
    const v = String(body.title || '').trim();
    if (!v) return err('Tiêu đề không được rỗng.', 400);
    sets.push('title = ?');
    args.push(v);
  }
  if (body.content !== undefined) {
    sets.push('content = ?');
    args.push(String(body.content || ''));
  }
  if (body.file_ref !== undefined) {
    sets.push('file_ref = ?');
    args.push(String(body.file_ref || '').trim());
  }
  if (!sets.length) return err('Không có trường nào để cập nhật.', 400);
  sets.push('updated_at = ?');
  args.push(nowIso(), d.id);
  await context.env.DB.prepare(`UPDATE project_data SET ${sets.join(', ')} WHERE id = ?`).bind(...args).run();
  const updated = await loadData(context.env, p.id, d.id);
  return json({ ok: true, item: dataRow(updated) });
}

export async function onRequestDelete(context) {
  await optionalAuth(context.env, context.request);
  const p = await loadProject(context.env, context.params.id);
  if (!p) return err('Không tìm thấy dự án.', 404);
  const d = await loadData(context.env, p.id, context.params.dataId);
  if (!d) return err('Không tìm thấy mục dữ liệu.', 404);
  await context.env.DB.prepare('DELETE FROM project_data WHERE id = ?').bind(d.id).run();
  return json({ ok: true });
}
