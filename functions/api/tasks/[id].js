// /api/tasks/:id — Xem / cập nhật / xóa một nhiệm vụ.
// Link mode (Word v3): khách vào bằng link xem/sửa được việc chung (trừ
// feature 'page' — page chỉ admin). Session user cũ giữ nguyên: nhân viên
// chỉ xem/sửa việc của mình, admin xem/sửa hết.
// PATCH {prompt?} — đổi prompt hiện hành của nhiệm vụ (1 video chỉ 1 prompt
// hiện hành): prompt cũ append vào payload.prompt_versions, prompt mới thành
// payload.prompt. Không tạo nhiệm vụ mới, không trừ lượt.
import { json, err, FEATURES, TASK_STATUSES, optionalAuth, nowIso } from '../../_lib/auth.js';
import { taskRow, loadTask, parsePayload } from '../../_lib/task-row.js';
import { promoteNext, isActiveStatus } from '../../_lib/queue.js';

function canAccess(user, row) {
  if (!user) return true; // Khách link: văn phòng chung (page đã chặn riêng).
  return user.role === 'admin' || row.user_id === user.id;
}
function pageForbidden(user, feature) {
  // forbidStaffPage chỉ chặn khi có user; khách link (user null) cũng cấm page.
  if (feature === 'page' && (!user || user.role !== 'admin')) {
    return err('Chăm sóc page chỉ Admin dùng — khách vào bằng link / nhân viên không xem được nhiệm vụ page.', 403);
  }
  return null;
}

export async function onRequestGet(context) {
  const { user } = await optionalAuth(context.env, context.request);
  const row = await loadTask(context.env, context.params.id);
  if (!row) return err('Không tìm thấy nhiệm vụ.', 404);
  // Yêu cầu 38 (bổ sung): Chăm sóc page CHỈ Admin — chặn cả chủ nhiệm vụ là nhân viên.
  const pg = pageForbidden(user, row.feature);
  if (pg) return pg;
  if (!canAccess(user, row)) return err('Không có quyền xem nhiệm vụ này.', 403);
  return json({ ok: true, task: taskRow(row) });
}

