// /api/projects/:id/characters — Kho hồ sơ nhân vật của 1 dự án.
// GET: danh sách nhân vật. POST {name, face_desc?, hair?, outfit?,
// accessories?, images_json?} → 201. images_json nhận mảng hoặc chuỗi JSON.
import { json, err, optionalAuth } from '../../../_lib/auth.js';
import { loadProject, characterRow, readBody, badBody, newId, stamp, parseJsonText } from '../../../_lib/projects-api.js';

export async function onRequestGet(context) {
  await optionalAuth(context.env, context.request);
  const p = await loadProject(context.env, context.params.id);
  if (!p) return err('Không tìm thấy dự án.', 404);
  const { results } = await context.env.DB.prepare(
    'SELECT * FROM characters WHERE project_id = ? ORDER BY created_at ASC',
  ).bind(p.id).all();
  return json({ ok: true, characters: (results || []).map(characterRow) });
}

export async function onRequestPost(context) {
  await optionalAuth(context.env, context.request);
  const p = await loadProject(context.env, context.params.id);
  if (!p) return err('Không tìm thấy dự án.', 404);
  const body = await readBody(context.request);
  if (!body) return badBody();
  const name = String(body.name || '').trim();
  if (!name) return err('Thiếu tên nhân vật.', 400);
  let images = '[]';
  if (body.images_json !== undefined) {
    if (Array.isArray(body.images_json)) images = JSON.stringify(body.images_json);
    else if (typeof body.images_json === 'string') {
      parseJsonText(body.images_json, null);
      images = body.images_json;
    }
  }
  const id = newId();
  const now = stamp();
  await context.env.DB.prepare(
    'INSERT INTO characters (id, project_id, name, face_desc, hair, outfit, accessories, images_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  ).bind(
    id, p.id, name,
    String(body.face_desc || '').trim(),
    String(body.hair || '').trim(),
    String(body.outfit || '').trim(),
    String(body.accessories || '').trim(),
    images, now, now,
  ).run();
  const row = await context.env.DB.prepare('SELECT * FROM characters WHERE id = ?').bind(id).first();
  return json({ ok: true, character: characterRow(row) }, 201);
}
