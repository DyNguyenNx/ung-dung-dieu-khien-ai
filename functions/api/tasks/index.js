// /api/tasks — Danh sách + tạo nhiệm vụ.
// GET  ?feature=&status=&today=1&limit=  (nhân viên chỉ thấy việc của mình;
//   khách vào bằng link thấy việc chung)
// POST {feature, title, payload}         (kiểm tra lượt dùng theo tuần ISO)
// POST multipart (Thiết kế hình ảnh — Yêu cầu 33: refPhotos[] tối đa 4 ảnh
// mẫu gửi kèm Gemini): fields + ảnh
// [refocus 01/12/2026] Chỉ còn 3 tính năng xây kênh (kenh/truyen/anh) + tin
// nhắn hộp thư (chat). Nhiệm vụ cũ web/page/designweb vẫn trong D1, chỉ ẩn
// khỏi danh sách và Dashboard — xem được qua chi tiết từng nhiệm vụ.
//
// Link mode (Word v3, 25/11/2026): không bắt buộc đăng nhập (optionalAuth).
// Khách link dùng user_id='link' + assignee_name lấy từ body (mặc định
// 'Khách vào bằng link'); session user cũ giữ nguyên hành vi.
//
// Nhiệm vụ video (đề xuất v2 đã duyệt 27/11): feature='kenh', body thêm
// assignee_name, project_id, due_at, video: {mode, duration_sec, style,
// camera, prompt, script, timeline, voice_sample, character_id,
// skill_template, scenes:[{start,end,narration,image_ref,frame_link,prompt}]}.
// Video NGẮN (duration_sec <= 60 hoặc mode='short'): 1 nhiệm vụ,
// payload.prompt = prompt hiện hành duy nhất. Video DÀI: 1 nhiệm vụ cha +
// 1 nhiệm vụ con / cảnh (parent_task_id = id cha, payload.scene + prompt
// riêng của cảnh). Hạn mức video: 10 lượt/tuần/nhân viên, tính THEO VIDEO
// (chỉ nhiệm vụ cha), theo assignee_name; nhiệm vụ con không tính lượt;
// admin (session role admin) không giới hạn.
import { json, err, FEATURES, FEATURE_KEYS, TASK_STATUSES, optionalAuth, getLimit, getUsedThisWeek, getVideoUsedThisWeek, VIDEO_WEEKLY_LIMIT, nowIso, uuid, isLunaAi } from '../../_lib/auth.js';
import { taskRow } from '../../_lib/task-row.js';
import { notifyBrief, MAX_REF_PHOTOS, MAX_PHOTO_BYTES } from '../../_lib/telegram.js';
import { runPollinationsImageTask, POLLINATIONS_KEY_MISSING_MSG } from '../../_lib/pollinations-image.js';
import { gateInitialStatus } from '../../_lib/queue.js';

// User hệ thống cho khách vào bằng link (seed trong migration 009).
export const LINK_USER_ID = 'link';
export const LINK_DEFAULT_NAME = 'Khách vào bằng link';

