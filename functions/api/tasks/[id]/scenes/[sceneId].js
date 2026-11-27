// PATCH /api/tasks/:id/scenes/:sceneId — Sửa 1 cảnh của video dài
// (đề xuất v2 đã duyệt 27/11: nút Sửa cảnh). Chỉ cập nhật nhiệm vụ con đó:
// đổi prompt → prompt cũ append vào payload.prompt_versions, prompt mới
// thành payload.prompt (prompt hiện hành của cảnh); cập nhật payload.scene
// (start/end/narration/image_ref/frame_link); status='waiting' (làm lại
// theo prompt mới). KHÔNG tạo nhiệm vụ mới, KHÔNG trừ lượt.
import { json, err, optionalAuth, nowIso } from '../../../../_lib/auth.js';
import { taskRow, loadTask, parsePayload } from '../../../../_lib/task-row.js';

// (b) start/end của cảnh lưu dạng số: chuỗi số ("40") → 40; rỗng giữ rỗng.
function toSceneNumber(v) {
  if (v === undefined || v === null || v === '') return '';
  const n = Number(v);
  return Number.isFinite(n) ? n : String(v);
}

export async function onRequestPatch(context) {
  await optionalAuth(context.env, context.request);
  const parent = await loadTask(context.env, context.params.id);
  if (!parent) return err('Không tìm thấy nhiệm vụ.', 404);
  const scene = await loadTask(context.env, context.params.sceneId);
  if (!scene || scene.parent_task_id !== context.params.id) {
    return err('Không tìm thấy cảnh của nhiệm vụ này.', 404);
  }
  let body;
  try {
    body = await context.request.json();
  } catch {
    return err('Dữ liệu gửi lên không hợp lệ.', 400);
  }
  const payload = parsePayload(scene) || {};
  const sceneObj = (payload.scene && typeof payload.scene === 'object') ? { ...payload.scene } : {};
  let changed = false;
  if (body.prompt !== undefined) {
    const next = String(body.prompt || '').trim();
    if (!next) return err('Thiếu prompt mới.', 400);
    const versions = Array.isArray(payload.prompt_versions) ? payload.prompt_versions : [];
    if (payload.prompt) versions.push({ prompt: payload.prompt, replaced_at: nowIso() });
    payload.prompt = next;
    payload.prompt_versions = versions;
    changed = true;
  }
  for (const key of ['start', 'end', 'narration', 'image_ref', 'frame_link']) {
    if (body[key] !== undefined) {
      // (b) start/end lưu dạng SỐ (chuỗi "40" → 40), các field khác giữ chuỗi.
      sceneObj[key] = (key === 'start' || key === 'end')
        ? toSceneNumber(body[key])
        : String(body[key] || '');
      changed = true;
    }
  }
  if (!changed) return err('Không có trường nào để cập nhật.', 400);
  payload.scene = sceneObj;
  // (b) Đổi mốc start/end thì cập nhật luôn tiêu đề nhiệm vụ con theo mốc
  // mới: bỏ hậu tố " — Cảnh N (...)" cũ, gắn lại theo mốc hiện tại.
  let newTitle = null;
  if (body.start !== undefined || body.end !== undefined) {
    const idx = Number.isInteger(sceneObj.index) ? sceneObj.index + 1 : '';
    const base = String(scene.title || '').replace(/ — Cảnh \d+( \([^)]*\))?$/, '');
    const hasMarks = sceneObj.start !== '' && sceneObj.start !== undefined && sceneObj.start !== null
      || sceneObj.end !== '' && sceneObj.end !== undefined && sceneObj.end !== null;
    newTitle = hasMarks ? `${base} — Cảnh ${idx} (${sceneObj.start}–${sceneObj.end})` : `${base} — Cảnh ${idx}`;
  }
  const updateSql = newTitle !== null
    ? "UPDATE tasks SET payload = ?, title = ?, status = 'waiting', updated_at = ? WHERE id = ?"
    : "UPDATE tasks SET payload = ?, status = 'waiting', updated_at = ? WHERE id = ?";
  const updateArgs = newTitle !== null
    ? [JSON.stringify(payload), newTitle, nowIso(), context.params.sceneId]
    : [JSON.stringify(payload), nowIso(), context.params.sceneId];
  await context.env.DB.prepare(updateSql).bind(...updateArgs).run();
  const updated = await loadTask(context.env, context.params.sceneId);
  return json({ ok: true, scene: taskRow(updated) });
}
