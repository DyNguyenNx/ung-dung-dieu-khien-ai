// /api/admin/ai-options — Quản lý danh sách AI, chỉ Admin sau mã PIN
// (01/12/2026, refocus + quản lý AI).
// GET: liệt kê toàn bộ AI.
// POST { name, kind, screens }: thêm AI mới. kind chỉ 'auto' hoặc 'luna' —
// 'muse' (Muse nhân viên) KHÔNG thêm tay, tự hiện theo kết nối
// (GET /api/muse/linked). screens: 'all' hoặc danh sách màn (kenh/truyen/
// anh) cách nhau bằng dấu phẩy.
import { json, err, requirePin, uuid } from '../../../_lib/auth.js';

const SCREENS = ['kenh', 'truyen', 'anh'];

function aiOptionRow(r) {
  return { id: r.id, name: r.name, kind: r.kind, screens: r.screens, sort_order: r.sort_order, created_at: r.created_at };
}

export async function onRequestGet(context) {
  const { ok, response } = await requirePin(context.env, context.request);
  if (!ok) return response;
  try {
    const { results } = await context.env.DB.prepare(
      'SELECT * FROM ai_options ORDER BY sort_order ASC, name ASC',
    ).all();
    return json({ ok: true, options: (results || []).map(aiOptionRow) });
  } catch (e) {
    return err('Bảng ai_options chưa có — áp migration 012 rồi thử lại.', 503);
  }
}

export async function onRequestPost(context) {
  const { ok, response } = await requirePin(context.env, context.request);
  if (!ok) return response;
  let body;
  try {
    body = await context.request.json();
  } catch {
    return err('Dữ liệu gửi lên không hợp lệ.', 400);
  }
  const name = String(body.name || '').trim();
  if (!name) return err('Nhập tên AI hiển thị.', 400);
  if (name.length > 100) return err('Tên AI tối đa 100 ký tự.', 400);
  const kind = String(body.kind || 'auto').trim();
  if (kind !== 'auto' && kind !== 'luna') {
    return err('Loại AI chỉ được là AI tự động hoặc Thư Ký Mỹ Linh — Muse nhân viên tự hiện theo kết nối, không thêm tay.', 400);
  }
  let screens = String(body.screens || 'all').trim();
  if (screens !== 'all') {
    const parts = screens.split(',').map((x) => x.trim()).filter(Boolean);
    if (!parts.length || parts.some((p) => !SCREENS.includes(p))) {
      return err('Màn áp dụng chỉ được là Tất cả màn hoặc một trong: Dựng video, Viết content, Thiết kế hình ảnh.', 400);
    }
    screens = [...new Set(parts)].join(',');
  }
  try {
    const maxRow = await context.env.DB.prepare('SELECT MAX(sort_order) AS m FROM ai_options').first();
    const sortOrder = (maxRow && typeof maxRow.m === 'number' ? maxRow.m : 0) + 1;
    const id = uuid();
    const now = Date.now();
    await context.env.DB.prepare(
      'INSERT INTO ai_options (id, name, kind, screens, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    ).bind(id, name, kind, screens, sortOrder, now).run();
    const row = await context.env.DB.prepare('SELECT * FROM ai_options WHERE id = ?').bind(id).first();
    return json({ ok: true, option: aiOptionRow(row) }, 201);
  } catch (e) {
    return err('Bảng ai_options chưa có — áp migration 012 rồi thử lại.', 503);
  }
}
