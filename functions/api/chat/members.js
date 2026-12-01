// GET /api/chat/members — Danh sách thành viên khung chat kèm ảnh đại diện
// (01/12/2026). Mỹ Linh dùng ảnh /assets/luna-avatar.webp, anh Dy dùng ảnh
// profile /assets/avatar-anh-dy.jpg; Muse nhân viên dùng avatar_url trong
// muse_links (tự cập nhật qua POST /api/muse/avatar), chưa có thì dùng ảnh
// mặc định theo tên (Diễm Quỳnh → /assets/avatar-diem-quynh.png) rồi rơi
// về chữ cái đầu ở client.
import { json } from '../../_lib/auth.js';

export async function onRequestGet(context) {
  const { results } = await context.env.DB.prepare(
    "SELECT staff_name, avatar_url FROM muse_links WHERE status = 'linked' ORDER BY staff_name",
  ).all();
  const members = [
    { name: 'Mỹ Linh', kind: 'luna', avatar_url: '/assets/luna-avatar.webp' },
    { name: 'Dy', kind: 'admin', avatar_url: '/assets/avatar-anh-dy.jpg' },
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
