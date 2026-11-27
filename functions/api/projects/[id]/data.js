// /api/projects/:id/data — Kho dữ liệu của 1 dự án (kịch bản, bảng mốc
// thời gian, giọng đọc, tài liệu tham chiếu).
// GET ?kind=script|timeline|voice|reference: danh sách.
// POST {kind, title, content?, file_ref?} → 201.
import { json, err, optionalAuth } from '../../../_lib/auth.js';
import { loadProject, dataRow, readBody, badBody, newId, stamp } from '../../../_lib/projects-api.js';

const KINDS = ['script', 'timeline', 'voice', 'reference'];

export async function onRequestGet(context) {
  await optionalAuth(context.env, context.request);
  const p = await loadProject(context.env, context.params.id);
  if (!p) return err('Không tìm thấy dự án.', 404);
  const url = new URL(context.request.url);
  const kind = url.searchParams.get('kind');
  if (kind && !KINDS.includes(kind)) return err('kind phải là script, timeline, voice hoặc reference.', 400);
  const sql = kind
    ? 'SELECT * FROM project_data WHERE project_id = ? AND kind = ? ORDER BY created_at ASC'
    : 'SELECT * FROM project_data WHERE project_id = ? ORDER BY created_at ASC';
  const args = kind ? [p.id, kind] : [p.id];
  const { results } = await context.env.DB.prepare(sql).bind(...args).all();
  return json({ ok: true, data: (results || []).map(dataRow) });
}

export async function onRequestPost(context) {
  await optionalAuth(context.env, context.request);
  const p = await loadProject(context.env, context.params.id);
  if (!p) return err('Không tìm thấy dự án.', 404);
  const body = await readBody(context.request);
  if (!body) return badBody();
  const kind = String(body.kind || '').trim();
  if (!KINDS.includes(kind)) return err('kind phải là script, timeline, voice hoặc reference.', 400);
  const title = String(body.title || '').trim();
  if (!title) return err('Thiếu tiêu đề.', 400);
  const id = newId();
  const now = stamp();
  await context.env.DB.prepare(
    'INSERT INTO project_data (id, project_id, kind, title, content, file_ref, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  ).bind(
    id, p.id, kind, title,
    String(body.content || ''),
    String(body.file_ref || '').trim(),
    now, now,
  ).run();
  const row = await context.env.DB.prepare('SELECT * FROM project_data WHERE id = ?').bind(id).first();
  return json({ ok: true, item: dataRow(row) }, 201);
}
