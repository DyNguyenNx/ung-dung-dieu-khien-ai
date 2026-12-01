// GET /api/muse/linked — Tên nhân viên ĐÃ kết nối Muse (01/12/2026,
// refocus + chọn Muse nhân viên trong bộ chọn AI).
// Đọc công khai, chỉ trả staff_name của các dòng muse_links status='linked'.
// Bộ chọn AI ở 3 màn còn lại thêm lựa chọn "Muse của {Tên}" cho từng tên này.
import { json } from '../../_lib/auth.js';

export async function onRequestGet(context) {
  const { results } = await context.env.DB.prepare(
    "SELECT staff_name FROM muse_links WHERE status = 'linked' ORDER BY staff_name ASC",
  ).all();
  return json({ ok: true, staff: (results || []).map((r) => r.staff_name) });
}
