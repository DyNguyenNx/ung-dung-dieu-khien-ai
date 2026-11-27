// GET /api/admin/pin/status — Phòng riêng admin đã cấu hình PIN chưa, và
// trình duyệt hiện tại đã nhập PIN đúng chưa.
import { json, requirePin } from '../../../_lib/auth.js';

export async function onRequestGet(context) {
  const configured = !!context.env.ADMIN_PIN;
  const { ok } = await requirePin(context.env, context.request);
  return json({ ok: true, configured, authed: ok });
}
