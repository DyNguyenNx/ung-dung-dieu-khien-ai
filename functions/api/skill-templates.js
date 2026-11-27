// GET /api/skill-templates — Skill mẫu làm video (đề xuất v2 đã duyệt 27/11).
// Trả theo thứ tự anh chốt: a (phim tài liệu lịch sử) → c (video Piano 30 giây)
// → b (giới thiệu sản phẩm). Steps viết lại theo 6 tiêu chí video của anh,
// source là link GitHub đã đọc trong file đề xuất mục 7. Không yêu cầu đăng nhập.
import { json, optionalAuth } from '../_lib/auth.js';
import { parseJsonText } from '../_lib/projects-api.js';

export async function onRequestGet(context) {
  await optionalAuth(context.env, context.request);
  const { results } = await context.env.DB.prepare(
    `SELECT * FROM skill_templates ORDER BY CASE type WHEN 'a' THEN 0 WHEN 'c' THEN 1 WHEN 'b' THEN 2 ELSE 3 END, created_at ASC`,
  ).all();
  const templates = (results || []).map((t) => ({
    id: t.id,
    type: t.type,
    name: t.name,
    description: t.description || '',
    steps: parseJsonText(t.steps_json, []),
    source: t.source || '',
  }));
  return json({ ok: true, templates });
}
