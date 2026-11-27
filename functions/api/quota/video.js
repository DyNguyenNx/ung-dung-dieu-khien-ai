// GET /api/quota/video — Hạn mức video cho Dashboard (đề xuất v2 đã duyệt).
// 10 lượt video/tuần/nhân viên, tính THEO VIDEO (chỉ nhiệm vụ cha), theo
// assignee_name, tuần ISO giờ VN. ?assignee=X → số lượt của 1 người;
// không truyền assignee → danh sách từng người + tổng số cảnh đã tái dùng
// (reused_scenes = tổng reuse_count của kho cảnh/B-roll).
import { json, err, optionalAuth, VIDEO_WEEKLY_LIMIT, getVideoUsedThisWeek, getVideoWeekKey, weekKeySql } from '../../_lib/auth.js';

export async function onRequestGet(context) {
  await optionalAuth(context.env, context.request);
  const url = new URL(context.request.url);
  const assignee = (url.searchParams.get('assignee') || '').trim();
  const week = await getVideoWeekKey(context.env);
  if (assignee) {
    const used = await getVideoUsedThisWeek(context.env, assignee);
    return json({
      ok: true, week, assignee, used,
      limit: VIDEO_WEEKLY_LIMIT,
      remaining: Math.max(0, VIDEO_WEEKLY_LIMIT - used),
    });
  }
  const { results } = await context.env.DB.prepare(
    `SELECT assignee_name, COUNT(*) AS n FROM tasks
     WHERE parent_task_id IS NULL AND json_extract(payload, '$.video') IS NOT NULL
       AND ${weekKeySql()} = strftime('%Y-%W', 'now', '+7 hours')
     GROUP BY assignee_name ORDER BY n DESC`,
  ).all();
  const staff = (results || [])
    .filter((r) => r.assignee_name)
    .map((r) => ({
      assignee: r.assignee_name,
      used: r.n,
      remaining: Math.max(0, VIDEO_WEEKLY_LIMIT - r.n),
    }));
  const reuseRow = await context.env.DB.prepare(
    'SELECT COALESCE(SUM(reuse_count), 0) AS n FROM library_items',
  ).first();
  return json({
    ok: true, week, limit: VIDEO_WEEKLY_LIMIT, staff,
    reused_scenes: reuseRow ? reuseRow.n : 0,
  });
}
