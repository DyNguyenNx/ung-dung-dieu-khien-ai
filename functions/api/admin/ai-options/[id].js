// DELETE /api/admin/ai-options/:id — Xoá một AI khỏi danh sách quản lý,
// chỉ Admin sau mã PIN (01/12/2026, refocus + quản lý AI).
// Màn đang chọn AI này tự về AI mặc định ở phía client (loadAiOptions).
// Muse của nhân viên không nằm trong bảng này nên không xoá được ở đây.
import { json, err, requirePin } from '../../../../_lib/auth.js';

export async function onRequestDelete(context) {
  const { ok, response } = await requirePin(context.env, context.request);
  if (!ok) return response;
  const id = String(context.params.id || '');
  if (!id) return err('Thiếu id AI cần xoá.', 400);
  try {
    const row = await context.env.DB.prepare('SELECT id FROM ai_options WHERE id = ?').bind(id).first();
    if (!row) return err('Không tìm thấy AI này.', 404);
    await context.env.DB.prepare('DELETE FROM ai_options WHERE id = ?').bind(id).run();
    return json({ ok: true });
  } catch (e) {
    return err('Bảng ai_options chưa có — áp migration 012 rồi thử lại.', 503);
  }
}
