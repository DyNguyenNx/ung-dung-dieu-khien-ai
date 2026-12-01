// POST /api/muse/progress — Muse của nhân viên báo tiến độ nhiệm vụ của mình
// (01/12/2026, theo yêu cầu của anh Dy: "khi Zero nhận việc hay hoàn thành
// thì tự động cập nhật theo tiến độ").
//
// Trước đây Muse chỉ HỎI việc qua GET /api/muse/updates mà không có đường
// báo lại, nên nhiệm vụ cứ nằm ở 'waiting' cho tới khi có người bấm tay.
// Endpoint này là đường báo lại duy nhất của Muse:
//   { code, task_id, status: 'running' | 'completed', progress?, result_url?, note? }
//   - waiting -> running: nhận việc / bắt đầu làm (progress mặc định 0).
//   - running -> running: cập nhật % tiến độ (progress 0-100).
//   - running -> completed: hoàn thành, trả kết quả — nhiệm vụ hiện "Hoàn
//     thành" luôn (anh Dy chốt 01/12: "khi hoàn thành thì check hoàn thành";
//     KHÔNG qua bước chờ duyệt — nút Duyệt trên app hiện không hiện với tài
//     khoản vào bằng link, nên bước duyệt sẽ làm kẹt nhiệm vụ ở review).
//   - Báo xong phải kèm result_url (link kết quả) hoặc note.
// Video dài: Muse báo theo từng CẢNH (nhiệm vụ con); nhiệm vụ cha tự lăn theo:
//   có cảnh running -> cha running; tất cả cảnh completed -> cha completed
//   (progress cha = trung bình % các cảnh). Không cần ai bấm tay.
// Xác thực bằng mã kết nối (findLinkByCode) — chỉ được báo nhiệm vụ giao đúng
// cho tên nhân viên gắn với mã đó, chỉ feature kenh/truyen/anh.
import { json, err, nowIso } from '../../_lib/auth.js';
import { findLinkByCode } from '../../_lib/muse-links.js';
import { loadTask, taskRow } from '../../_lib/task-row.js';

const FEATURES = ['kenh', 'truyen', 'anh'];

function parseProgress(v, fallback) {
  if (v === undefined || v === null || v === '') return fallback;
  const p = parseInt(v, 10);
  if (Number.isNaN(p) || p < 0 || p > 100) return null;
  return p;
}

async function rollupParent(env, parentId) {
  const parent = await loadTask(env, parentId);
  if (!parent) return null;
  const { results } = await env.DB.prepare(
    'SELECT id, status, progress, result_url FROM tasks WHERE parent_task_id = ?',
  ).bind(parentId).all();
  const kids = results || [];
  if (!kids.length) return taskRow(parent);
  const done = kids.filter((k) => k.status === 'review' || k.status === 'completed');
  const anyRunning = kids.some((k) => k.status === 'running');
  const avg = Math.round(kids.reduce((s, k) => s + (k.progress || 0), 0) / kids.length);
  let status = parent.status;
  let progress = avg;
  let resultUrl = parent.result_url || null;
  let note = parent.review_note || null;
  if (done.length === kids.length) {
    // Cha hoàn thành khi TẤT CẢ cảnh đã completed; còn sót cảnh review
    // (luồng cũ trước 01/12) thì cha dừng ở review để không mất dấu.
    status = kids.every((k) => k.status === 'completed') ? 'completed' : 'review';
    progress = 100;
    if (!resultUrl) {
      const last = [...kids].reverse().find((k) => k.result_url);
      if (last) resultUrl = last.result_url;
    }
    note = `Đã xong ${done.length}/${kids.length} cảnh.`;
  } else if (anyRunning && parent.status === 'waiting') {
    status = 'running';
  }
  if (status !== parent.status || progress !== (parent.progress || 0)
    || resultUrl !== (parent.result_url || null) || note !== (parent.review_note || null)) {
    await env.DB.prepare(
      'UPDATE tasks SET status = ?, progress = ?, result_url = ?, review_note = ?, updated_at = ? WHERE id = ?',
    ).bind(status, progress, resultUrl, note, nowIso(), parentId).run();
    return taskRow(await loadTask(env, parentId));
  }
  return taskRow(parent);
}

export async function onRequestPost(context) {
  let body;
  try {
    body = await context.request.json();
  } catch {
    return err('Dữ liệu gửi lên không hợp lệ.', 400);
  }
  const link = await findLinkByCode(context.env, body.code);
  if (!link || link.status !== 'linked') {
    return err('Mã chưa kết nối hoặc đã thu hồi.', 401);
  }
  const taskId = String(body.task_id || '').trim();
  if (!taskId) return err('Thiếu task_id.', 400);
  const row = await loadTask(context.env, taskId);
  if (!row) return err('Không tìm thấy nhiệm vụ.', 404);
  if (row.assignee_name !== link.staff_name) {
    return err('Nhiệm vụ này không phải của bạn.', 403);
  }
  if (!FEATURES.includes(row.feature)) {
    return err('Nhiệm vụ này không thuộc luồng xây kênh.', 400);
  }
  const to = String(body.status || '').trim();
  if (to !== 'running' && to !== 'completed') {
    return err("Trạng thái báo chỉ nhận 'running' (đang làm) hoặc 'completed' (đã xong).", 400);
  }
  const from = row.status;
  if (from === 'review' || from === 'completed' || from === 'error') {
    return err(`Nhiệm vụ đã ở trạng thái "${from}" — không báo tiến độ được nữa.`, 409);
  }
  if (from === 'waiting' && to !== 'running') {
    return err('Nhiệm vụ đang chờ — báo running khi bắt đầu làm rồi mới báo xong được.', 409);
  }
  const progress = parseProgress(body.progress, to === 'completed' ? 100 : (row.progress || 0));
  if (progress === null) return err('Tiến độ phải từ 0 đến 100.', 400);
  const resultUrl = String(body.result_url || '').trim();
  const note = String(body.note || '').trim();
  if (to === 'completed' && !resultUrl && !note) {
    return err('Báo xong cần kèm link kết quả (result_url) hoặc ghi chú (note).', 400);
  }
  await context.env.DB.prepare(
    'UPDATE tasks SET status = ?, progress = ?, result_url = COALESCE(NULLIF(?, \'\'), result_url), review_note = COALESCE(NULLIF(?, \'\'), review_note), updated_at = ? WHERE id = ?',
  ).bind(to, progress, resultUrl, note, nowIso(), taskId).run();
  const updated = taskRow(await loadTask(context.env, taskId));
  let parent = null;
  if (row.parent_task_id) parent = await rollupParent(context.env, row.parent_task_id);
  return json({ ok: true, task: updated, parent });
}
