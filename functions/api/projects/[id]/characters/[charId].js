// /api/projects/:id/characters/:charId — Sửa / xóa 1 hồ sơ nhân vật.
import { json, err, optionalAuth, nowIso } from '../../../../_lib/auth.js';
import { loadProject, characterRow, readBody, badBody, parseJsonText } from '../../../../_lib/projects-api.js';

async function loadChar(env, projectId, charId) {
  return env.DB.prepare('SELECT * FROM characters WHERE id = ? AND project_id = ?').bind(charId, projectId).first();
}

export async function onRequestPut(context) {
  await optionalAuth(context.env, context.request);
  const p = await loadProject(context.env, context.params.id);
  if (!p) return err('Không tìm thấy dự án.', 404);
  const c = await loadChar(context.env, p.id, context.params.charId);
  if (!c) return err('Không tìm thấy nhân vật.', 404);
  const body = await readBody(context.request);
  if (!body) return badBody();
  const sets = [];
  const args = [];
  for (const key of ['name', 'face_desc', 'hair', 'outfit', 'accessories']) {
    if (body[key] !== undefined) {
      const v = String(body[key] || '').trim();
      if (key === 'name' && !v) return err('Tên nhân vật không được rỗng.', 400);
      sets.push(`${key} = ?`);
      args.push(v);
    }
  }
  if (body.images_json !== undefined) {
    if (Array.isArray(body.images_json)) {
      sets.push('images_json = ?');
      args.push(JSON.stringify(body.images_json));
    } else if (typeof body.images_json === 'string') {
      if (parseJsonText(body.images_json, null) === null && body.images_json.trim() !== '') {
        return err('images_json phải là mảng hoặc chuỗi JSON.', 400);
      }
      sets.push('images_json = ?');
      args.push(body.images_json);
    }
  }
  if (!sets.length) return err('Không có trường nào để cập nhật.', 400);
  sets.push('updated_at = ?');
  args.push(nowIso(), c.id);
  await context.env.DB.prepare(`UPDATE characters SET ${sets.join(', ')} WHERE id = ?`).bind(...args).run();
  const updated = await loadChar(context.env, p.id, c.id);
  return json({ ok: true, character: characterRow(updated) });
}

export async function onRequestDelete(context) {
  await optionalAuth(context.env, context.request);
  const p = await loadProject(context.env, context.params.id);
  if (!p) return err('Không tìm thấy dự án.', 404);
  const c = await loadChar(context.env, p.id, context.params.charId);
  if (!c) return err('Không tìm thấy nhân vật.', 404);
  await context.env.DB.prepare('DELETE FROM characters WHERE id = ?').bind(c.id).run();
  return json({ ok: true });
}
