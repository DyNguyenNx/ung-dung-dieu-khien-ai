// /api/projects — Quản lý dự án video (đề xuất v2 đã duyệt 27/11).
// GET: danh sách dự án kèm counts {characters, scenes, data, tasks}
//   (scenes = library_items kind='scene'; tasks = tasks có payload.project_id).
// POST {name, description?, skill_template?, assignee_name?} → 201.
// Khách link dùng được (optionalAuth, không yêu cầu đăng nhập).
import { json, err, optionalAuth } from '../../_lib/auth.js';
import { projectRow, readBody, badBody, newId, stamp } from '../../_lib/projects-api.js';

export async function onRequestGet(context) {
  await optionalAuth(context.env, context.request);
  const { results } = await context.env.DB.prepare(
    'SELECT * FROM video_projects ORDER BY created_at DESC',
  ).all();
  const projects = [];
  for (const p of (results || [])) projects.push(await projectRow(context.env, p));
  return json({ ok: true, projects });
}

export async function onRequestPost(context) {
  await optionalAuth(context.env, context.request);
  const body = await readBody(context.request);
  if (!body) return badBody();
  const name = String(body.name || '').trim();
  if (!name) return err('Thiếu tên dự án.', 400);
  const id = newId();
  const now = stamp();
  await context.env.DB.prepare(
    'INSERT INTO video_projects (id, name, description, status, skill_template, assignee_name, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  ).bind(
    id, name,
    String(body.description || '').trim(),
    'active',
    String(body.skill_template || '').trim(),
    String(body.assignee_name || '').trim(),
    now, now,
  ).run();
  const row = await context.env.DB.prepare('SELECT * FROM video_projects WHERE id = ?').bind(id).first();
  return json({ ok: true, project: await projectRow(context.env, row) }, 201);
}
