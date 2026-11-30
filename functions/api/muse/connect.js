// POST /api/muse/connect — Muse nhân viên nối vào app bằng mã anh cấp
// (30/11/2026, theo phác thảo Word "Bước kết nối Muse" đã duyệt).
// Body { code, staff_name? }.
// - Mã không tồn tại → 404 "Mã không đúng, kiểm tra lại mã anh cấp."
// - Mã đã thu hồi → 410.
// - Mã đã nối cho người khác → 409 (so theo staff_name gắn với mã).
// - Mã chưa dùng → gắn cho đúng người của mã, status thành 'linked'.
// - Mã đã nối đúng người → nối lại (idempotent), chỉ cập nhật last_seen_at.
// Không yêu cầu đăng nhập: Muse nối từ trình duyệt của mình bằng mã.
import { json, err } from '../../_lib/auth.js';
import { normalizeCode, findLinkByCode, museLinkRow } from '../../_lib/muse-links.js';

export async function onRequestPost(context) {
  let body;
  try {
    body = await context.request.json();
  } catch {
    return err('Dữ liệu gửi lên không hợp lệ.', 400);
  }
  const code = normalizeCode(body.code);
  if (!code) return err('Nhập mã kết nối.', 400);
  const staffName = String(body.staff_name || '').trim();
  const row = await findLinkByCode(context.env, code);
  if (!row) return err('Mã không đúng, kiểm tra lại mã anh cấp.', 404);
  if (row.status === 'revoked') return err('Mã này đã bị thu hồi — xin mã mới từ Admin.', 410);
  // Mã gắn với đúng 1 người: người khác nhập mã này → 409.
  if (staffName && staffName !== row.staff_name) {
    return err('Mã này không phải của bạn — kiểm tra lại mã anh cấp cho bạn.', 409);
  }
  const now = Date.now();
  if (row.status === 'linked') {
    // Nối lại (mở link trên trình duyệt khác / nhập lại mã): không đổi
    // connected_at, chỉ cập nhật lần cuối hoạt động.
    await context.env.DB.prepare('UPDATE muse_links SET last_seen_at = ? WHERE id = ?')
      .bind(now, row.id).run();
    return json({ ok: true, ...museLinkRow({ ...row, last_seen_at: now }) });
  }
  await context.env.DB.prepare(
    "UPDATE muse_links SET status = 'linked', connected_at = ?, last_seen_at = ? WHERE id = ?",
  ).bind(now, now, row.id).run();
  return json({
    ok: true,
    ...museLinkRow({ ...row, status: 'linked', connected_at: now, last_seen_at: now }),
  });
}
