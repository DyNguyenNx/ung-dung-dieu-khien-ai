// POST /api/muse/avatar — Muse tự cập nhật ảnh đại diện của mình (01/12/2026,
// "avatar tự cập nhật theo avatar của Muse").
// Body { code, avatar_url } — avatar_url là URL https://... hoặc đường dẫn
// /assets/...; gửi chuỗi rỗng để gỡ về ảnh mặc định (chữ cái đầu).
// Khung chat lấy ảnh từ đây (muse_links.avatar_url); Mỹ Linh dùng ảnh
// /assets/luna-avatar.webp, anh Dy dùng ảnh profile của mình.
import { json, err } from '../../_lib/auth.js';
import { findLinkByCode } from '../../_lib/muse-links.js';

export async function onRequestPost(context) {
  let body;
  try {
    body = await context.request.json();
  } catch {
    return err('Dữ liệu gửi lên không hợp lệ.', 400);
  }
  const row = await findLinkByCode(context.env, body.code);
  if (!row || row.status !== 'linked') {
    return err('Mã chưa kết nối hoặc đã thu hồi.', 401);
  }
  const url = String(body.avatar_url || '').trim();
  if (url && url.length > 500) return err('Đường dẫn ảnh dài quá 500 ký tự.', 400);
  if (url && !/^https?:\/\//i.test(url) && !url.startsWith('/assets/')) {
    return err('avatar_url phải là URL https://... hoặc đường dẫn /assets/...', 400);
  }
  await context.env.DB.prepare('UPDATE muse_links SET avatar_url = ? WHERE id = ?')
    .bind(url || null, row.id).run();
  return json({ ok: true, staff_name: row.staff_name, avatar_url: url || null });
}
