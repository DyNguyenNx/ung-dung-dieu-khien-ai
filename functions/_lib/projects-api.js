// Helpers dùng chung cho /api/projects/* (quản lý dự án video + 3 kho).
// Mọi endpoint dùng optionalAuth — khách link dùng được, không yêu cầu đăng nhập.
import { err, nowIso, uuid } from './auth.js';

export function parseJsonText(text, fallback) {
  if (!text) return fallback;
  try {
    const v = JSON.parse(text);
    return v === undefined ? fallback : v;
  } catch {
    return fallback;
  }
}
export async function loadProject(env, id) {
  return env.DB.prepare('SELECT * FROM video_projects WHERE id = ?').bind(id).first();
}
export async function projectCounts(env, projectId) {
  const count = async (sql, a = []) => {
    const r = await env.DB.prepare(sql).bind(...a).first();
    return r ? r.n : 0;
  };
  return {
    characters: await count('SELECT COUNT(*) AS n FROM characters WHERE project_id = ?', [projectId]),
    scenes: await count("SELECT COUNT(*) AS n FROM library_items WHERE project_id = ? AND kind = 'scene'", [projectId]),
    data: await count('SELECT COUNT(*) AS n FROM project_data WHERE project_id = ?', [projectId]),
    tasks: await count("SELECT COUNT(*) AS n FROM tasks WHERE json_extract(payload, '$.project_id') = ?", [projectId]),
  };
}
export async function projectRow(env, p) {
  return {
    id: p.id,
    name: p.name,
    description: p.description || '',
    status: p.status,
    skill_template: p.skill_template || '',
    assignee_name: p.assignee_name || '',
    counts: await projectCounts(env, p.id),
    created_at: p.created_at,
    updated_at: p.updated_at,
  };
}
export function characterRow(c) {
  return {
    id: c.id,
    project_id: c.project_id,
    name: c.name,
    face_desc: c.face_desc || '',
    hair: c.hair || '',
    outfit: c.outfit || '',
    accessories: c.accessories || '',
    images_json: parseJsonText(c.images_json, []),
    created_at: c.created_at,
    updated_at: c.updated_at,
  };
}
export function libraryRow(item) {
  return {
    id: item.id,
    project_id: item.project_id,
    kind: item.kind,
    title: item.title,
    description: item.description || '',
    file_ref: item.file_ref || '',
    reuse_count: item.reuse_count || 0,
    approved: !!item.approved,
    created_at: item.created_at,
    updated_at: item.updated_at,
  };
}
export function dataRow(d) {
  return {
    id: d.id,
    project_id: d.project_id,
    kind: d.kind,
    title: d.title,
    content: d.content || '',
    file_ref: d.file_ref || '',
    created_at: d.created_at,
    updated_at: d.updated_at,
  };
}
export async function readBody(request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}
export function badBody() {
  return err('Dữ liệu gửi lên không hợp lệ.', 400);
}
export function newId() {
  return uuid();
}
export function stamp() {
  return nowIso();
}
