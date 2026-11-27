// POST /api/admin/pin — Nhập mã PIN để mở phòng riêng admin (Word v3,
// chốt 17:17 ngày 25/11). env.ADMIN_PIN là nguồn duy nhất — không hardcode
// PIN. Đúng → đặt cookie HttpOnly admin_pin=SHA256(pin), Max-Age 1 ngày.
// Chưa cấu hình ADMIN_PIN → 503 kèm thông báo rõ.
import { json, err, sha256Hex, pinCookie, ADMIN_PIN_NOT_CONFIGURED_MSG } from '../../_lib/auth.js';

export async function onRequestPost(context) {
  const pin = context.env.ADMIN_PIN || '';
  if (!pin) return err(ADMIN_PIN_NOT_CONFIGURED_MSG, 503);
  let body;
  try {
    body = await context.request.json();
  } catch {
    return err('Dữ liệu gửi lên không hợp lệ.', 400);
  }
  const given = String(body.pin || '');
  if (!given) return err('Thiếu mã PIN.', 400);
  const a = await sha256Hex(pin);
  const b = await sha256Hex(given);
  if (a.length !== b.length) return err('Mã PIN không đúng.', 403);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  if (diff !== 0) return err('Mã PIN không đúng.', 403);
  return json({ ok: true }, 200, { 'Set-Cookie': pinCookie(context.request, a) });
}
