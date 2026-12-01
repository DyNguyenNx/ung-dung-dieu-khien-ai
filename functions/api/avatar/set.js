// POST /api/avatar/set — Lưu ảnh đại diện đã tải lên (01/12/2026, anh chốt
// 17:34 "mỗi tài khoản tự thay đổi avatar của mình").
// Body { who: 'muse'|'admin'|'luna', avatar_url, code? }.
// avatar_url rỗng = gỡ về ảnh mặc định.
// - muse: mã kết nối còn hiệu lực → cập nhật muse_links.avatar_url
//   (luật kiểm URL giống POST /api/muse/avatar).
// - admin: session admin hoặc mã PIN phòng riêng (requireAdmin) → lưu
//   app_settings 'avatar:admin'.
// - luna: header X-Luna-Secret (Mỹ Linh tự đổi qua cầu nối) hoặc admin
//   (anh là chủ app) → lưu app_settings 'avatar:luna'.
// URL chấp nhận: https://..., /assets/..., /api/chat/file?key=... (dạng
// trả về của POST /api/avatar/upload). Dài tối đa 500 ký tự.
import { json, err, lunaSecretOk, requireAdmin } from '../../_lib/auth.js';
import { findLinkByCode } from '../../_lib/muse-links.js';

function urlOk(url) {
  if (!url) return true; // rỗng = gỡ về mặc định
  if (url.length > 500) return false;
  return (
    /^https?:\/\//i.test(url) ||
    url.startsWith('/assets/') ||
    url.startsWith('/api/chat/file?key=')
  );
}

export async function onRequestPost(context) {
  let body;
  try {
    body = await context.request.json();
  } catch {
    return err('Dữ liệu gửi lên không hợp lệ.', 400);
  }
  const who = String(body.who || '').trim();
  const url = String(body.avatar_url || '').trim();
  if (!urlOk(url)) return err('Đường dẫn ảnh không hợp lệ.', 400);
  const now = Date.now();
  if (who === 'muse') {
    const row = await findLinkByCode(context.env, body.code);
    if (!row || row.status !== 'linked') return err('Mã chưa kết nối hoặc đã thu hồi.', 401);
    await context.env.DB.prepare('UPDATE muse_links SET avatar_url = ? WHERE id = ?')
      .bind(url || null, row.id).run();
    return json({ ok: true, staff_name: row.staff_name, avatar_url: url || null });
  }
  if (who === 'admin') {
    const { response } = await requireAdmin(context.env, context.request);
    if (response) return response;
    if (url) {
      await context.env.DB.prepare(
        'INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?) ' +
        'ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
      ).bind('avatar:admin', url, now).run();
    } else {
      await context.env.DB.prepare('DELETE FROM app_settings WHERE key = ?').bind('avatar:admin').run();
    }
    return json({ ok: true, avatar_url: url || null });
  }
  if (who === 'luna') {
    const lunaOk = await lunaSecretOk(context.env, context.request);
    if (!lunaOk) {
      const { response } = await requireAdmin(context.env, context.request);
      if (response) return response;
    }
    if (url) {
      await context.env.DB.prepare(
        'INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?) ' +
        'ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
      ).bind('avatar:luna', url, now).run();
    } else {
      await context.env.DB.prepare('DELETE FROM app_settings WHERE key = ?').bind('avatar:luna').run();
    }
    return json({ ok: true, avatar_url: url || null });
  }
  return err('Thiếu loại tài khoản (who).', 400);
}
