// POST /api/muse/disconnect — Nhân viên tự ngắt kết nối Muse của mình
// (30/11/2026, theo phác thảo Word "Bước kết nối Muse" đã duyệt).
// Body { code }. Mã về 'revoked' — hết hiệu lực luôn, nối lại cần mã mới
// do Admin cấp. Ngắt mã đã thu hồi rồi vẫn trả 200 (idempotent).
import { json, err } from '../../_lib/auth.js';
import { findLinkByCode, museLinkRow } from '../../_lib/muse-links.js';

export async function onRequestPost(context) {
  let body;
  try {
    body = await context.request.json();
  } catch {
    return err('Dữ liệu gửi lên không hợp lệ.', 400);
  }
  const row = await findLinkByCode(context.env, body.code);
  if (!row) return err('Không tìm thấy mã kết nối.', 404);
  if (row.status === 'revoked') {
    return json({ ok: true, already: true, ...museLinkRow(row) });
  }
  await context.env.DB.prepare("UPDATE muse_links SET status = 'revoked' WHERE id = ?")
    .bind(row.id).run();
  return json({ ok: true, ...museLinkRow({ ...row, status: 'revoked' }) });
}
