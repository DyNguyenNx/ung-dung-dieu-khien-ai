// /api/projects/:id/library — Kho cảnh / B-roll của 1 dự án.
// GET ?kind=scene|reference|voice: danh sách. POST {kind, title,
// description?, file_ref?} → 201. kind phải đúng enum.
import { json, err, optionalAuth } from '../../../_lib/auth.js';
import { loadProject, libraryRow, readBody, badBody, newId, stamp } from '../../../_lib/projects-api.js';

const KINDS = ['scene', 'reference', 'voice'];

export async function onRequestGet(context) {
  await optionalAuth(context.env, context.request);
  const p = await loadProject(context.env, context.params.id);
  if (!p) return err('Không tìm thấy dự án.', 404);
  const url = new URL(context.request.url);
  const kind = url.searchParams.get('kind');
  if (kind && !KINDS.includes(kind)) return err('kind phải là scene, reference hoặc voice.', 400);
  const sql = kind
    ? 'SELECT * FROM library_items WHERE project_id = ? AND kind = ? ORDER BY created_at ASC'
    : 'SELECT * FROM library_items WHERE project_id = ? ORDER BY created_at ASC';
  const args = kind ? [p.id, kind] : [p.id];
  const { results } = await context.env.DB.prepare(sql).bind(...args).all();
  return json({ ok: true, library: (results || []).map(libraryRow) });
}

export async function onRequestPost(context) {
  await optionalAuth(context.env, context.request);
  const p = await loadProject(context.env, context.params.id);
  if (!p) return err('Không tìm thấy dự án.', 404);
  const body = await readBody(context.request);
  if (!body) return badBody();
  const kind = String(body.kind || '').trim();
  if (!KINDS.includes(kind)) return err('kind phải là scene, reference hoặc voice.', 400);
  const title = String(body.title || '').trim();
  if (!title) return err('Thiếu tiêu đề.', 400);
  const id = newId();
  const now = stamp();
  await context.env.DB.prepare(
    'INSERT INTO library_items (id, project_id, kind, title, description, file_ref, reuse_count, approved, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 0, 1, ?, ?)',
  ).bind(
    id, p.id, kind, title,
    String(body.description || '').trim(),
    String(body.file_ref || '').trim(),
    now, now,
  ).run();
  const row = await context.env.DB.prepare('SELECT * FROM library_items WHERE id = ?').bind(id).first();
  return json({ ok: true, item: libraryRow(row) }, 201);
}