export async function onRequestGet(context) {
  const { user } = await optionalAuth(context.env, context.request);
  const url = new URL(context.request.url);
  const feature = url.searchParams.get('feature');
  const status = url.searchParams.get('status');
  const today = url.searchParams.get('today') === '1';
  const limit = Math.min(Math.max(parseInt(url.searchParams.get('limit') || '100', 10) || 100, 1), 500);
  if (feature && !FEATURE_KEYS.includes(feature)) return err('Tính năng không hợp lệ.', 400);
  const where = [];
  const args = [];
  if (user && user.role !== 'admin') {
    where.push('t.user_id = ?');
    args.push(user.id);
  }
  // [refocus 01/12] Chỉ hiện việc xây kênh — nhiệm vụ cũ web/page/designweb
  // vẫn trong D1 nhưng ẩn khỏi danh sách (xem được qua chi tiết từng nhiệm vụ).
  // Tin nhắn hộp thư (chat) giữ lại để Hộp thư đọc chung từ endpoint này.
  where.push("t.feature IN ('kenh','truyen','anh','chat')");
  if (feature) {
    if (!FEATURE_KEYS.includes(feature)) return err('Tính năng không hợp lệ.', 400);
    where.push('t.feature = ?');
    args.push(feature);
  }
  if (status) {
    if (!TASK_STATUSES.includes(status)) return err('Trạng thái không hợp lệ.', 400);
    where.push('t.status = ?');
    args.push(status);
  }
  if (today) where.push(`strftime('%Y-%m-%d', t.created_at, '+7 hours') = strftime('%Y-%m-%d', 'now', '+7 hours')`);
  const sql = `SELECT t.*, u.name AS user_name, u.email AS user_email
    FROM tasks t JOIN users u ON u.id = t.user_id
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY t.created_at DESC LIMIT ?`;
  args.push(limit);
  const { results } = await context.env.DB.prepare(sql).bind(...args).all();
  return json({ ok: true, tasks: (results || []).map(taskRow) });
}

function checkPhotos(files, max, label) {
  if (files.length > max) return `Tối đa ${max} ${label} mỗi nhiệm vụ (đang gửi ${files.length}).`;
  for (const f of files) {
    if (!f.type || !f.type.startsWith('image/')) return `File “${f.name || 'không tên'}” không phải ảnh — chỉ nhận file ảnh.`;
    if (f.size > MAX_PHOTO_BYTES) return `Ảnh “${f.name || 'không tên'}” nặng hơn 5MB — hãy nén nhỏ lại rồi gửi.`;
  }
  return '';
}

// ---------- Nhiệm vụ video ----------
function isVideoBody(body) {
  return body.video !== undefined && body.video !== null && typeof body.video === 'object' && !Array.isArray(body.video);
}
function sceneListOf(video) {
  const raw = Array.isArray(video.scenes) ? video.scenes
    : Array.isArray(video.timeline) ? video.timeline : [];
  return raw.filter((s) => s && typeof s === 'object');
}
function videoModeOf(video) {
  if (video.mode === 'long') return 'long';
  if (video.mode === 'short') return 'short';
  const dur = parseInt(video.duration_sec, 10);
  if (!isNaN(dur)) return dur <= 60 ? 'short' : 'long';
  return 'short';
}
// B3: allowlist field video hợp lệ — giữ nguyên object client gửi, chỉ lọc
// field lạ. start/end (cả ở video.scenes) chuẩn hóa về số khi parse được.
const VIDEO_FIELDS = ['mode', 'duration_sec', 'style', 'camera', 'prompt', 'script', 'timeline', 'voice_sample', 'voice', 'character_id', 'skill_template', 'ratio', 'ref_360', 'keep_character', 'scenes'];
function toNumberOrKeep(v) {
  if (v === undefined || v === null || v === '') return v === '' ? '' : v;
  const n = Number(v);
  return Number.isFinite(n) ? n : v;
}
function sanitizeVideo(video, mode) {
  const out = {};
  for (const k of VIDEO_FIELDS) {
    if (video[k] === undefined) continue;
    out[k] = video[k];
  }
  out.mode = mode;
  out.duration_sec = video.duration_sec !== undefined ? parseInt(video.duration_sec, 10) || null : null;
  for (const k of ['style', 'camera', 'prompt', 'script', 'voice_sample', 'voice', 'character_id', 'skill_template', 'ratio']) {
    if (out[k] !== undefined && out[k] !== null) out[k] = String(out[k]);
  }
  if (Array.isArray(out.scenes)) {
    out.scenes = out.scenes.map((s) => {
      if (!s || typeof s !== 'object') return s;
      const c = { ...s };
      if (c.start !== undefined) c.start = toNumberOrKeep(c.start);
      if (c.end !== undefined) c.end = toNumberOrKeep(c.end);
      return c;
    });
  }
  if (Array.isArray(out.timeline)) {
    out.timeline = out.timeline.map((s) => {
      if (!s || typeof s !== 'object') return s;
      const c = { ...s };
      if (c.start !== undefined) c.start = toNumberOrKeep(c.start);
      if (c.end !== undefined) c.end = toNumberOrKeep(c.end);
      return c;
    });
  }
  return out;
}
const TASK_INSERT_SQL =
  'INSERT INTO tasks (id, user_id, feature, title, status, progress, payload, result_url, result_html, result_text, result_image, result_versions, assignee_name, parent_task_id, due_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 0, ?, NULL, NULL, NULL, NULL, NULL, ?, ?, ?, ?, ?)';

