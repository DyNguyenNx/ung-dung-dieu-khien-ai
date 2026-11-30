// GET /api/quota — Lượt dùng còn lại của tài khoản hiện tại, theo từng tính năng.
// Admin trả về limit = null (không giới hạn lượt).
import { json, FEATURE_KEYS, FEATURES, optionalAuth, getLimit, getUsedThisWeek, weekKeySql } from '../_lib/auth.js';

export async function onRequestGet(context) {
  // Chế độ link (không session): đếm lượt dùng toàn văn phòng, không giới hạn
  // (như admin) — QA 27/11: trước đây 401, Dashboard hiện "—".
  const { user } = await optionalAuth(context.env, context.request);
  const out = {};
  for (const f of FEATURE_KEYS) {
    // Tin nhắn hộp thư (feature 'chat', 30/11/2026) KHÔNG phải việc — không
    // hiện trong bảng hạn mức.
    if (f === 'chat') continue;
    if (!user) {
      const row = await context.env.DB.prepare(
        `SELECT COUNT(*) AS n FROM tasks WHERE feature = ? AND ${weekKeySql()} = strftime('%Y-%W', 'now', '+7 hours')`,
      ).bind(f).first();
      out[f] = { name: FEATURES[f], used: row ? row.n : 0, limit: null, remaining: null };
      continue;
    }
    const limit = user.role === 'admin' ? null : await getLimit(context.env, user.id, f);
    const used = await getUsedThisWeek(context.env, user.id, f);
    out[f] = { name: FEATURES[f], used, limit, remaining: limit === null ? null : Math.max(0, limit - used) };
  }
  return json({ ok: true, quota: out });
}
