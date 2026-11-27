// GET /api/admin/vault — Phòng riêng admin (Word v3, chốt 17:12): khu vực
// nhạy cảm chỉ admin mở bằng mã PIN. Trả CHỈ metadata website khách
// (id, name, admin_url, admin_user) — KHÔNG trả mật khẩu; trạng thái kết nối
// GSC/Canva chỉ là boolean. KHÔNG BAO GIỜ trả token/secret ra client.
import { json, requirePin } from '../../_lib/auth.js';
import { getCanvaTokenRow, hasRequiredScopes } from '../../_lib/canva.js';

export async function onRequestGet(context) {
  const { ok, response } = await requirePin(context.env, context.request);
  if (!ok) return response;
  const db = context.env.DB;
  const { results } = await db.prepare(
    'SELECT id, name, admin_url, admin_user FROM websites ORDER BY name ASC',
  ).all();
  const websites = (results || []).map((w) => ({
    id: w.id,
    name: w.name,
    admin_url: w.admin_url || '',
    admin_user: w.admin_user || '',
  }));
  const gscRow = await db.prepare('SELECT COUNT(*) AS n FROM gsc_connections').first();
  const canvaRow = await getCanvaTokenRow(context.env);
  return json({
    ok: true,
    websites,
    gsc: { connected: !!(gscRow && gscRow.n > 0) },
    canva: { connected: !!canvaRow && hasRequiredScopes(canvaRow.scope || '') },
  });
}