export async function onRequestPatch(context) {
  const { user } = await optionalAuth(context.env, context.request);
  const row = await loadTask(context.env, context.params.id);
  if (!row) return err('Không tìm thấy nhiệm vụ.', 404);
  // Yêu cầu 38 (bổ sung): Chăm sóc page CHỈ Admin — chặn cả chủ nhiệm vụ là nhân viên.
  const pg = pageForbidden(user, row.feature);
  if (pg) return pg;
  if (!canAccess(user, row)) return err('Không có quyền sửa nhiệm vụ này.', 403);
  let body;
  try {
    body = await context.request.json();
  } catch {
    return err('Dữ liệu gửi lên không hợp lệ.', 400);
  }
  const sets = [];
  const args = [];
  if (body.status !== undefined) {
    if (!TASK_STATUSES.includes(body.status)) return err('Trạng thái không hợp lệ.', 400);
    // Yêu cầu 28 + 30: nhiệm vụ qua cầu nối Luna (designweb/web/page) đang chờ
    // Luna / chờ duyệt thì chỉ Admin mới đổi trạng thái (duyệt qua
    // POST /api/tasks/:id/approve). Nhân viên không tự chuyển "Chờ Thư Ký
    // Mỹ Linh" / "Chờ anh duyệt" thành Hoàn thành.
    if (['designweb', 'web', 'page'].includes(row.feature) && (row.status === 'luna' || row.status === 'review') && (!user || user.role !== 'admin')) {
      return err(`Nhiệm vụ${FEATURES[row.feature] ? ' ' + FEATURES[row.feature] : ''} đang chờ Thư Ký Mỹ Linh / chờ anh duyệt — chỉ Admin mới đổi trạng thái.`, 403);
    }
    sets.push('status = ?');
    args.push(body.status);
  }
  if (body.progress !== undefined) {
    const p = parseInt(body.progress, 10);
    if (isNaN(p) || p < 0 || p > 100) return err('Tiến độ phải từ 0 đến 100.', 400);
    sets.push('progress = ?');
    args.push(p);
  }
  if (body.result_url !== undefined) {
    sets.push('result_url = ?');
    args.push(body.result_url ? String(body.result_url) : null);
  }
  if (body.payload !== undefined) {
    if (body.payload !== null && (typeof body.payload !== 'object' || Array.isArray(body.payload))) {
      return err('Payload phải là object JSON.', 400);
    }
    sets.push('payload = ?');
    args.push(body.payload ? JSON.stringify(body.payload) : null);
  }
  // Đổi prompt hiện hành (1 video chỉ 1 prompt hiện hành): prompt cũ vào
  // payload.prompt_versions để đối chiếu, prompt mới thành payload.prompt.
  if (body.prompt !== undefined) {
    const next = String(body.prompt || '').trim();
    if (!next) return err('Thiếu prompt mới.', 400);
    const payload = parsePayload(row) || {};
    const versions = Array.isArray(payload.prompt_versions) ? payload.prompt_versions : [];
    if (payload.prompt) versions.push({ prompt: payload.prompt, replaced_at: nowIso() });
    payload.prompt = next;
    payload.prompt_versions = versions;
    sets.push('payload = ?');
    args.push(JSON.stringify(payload));
    // (a) Luna viết lại prompt gốc = bắt đầu chu kỳ chấm mới: nếu đã hết
    // 3 vòng sửa thì reset review_rounds về 0 + xóa review_scores cũ.
    if ((row.review_rounds || 0) >= 3) {
      sets.push('review_rounds = 0');
      sets.push('review_scores = NULL');
    }
  }
  if (!sets.length) return err('Không có trường nào để cập nhật.', 400);
  sets.push('updated_at = ?');
  args.push(nowIso(), context.params.id);
  await context.env.DB.prepare(`UPDATE tasks SET ${sets.join(', ')} WHERE id = ?`).bind(...args).run();
  // Yêu cầu 45: nhiệm vụ vừa NHẢ suất Đang tạo (running/luna → trạng thái khác)
  // thì đẩy việc chờ lên làm tiếp (kể cả mô phỏng frontend finishTask).
  if (body.status !== undefined && isActiveStatus(row.status) && !isActiveStatus(body.status)) {
    await promoteNext(context.env, row.feature, row.payload).catch(() => {});
  }
  const updated = await loadTask(context.env, context.params.id);
  return json({ ok: true, task: taskRow(updated) });
}

export async function onRequestDelete(context) {
  const { user } = await optionalAuth(context.env, context.request);
  const row = await loadTask(context.env, context.params.id);
  if (!row) return err('Không tìm thấy nhiệm vụ.', 404);
  // Yêu cầu 38 (bổ sung): Chăm sóc page CHỈ Admin — chặn cả chủ nhiệm vụ là nhân viên.
  const pg = pageForbidden(user, row.feature);
  if (pg) return pg;
  if (!canAccess(user, row)) return err('Không có quyền xóa nhiệm vụ này.', 403);
  // Xóa nhiệm vụ cha thì xóa kèm các cảnh con (parent_task_id) — trước đây
  // chỉ xóa cha, cảnh con thành mồ côi (QA 27/11).
  await context.env.DB.prepare('DELETE FROM tasks WHERE parent_task_id = ?').bind(context.params.id).run();
  await context.env.DB.prepare('DELETE FROM tasks WHERE id = ?').bind(context.params.id).run();
  // Yêu cầu 45: xóa nhiệm vụ đang chiếm suất Đang tạo thì đẩy việc chờ lên.
  if (isActiveStatus(row.status)) {
    await promoteNext(context.env, row.feature, row.payload).catch(() => {});
  }
  return json({ ok: true });
}
