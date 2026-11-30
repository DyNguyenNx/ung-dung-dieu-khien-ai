// POST /api/admin/muse-codes/revoke — Thu hồi 1 mã kết nối (30/11/2026,
// theo phác thảo Word "Bước kết nối Muse" đã duyệt).
// Body { id }. Mã về 'revoked' — Muse đang dùng mã này lần hỏi sau nhận
// mã đã thu hồi. Thu hồi mã đã thu hồi rồi vẫn trả 200 (idempotent).
// Chỉ Admin sau mã PIN.
import { json, err, requirePin } from '../../../_lib/auth.js';
import { museLinkRow } from '../../../_lib/muse-links.js';

export async function onRequestPost(context) {
  const { ok, response } = await requirePin(context.env, context.request);
  if (!ok) return response;
  let body;
  try {
    body = await context.request.json();
  } catch {
    return err('Dữ liệu gửi lên không hợp lệ.', 400);
  }
  const id = String(body.id || '').trim();
  if (!id) return err('Thiếu mã cần thu hồi.', 400);
  const row = await context.env.DB.prepare('SELECT * FROM muse_links WHERE id = ?')
    .bind(id).first();
  if (!row) return err('Không tìm thấy mã kết nối.', 404);
  if (row.status === 'revoked') {
    return json({ ok: true, already: true, code: museLinkRow(row) });
  }
  await context.env.DB.prepare("UPDATE muse_links SET status = 'revoked' WHERE id = ?")
    .bind(id).run();
  return json({ ok: true, code: museLinkRow({ ...row, status: 'revoked' }) });
}
