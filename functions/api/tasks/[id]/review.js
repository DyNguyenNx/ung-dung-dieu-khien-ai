// POST /api/tasks/:id/review — Luna kiểm tra kết quả (đề xuất v2 đã duyệt).
// Body: {scores:{prompt, ratio, character, voice, frame} (boolean),
// note?, evidence?} — bảng chấm 5 mục. Lưu review_scores (JSON),
// review_note, review_evidence, review_rounds+1.
// passed = cả 5 mục true.
// - !passed và rounds < 3 → status='waiting' (trả lại làm lại).
// - !passed và rounds >= 3 → {ok, rounds, passed:false,
//   rewrite_original_prompt:true} — Mỹ Linh viết lại prompt gốc, không giao
//   lại mãi. Status giữ nguyên 'review' để frontend hiện trạng thái chờ
//   viết lại prompt.
// - passed → giữ status='review' (duyệt qua endpoint approve hiện có).
// Luna/khách link đều gọi được (optionalAuth).
import { json, err, optionalAuth, nowIso } from '../../../_lib/auth.js';
import { taskRow, loadTask, parseReviewScores } from '../../../_lib/task-row.js';

const SCORE_KEYS = ['prompt', 'ratio', 'character', 'voice', 'frame'];
export const MAX_REVIEW_ROUNDS = 3;

export async function onRequestPost(context) {
  await optionalAuth(context.env, context.request);
  const row = await loadTask(context.env, context.params.id);
  if (!row) return err('Không tìm thấy nhiệm vụ.', 404);
  let body;
  try {
    body = await context.request.json();
  } catch {
    return err('Dữ liệu gửi lên không hợp lệ.', 400);
  }
  const scoresIn = (body.scores && typeof body.scores === 'object') ? body.scores : null;
  if (!scoresIn) return err('Thiếu bảng chấm scores {prompt, ratio, character, voice, frame}.', 400);
  // (a) Chặn vòng > 3 ở backend: đã hết 3 vòng mà vòng trước vẫn fail thì
  // không chấm nữa — Luna phải viết lại prompt gốc rồi mới chấm lại (chu kỳ
  // mới bắt đầu khi PATCH {prompt} reset review_rounds về 0).
  const prevRounds = row.review_rounds || 0;
  const prevScores = parseReviewScores(row);
  const prevPassed = prevScores ? SCORE_KEYS.every((k) => prevScores[k] === true) : false;
  if (prevRounds >= MAX_REVIEW_ROUNDS && !prevPassed) {
    return err('Đã hết 3 vòng sửa — Mỹ Linh viết lại prompt gốc rồi mới chấm lại.', 400);
  }
  const scores = {};
  for (const k of SCORE_KEYS) scores[k] = scoresIn[k] === true;
  const passed = SCORE_KEYS.every((k) => scores[k]);
  const rounds = (row.review_rounds || 0) + 1;
  const note = body.note !== undefined ? String(body.note || '') : (row.review_note || '');
  const evidence = body.evidence !== undefined ? String(body.evidence || '') : (row.review_evidence || '');
  const nextStatus = (!passed && rounds < MAX_REVIEW_ROUNDS) ? 'waiting' : row.status;
  await context.env.DB.prepare(
    'UPDATE tasks SET review_scores = ?, review_note = ?, review_evidence = ?, review_rounds = ?, status = ?, updated_at = ? WHERE id = ?',
  ).bind(JSON.stringify(scores), note || null, evidence || null, rounds, nextStatus, nowIso(), context.params.id).run();
  const out = { ok: true, task_id: context.params.id, rounds, passed };
  if (!passed && rounds >= MAX_REVIEW_ROUNDS) {
    out.rewrite_original_prompt = true;
    out.message = 'Đã trả lại đủ 3 vòng — Mỹ Linh viết lại prompt gốc, không giao lại mãi.';
  } else if (!passed) {
    out.message = `Chưa đạt — trả lại làm lại (vòng ${rounds}/3).`;
  } else {
    out.message = 'Đạt đủ 5/5 mục — chờ Admin duyệt.';
  }
  const updated = await loadTask(context.env, context.params.id);
  out.task = taskRow(updated);
  return json(out);
}
