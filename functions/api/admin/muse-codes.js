// /api/admin/muse-codes — Quản lý mã kết nối Muse, chỉ Admin sau mã PIN
// (30/11/2026, theo phác thảo Word "Bước kết nối Muse" đã duyệt).
// GET: liệt kê toàn bộ mã + trạng thái + lần cuối hoạt động.
// POST { staff_name }: tạo mã mới dạng TÊN-XXXX (4 ký tự ngẫu nhiên,
// loại O/0/I/1) — thử lại khi trùng mã (cột code UNIQUE).
import { json, err, requirePin, uuid } from '../../_lib/auth.js';
import { genMuseCode, museLinkRow } from '../../_lib/muse-links.js';

export async function onRequestGet(context) {
  const { ok, response } = await requirePin(context.env, context.request);
  if (!ok) return response;
  const { results } = await context.env.DB.prepare(
    'SELECT * FROM muse_links ORDER BY created_at DESC',
  ).all();
  return json({ ok: true, codes: (results || []).map(museLinkRow) });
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
  const staffName = String(body.staff_name || '').trim();
  if (!staffName) return err('Nhập tên nhân viên.', 400);
  if (staffName.length > 100) return err('Tên nhân viên tối đa 100 ký tự.', 400);
  let code = '';
  for (let attempt = 0; attempt < 5 && !code; attempt++) {
    const cand = genMuseCode(staffName);
    const dup = await context.env.DB.prepare('SELECT id FROM muse_links WHERE code = ?')
      .bind(cand).first();
    if (!dup) code = cand;
  }
  if (!code) return err('Không tạo được mã — thử lại.', 500);
  const now = Date.now();
  const id = uuid();
  await context.env.DB.prepare(
    "INSERT INTO muse_links (id, code, staff_name, status, connected_at, last_seen_at, created_at, created_by) VALUES (?, ?, ?, 'unused', NULL, NULL, ?, 'admin')",
  ).bind(id, code, staffName, now).run();
  const row = await context.env.DB.prepare('SELECT * FROM muse_links WHERE id = ?')
    .bind(id).first();
  return json({ ok: true, code: museLinkRow(row) }, 201);
}
