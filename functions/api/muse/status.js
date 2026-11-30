// GET /api/muse/status?code=… — Đọc trạng thái kết nối của 1 mã, KHÔNG có
// tác dụng phụ (30/11/2026).
// Dùng ở 2 chỗ: (1) màn vào bằng link — kiểm tra mã đã lưu còn hiệu lực
// không trước khi bỏ qua bước kết nối (dùng /api/muse/connect ở đây sẽ làm
// lệch "lần cuối Muse hỏi việc" vì connect cập nhật last_seen_at);
// (2) màn "Muse của tôi" — hiện mã, giờ kết nối, lần cuối Muse hỏi việc.
// Mã không tồn tại → 404. Mã đã thu hồi / chưa dùng → linked: false.
import { json, err } from '../../_lib/auth.js';
import { findLinkByCode, museLinkRow } from '../../_lib/muse-links.js';

export async function onRequestGet(context) {
  const url = new URL(context.request.url);
  const row = await findLinkByCode(context.env, url.searchParams.get('code'));
  if (!row) return err('Không tìm thấy mã kết nối.', 404);
  return json({ ok: true, linked: row.status === 'linked', ...museLinkRow(row) });
}
