// /api/projects/:id/library/:itemId — Sửa / xóa 1 mục kho cảnh / B-roll.
import { json, err, optionalAuth, nowIso } from '../../../../_lib/auth.js';
import { loadProject, libraryRow, readBody, badBody } from '../../../../_lib/projects-api.js';

const KINDS = ['scene', 'reference', 'voice'];

async function loadItem(env, projectId, itemId) {
  return env.DB.prepare('SELECT * FROM library_items WHERE id = ? AND project_id = ?').bind(itemId, projectId).first();
}

export async function onRequestPut(context) {
  await optionalAuth(context.env, context.request);
  const p = await loadProject(context.env, context.params.id);
  if (!p) return err('Không tìm thấy dự án.', 404);
  const item = await loadItem(context.env, p.id, context.params.itemId);
  if (!item) return err('Không tìm thấy mục kho.', 404);
  const body = await readBody(context.request);
  if (!body) return badBody();
  const sets = [];
  const args = [];
  if (body.kind !== undefined) {
    if (!KINDS.includes(body.kind)) return err('kind phải là scene, reference hoặc voice.', 400);
    sets.push('kind = ?');
    args.push(body.kind);
  }
  for (const key of ['title', 'description', 'file_ref']) {
    if (body[key] !== undefined) {
      const v = String(body[key] || '').trim();
      if (key === 'title' && !v) return err('Tiêu đề không được rỗng.', 400);
      sets.push(`${key} = ?`);
      args.push(v);
    }
  }
  if (body.approved !== undefined) {
    sets.push('approved = ?');
    args.push(body.approved ? 1 : 0);
  }
  if (!sets.length) return err('Không có trường nào để cập nhật.', 400);
  sets.push('updated_at = ?');
  args.push(nowIso(), item.id);
  await context.env.DB.prepare(`UPDATE library_items SET ${sets.join(', ')} WHERE id = ?`).bind(...args).run();
  const updated = await loadItem(context.env, p.id, item.id);
  return json({ ok: true, item: libraryRow(updated) });
}

export async function onRequestDelete(context) {
  await optionalAuth(context.env, context.request);
  const p = await loadProject(context.env, context.params.id);
  if (!p) return err('Không tìm thấy dự án.', 404);
  const item = await loadItem(context.env, p.id, context.params.itemId);
  if (!item) return err('Không tìm thấy mục kho.', 404);
  await context.env.DB.prepare('DELETE FROM library_items WHERE id = ?').bind(item.id).run();
  return json({ ok: true });
}
