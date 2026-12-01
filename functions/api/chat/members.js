// GET /api/chat/members — Danh sách thành viên khung chat kèm ảnh đại diện
// (01/12/2026). Mỹ Linh và anh Dy dùng ảnh lưu trong app_settings
// ('avatar:luna' / 'avatar:admin', đổi trong màn Cài đặt), chưa có thì dùng
// ảnh mặc định /assets/luna-avatar.webp và /assets/avatar-anh-dy.jpg.
// Muse nhân viên dùng avatar_url trong muse_links (tự cập nhật qua
// POST /api/muse/avatar hoặc màn Cài đặt), chưa có thì dùng ảnh mặc định
// theo tên (Diễm Quỳnh → /assets/avatar-diem-quynh.png) rồi rơi về chữ
// cái đầu ở client.
import { json } from '../../_lib/auth.js';

export async function onRequestGet(context) {
  const { results } = await context.env.DB.prepare(
    "SELECT staff_name, avatar_url FROM muse_links WHERE status = 'linked' ORDER BY staff_name",
  ).all();
  // Ảnh tự đổi của Mỹ Linh và anh (bảng app_settings, migration 015).
  // Đọc trong try/catch để endpoint vẫn chạy khi bảng chưa được áp.
  let settings = {};
  try {
    const s = await context.env.DB.prepare(
      "SELECT key, value FROM app_settings WHERE key IN ('avatar:luna', 'avatar:admin')",
    ).all();
    for (const r of s.results || []) settings[r.key] = r.value;
  } catch { settings = {}; }
  const members = [
    { name: 'Mỹ Linh', kind: 'luna', avatar_url: settings['avatar:luna'] || '/assets/luna-avatar.webp' },
    { name: 'Dy', kind: 'admin', avatar_url: settings['avatar:admin'] || '/assets/avatar-anh-dy.jpg' },
  ];
  for (const r of results || []) {
    members.push({
      name: r.staff_name,
      kind: 'muse',
      avatar_url: r.avatar_url || (r.staff_name === 'Diễm Quỳnh' ? '/assets/avatar-diem-quynh.png' : null),
    });
  }
  return json({ ok: true, members });
}