export async function onRequestPost(context) {
  const { user } = await optionalAuth(context.env, context.request);
  const ct = context.request.headers.get('Content-Type') || '';
  let body;
  let clientPhotos = [];
  let refPhotos = [];
  try {
    if (ct.includes('multipart/form-data')) {
      const fd = await context.request.formData();
      const raw = fd.get('payload');
      body = raw ? JSON.parse(String(raw)) : {};
      clientPhotos = fd.getAll('clientPhotos').filter((f) => f && typeof f !== 'string');
      refPhotos = fd.getAll('refPhotos').filter((f) => f && typeof f !== 'string');
    } else {
      body = await context.request.json();
    }
  } catch {
    return err('Dữ liệu gửi lên không hợp lệ.', 400);
  }
  const feature = String(body.feature || '');
  let title = String(body.title || '').trim();
  if (!FEATURE_KEYS.includes(feature)) return err('Tính năng không hợp lệ.', 400);
  // Tin nhắn hộp thư (30/11/2026): feature 'chat' — nội dung nằm ở
  // payload.message; tiêu đề lấy 100 ký tự đầu nếu client không gửi.
  const isChat = feature === 'chat';
  let chatMessage = '';
  if (isChat) {
    const p = (body.payload && typeof body.payload === 'object' && !Array.isArray(body.payload)) ? body.payload : {};
    chatMessage = String(p.message || '').trim();
    if (!chatMessage) return err('Nhập tin nhắn trước khi gửi.', 400);
    if (chatMessage.length > 5000) return err('Tin nhắn tối đa 5000 ký tự.', 400);
    if (!title) title = chatMessage.length > 100 ? chatMessage.slice(0, 100) + '…' : chatMessage;
  }
  if (!title) return err('Thiếu tiêu đề nhiệm vụ.', 400);
  if (body.payload !== undefined && (typeof body.payload !== 'object' || body.payload === null || Array.isArray(body.payload))) {
    return err('Payload phải là object JSON.', 400);
  }
  // Người nhận: session user thì lấy tên tài khoản; khách link lấy tên hiển
  // thị từ body (tên của Muse nhân viên), mặc định 'Khách vào bằng link'.
  const ownerId = user ? user.id : LINK_USER_ID;
  const assigneeName = user
    ? (String(body.assignee_name || '').trim() || user.name)
    : (String(body.assignee_name || '').trim() || LINK_DEFAULT_NAME);
  const dueAt = body.due_at ? String(body.due_at).trim() : null;
  const projectId = body.project_id ? String(body.project_id).trim() : null;
  if (projectId) {
    const proj = await context.env.DB.prepare('SELECT id FROM video_projects WHERE id = ?').bind(projectId).first();
    if (!proj) return err('Không tìm thấy dự án video.', 400);
  }
  if (feature === 'anh') {
    // Yêu cầu 35: Thiết kế hình ảnh nhận ảnh mẫu (tối đa 4, mỗi ảnh ≤ 5MB)
    // để gửi kèm Pollinations làm tham chiếu phong cách / sửa / ghép.
    const bad = checkPhotos(refPhotos, MAX_REF_PHOTOS, 'ảnh mẫu');
    if (bad) return err(bad, 400);
    if (clientPhotos.length) return err('Thiết kế hình ảnh chỉ nhận ảnh mẫu (refPhotos), không nhận ảnh thật của khách.', 400);
  } else if (clientPhotos.length || refPhotos.length) {
    return err('Chỉ nhiệm vụ Thiết kế hình ảnh mới nhận ảnh đính kèm.', 400);
  }

  const video = isVideoBody(body) ? body.video : null;
  if (video && feature !== 'kenh') {
    return err('Nhiệm vụ video dùng tính năng Xây dựng kênh (kenh).', 400);
  }
  // Hạn mức video (chỉ nhiệm vụ video): 10 lượt/tuần/nhân viên theo
  // assignee_name, tính theo video (cha). Admin session không giới hạn.
  // Nhiệm vụ video KHÔNG chịu thêm hạn mức cũ 1 lần/tuần/tính năng.
  let videoQuota = null;
  if (video) {
    const used = await getVideoUsedThisWeek(context.env, assigneeName);
    videoQuota = { used, limit: VIDEO_WEEKLY_LIMIT, remaining: Math.max(0, VIDEO_WEEKLY_LIMIT - used) };
    const isAdmin = !!(user && user.role === 'admin');
    if (!isAdmin && used >= VIDEO_WEEKLY_LIMIT) {
      return err(
        `Hết lượt video tuần này (${used}/${VIDEO_WEEKLY_LIMIT}) cho “${assigneeName}”. Hạn mức tính theo video — video dài nhiều cảnh vẫn tính 1 lượt. Chờ tuần sau hoặc nhờ Admin tăng lượt.`,
        429,
        { quota: { used, limit: VIDEO_WEEKLY_LIMIT, remaining: 0 } },
      );
    }
  }

  // Giới hạn lượt cũ: Admin (anh Dy) không bị giới hạn; nhân viên bị giới hạn
  // theo bảng user_limits, không có dòng override thì mặc định 1 lần/tuần.
  // Khách link không có tài khoản nên không áp hạn mức cũ (chỉ video mới
  // chịu hạn mức 10 lượt/tuần ở trên).
  let quota = null;
  if (!video && !isChat && user && user.role !== 'admin') {
    const limit = await getLimit(context.env, user.id, feature);
    const used = await getUsedThisWeek(context.env, user.id, feature);
    quota = { used, limit };
    if (used >= limit) {
      return err(
        `Hết lượt ${FEATURES[feature]} tuần này (${used}/${limit}). Muốn dùng thêm, hãy mua thêm lượt hoặc nhờ Admin setup tăng lượt.`,
        429,
        { quota: { used, limit, remaining: 0 } },
      );
    }
  }

  // Yêu cầu 28 + 30: nhiệm vụ qua cầu nối Luna vào trạng thái 'luna'.
  // Video kênh: qua Luna khi AI phụ trách là Thư Ký Mỹ Linh.
  // [refocus 01/12] Nhiệm vụ giao cho Muse của nhân viên (payload.ai =
  // "Muse của {Tên}") vào trạng thái 'waiting' — không chạy mô phỏng,
  // không qua cổng hàng chờ, không gửi brief Telegram; Muse của nhân viên
  // đó thấy việc khi hỏi /api/muse/updates kèm mã kết nối.
  const payloadObj = body.payload ? { ...body.payload } : {};
  if (video && video.ai && !payloadObj.ai) payloadObj.ai = video.ai;
  if (isChat) {
    payloadObj.kind = 'chat';
    payloadObj.message = chatMessage;
    payloadObj.sender_name = assigneeName;
  }
  const isLunaTask = feature === 'kenh' && !!video && isLunaAi(payloadObj.ai);
  const isMuseTask = typeof payloadObj.ai === 'string' && payloadObj.ai.indexOf('Muse của ') === 0;
  // Yêu cầu 35: Thiết kế hình ảnh chạy Pollinations thật ở server (thay
  // Gemini từ YC33 — quota free của Gemini cho model tạo ảnh = 0). Thiếu key
  // thì nhiệm vụ sang 'error' NGAY lúc tạo (kèm lý do rõ ràng) — không giả
  // vờ thành công, không chạy mô phỏng.
  const pollinationsMissingKey = feature === 'anh' && !isMuseTask && !context.env.POLLINATIONS_API_KEY;
  if (pollinationsMissingKey) {
    payloadObj.pollinations = { error: POLLINATIONS_KEY_MISSING_MSG, at: nowIso() };
  }
  // Yêu cầu 45 (sửa luật 17/11/2026): xếp hàng chờ theo AI phụ trách
  // (payload.ai) — cùng AI thì tối đa 1 Đang tạo, khác AI chạy song song.
  // Nhiệm vụ không có AI giữ cổng theo tính năng. 'anh' không còn được miễn:
  // việc ảnh dùng AI khác với việc của Luna nên tự chạy song song; hai việc
  // ảnh cùng AI thì xếp hàng như luật chung. Lỗi thiếu key không qua hàng chờ.
  // Tin nhắn vào thẳng trạng thái 'luna' (chờ Thư Ký Mỹ Linh đọc), KHÔNG qua
  // cổng xếp hàng — tin nhắn nào cũng phải tới được Luna ngay.
  let initialStatus = isChat ? 'luna' : isMuseTask ? 'waiting' : isLunaTask ? 'luna' : (pollinationsMissingKey ? 'error' : 'running');
  if (!isChat && !isMuseTask && (initialStatus === 'luna' || initialStatus === 'running')) {
    initialStatus = await gateInitialStatus(context.env, feature, initialStatus, payloadObj);
  }
  const id = uuid();
  const now = nowIso();
  if (isLunaTask) {
    payloadObj.luna = {
      notified: false,
      photoCount: clientPhotos.length,
      photoNames: clientPhotos.map((f) => f.name || 'anh.jpg'),
      refPhotoCount: refPhotos.length,
      refPhotoNames: refPhotos.map((f) => f.name || 'anh.jpg'),
      photos: [],
      refPhotos: [],
      sendError: '',
      revisions: [],
    };
  }

  // ---------- Nhiệm vụ video: gắn payload.video + prompt hiện hành ----------
  let scenes = [];
  let sceneRows = [];
  if (video) {
    const mode = videoModeOf(video);
    // B3: giữ NGUYÊN object video của client (chỉ lọc field lạ theo allowlist),
    // không dựng lại object mới — tránh lược mất ratio, voice, ref_360,
    // keep_character, scenes, prompt... Chỉ chuẩn hóa mode/duration_sec và
    // start/end của từng cảnh về dạng số.
    const videoObj = sanitizeVideo(video, mode);
    if (projectId) payloadObj.project_id = projectId;
    payloadObj.video = videoObj;
    // 1 video chỉ có 1 prompt hiện hành: prompt nằm ở payload.prompt.
    if (video.prompt !== undefined) payloadObj.prompt = String(video.prompt);
    if (mode === 'long') {
      scenes = sceneListOf(video);
      if (!scenes.length) return err('Video dài phải có ít nhất 1 cảnh (video.scenes).', 400);
    }
  }
  await context.env.DB.prepare(TASK_INSERT_SQL)
    .bind(id, ownerId, feature, title, initialStatus, JSON.stringify(payloadObj), assigneeName, null, dueAt, now, now).run();

  // Video dài: 1 nhiệm vụ con / cảnh — trạng thái 'waiting', KHÔNG qua cổng
  // xếp hàng, KHÔNG tính lượt, KHÔNG gửi brief riêng (brief chỉ gửi 1 lần
  // cho nhiệm vụ cha nếu qua Luna).
  if (video && videoModeOf(video) === 'long') {
    for (let i = 0; i < scenes.length; i++) {
      const s = scenes[i];
      const scenePayload = {
        ...(projectId ? { project_id: projectId } : {}),
        prompt: s.prompt !== undefined ? String(s.prompt) : (payloadObj.prompt || ''),
        scene: {
          index: i,
          // (b) start/end lưu dạng SỐ (0 vẫn là số hợp lệ — không dùng String()).
          start: s.start !== undefined ? toNumberOrKeep(s.start) : '',
          end: s.end !== undefined ? toNumberOrKeep(s.end) : '',
          narration: s.narration !== undefined ? String(s.narration) : '',
          image_ref: s.image_ref !== undefined ? String(s.image_ref) : '',
          frame_link: s.frame_link !== undefined ? String(s.frame_link) : '',
        },
      };
      if (payloadObj.ai) scenePayload.ai = payloadObj.ai;
      const childId = uuid();
      const hasMarks = scenePayload.scene.start !== '' && scenePayload.scene.start !== undefined
        || scenePayload.scene.end !== '' && scenePayload.scene.end !== undefined;
      const label = hasMarks
        ? ` — Cảnh ${i + 1} (${scenePayload.scene.start}–${scenePayload.scene.end})`
        : ` — Cảnh ${i + 1}`;
      await context.env.DB.prepare(TASK_INSERT_SQL)
        .bind(childId, ownerId, feature, title + label, 'waiting', JSON.stringify(scenePayload), assigneeName, id, dueAt, now, now).run();
      const childRow = await context.env.DB.prepare(
        'SELECT t.*, u.name AS user_name, u.email AS user_email FROM tasks t JOIN users u ON u.id = t.user_id WHERE t.id = ?',
      ).bind(childId).first();
      sceneRows.push(taskRow(childRow));
    }
  }

  // Yêu cầu 35: gọi Pollinations BẤT ĐỒNG BỘ (waitUntil) — tạo ảnh mất
  // 10–60 giây nên không chặn response tạo nhiệm vụ; tiến độ thật được cập
  // nhật theo từng chặng (10 prompt đã ghép → 30 đã gửi → 80 đã nhận ảnh → 100).
  if (feature === 'anh' && !isMuseTask && !pollinationsMissingKey && context.waitUntil) {
    context.waitUntil(runPollinationsImageTask(context.env, id, refPhotos));
  }

  // Gửi brief (+ ảnh, chỉ Design Web) sang Telegram (best-effort — lỗi không làm hỏng nhiệm vụ).
  // Video dài: chỉ gửi brief cho nhiệm vụ cha (1 lần), không gửi cho từng cảnh.
  let luna = null;
  if (isLunaTask) {
    const photoFiles = [];
    for (const f of clientPhotos) photoFiles.push({ name: f.name || 'anh.jpg', type: f.type || 'image/jpeg', data: await f.arrayBuffer() });
    const refFiles = [];
    for (const f of refPhotos) refFiles.push({ name: f.name || 'anh.jpg', type: f.type || 'image/jpeg', data: await f.arrayBuffer() });
    const taskForBrief = { id, title, feature, payload: payloadObj };
    const sent = await notifyBrief(context.env, taskForBrief, { name: assigneeName, email: user ? user.email : '' }, photoFiles, refFiles);
    luna = {
      ...payloadObj.luna,
      notified: sent.notified,
      photosSent: sent.photosSent,
      photos: sent.photoFileIds || [],
      refPhotos: sent.refPhotoFileIds || [],
      sendError: sent.error || '',
      sentAt: now,
    };
    payloadObj.luna = luna;
    await context.env.DB.prepare('UPDATE tasks SET payload = ?, updated_at = ? WHERE id = ?')
      .bind(JSON.stringify(payloadObj), nowIso(), id).run();
  }

  const row = await context.env.DB.prepare(
    'SELECT t.*, u.name AS user_name, u.email AS user_email FROM tasks t JOIN users u ON u.id = t.user_id WHERE t.id = ?',
  ).bind(id).first();
  const out = taskRow(row);
  if (quota) {
    quota.used += 1;
    quota.remaining = Math.max(0, quota.limit - quota.used);
    out.quota = quota;
  }
  if (videoQuota) {
    videoQuota.used += 1;
    videoQuota.remaining = Math.max(0, videoQuota.limit - videoQuota.used);
    out.video_quota = videoQuota;
  }
  if (luna) out.luna = luna;
  const res = { ok: true, task: out };
  if (sceneRows.length) res.scenes = sceneRows;
  return json(res, 201);
}
