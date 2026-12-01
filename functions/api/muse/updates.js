// GET /api/muse/updates?code=… — Muse đã kết nối hỏi "có việc mới cho tôi
// không" (30/11/2026, theo phác thảo Word "Bước kết nối Muse" đã duyệt).
// App KHÔNG đẩy thẳng vào Muse được (không có kênh đẩy riêng) — cơ chế là
// Muse hỏi, app trả ngay. Mỗi lần hỏi cập nhật last_seen_at = giờ hỏi.
// Việc mới = nhiệm vụ + tin Hộp thư giao cho đúng staff_name gắn với mã,
// có created_at (tin nhắn: updated_at khi Luna trả lời) sau lần hỏi trước.
// - new_tasks: nhiệm vụ xây kênh (kenh/truyen/anh) — không tính tin nhắn,
  // không tính nhiệm vụ cũ web/page/designweb (đã ẩn khỏi app từ 01/12).
// - new_messages: tin hộp thư CŨ feature='chat' mà Luna đã trả lời
//   (status='review', updated_at sau lần hỏi trước) — tin nhân viên tự gửi
//   cho Luna không tính là việc mới của Muse.
// - new_chat (01/12): tin trong KHUNG CHAT mới (phòng chung + tin riêng
//   của đúng Muse đó + phòng Sếp Dy nếu được mời), tạo sau lần hỏi trước,
//   TRỪ tin của chính Muse đó gửi (không tự báo tin mình).
// Mã sai / chưa kết nối / đã thu hồi → 401.
import { json, err } from '../../_lib/auth.js';
import { findLinkByCode } from '../../_lib/muse-links.js';
import { chatMessageRow } from '../../_lib/chat-rooms.js';

export async function onRequestGet(context) {
  const url = new URL(context.request.url);
  const row = await findLinkByCode(context.env, url.searchParams.get('code'));
  if (!row || row.status !== 'linked') {
    return err('Mã chưa kết nối hoặc đã thu hồi.', 401);
  }
  const baselineMs = row.last_seen_at || row.connected_at || 0;
  const baselineIso = new Date(baselineMs).toISOString();
  const name = row.staff_name;
  const { results: newTasks } = await context.env.DB.prepare(
    `SELECT id, feature, title, status, created_at FROM tasks
     WHERE assignee_name = ? AND feature IN ('kenh','truyen','anh') AND created_at > ?
     ORDER BY created_at ASC LIMIT 50`,
  ).bind(name, baselineIso).all();
  const { results: newMessages } = await context.env.DB.prepare(
    `SELECT id, title, status, created_at, updated_at, result_text FROM tasks
     WHERE assignee_name = ? AND feature = 'chat' AND status = 'review' AND updated_at > ?
     ORDER BY updated_at ASC LIMIT 50`,
  ).bind(name, baselineIso).all();
  // Tin trong khung chat mới: phòng chung + tin riêng của đúng Muse này +
  // phòng Sếp Dy nếu được mời; chỉ tin của người khác gửi (không tính tin
  // chính Muse này gửi). Phòng nào cũng lấy được vì baseline là mili-giây.
  const invited = await context.env.DB.prepare(
    'SELECT 1 FROM room_members WHERE room = ? AND member_name = ?',
  ).bind('sep-dy', name).first();
  const chatRooms = ['chung', 'rieng:' + name];
  if (invited) chatRooms.push('sep-dy');
  const placeholders = chatRooms.map(() => '?').join(',');
  const { results: newChat } = await context.env.DB.prepare(
    `SELECT * FROM chat_messages
     WHERE room IN (${placeholders}) AND created_at > ? AND sender_name != ?
     ORDER BY created_at ASC LIMIT 50`,
  ).bind(...chatRooms, baselineMs, name).all();
  const now = Date.now();
  await context.env.DB.prepare('UPDATE muse_links SET last_seen_at = ? WHERE id = ?')
    .bind(now, row.id).run();
  const tasks = (newTasks || []).map((t) => ({
    ...t,
    detail_url: `/api/tasks/${t.id}`,
  }));
  const messages = newMessages || [];
  const chat = (newChat || []).map(chatMessageRow);
  return json({
    ok: true,
    staff_name: name,
    has_new: tasks.length > 0 || messages.length > 0 || chat.length > 0,
    new_tasks: tasks,
    new_messages: messages,
    new_chat: chat,
    last_seen_at: new Date(now).toISOString(),
    // Đường báo tiến độ (01/12): Muse tự báo khi nhận việc / đang làm / xong
    // — app tự cập nhật trạng thái, không cần ai bấm tay. Lấy brief đầy đủ
    // (prompt, kịch bản, cảnh) qua GET detail_url của từng nhiệm vụ.
    report: {
      method: 'POST',
      url: '/api/muse/progress',
      body: {
        code: 'mã kết nối của bạn',
        task_id: 'id nhiệm vụ',
        status: 'running | completed',
        progress: '0-100 (khi running)',
        result_url: 'link kết quả (khi xong)',
        note: 'ghi chú (khi xong)',
      },
      rules: [
        'Bắt đầu làm nhiệm vụ nào thì báo ngay status running cho nhiệm vụ đó.',
        'Video dài: báo theo từng cảnh (nhiệm vụ con) — nhiệm vụ cha tự lăn theo các cảnh, không cần báo riêng cho cha.',
        'Đang làm thì báo lại progress 0-100 khi có tiến triển.',
        'Xong thì báo status completed kèm result_url hoặc note — nhiệm vụ hiện "Hoàn thành" luôn, không qua bước chờ duyệt.',
      ],
    },
    // Đường chat (01/12): Muse gửi tin vào khung chat — phòng chung để hỏi
    // chung, tin riêng 'rieng:<tên của bạn>' để nói riêng với Mỹ Linh.
    // Tin mới trong khung chat hiện trong new_chat ở trên (không nằm trong
    // new_messages — đó là hộp thư cũ).
    chat: {
      method: 'POST',
      url: '/api/muse/chat',
      body: {
        code: 'mã kết nối của bạn',
        room: "chung | rieng:<tên của bạn> | sep-dy (khi được mời)",
        body: 'nội dung tin nhắn',
        reply_to: 'id tin muốn trả lời (không bắt buộc — lấy id từ GET /api/chat hoặc new_chat)',
      },
      rooms_you_can_send_to: chatRooms,
      rules: [
        'Hỏi chung trong phòng chung; hỏi riêng Mỹ Linh thì gửi vào tin riêng của bạn.',
        'Gửi tin không làm trôi trạng thái tin mới — chỉ lần hỏi /api/muse/updates mới cập nhật last_seen_at.',
        'Trả lời một tin: gửi kèm reply_to là id của tin đó — tin của bạn sẽ hiện kèm trích dẫn tin gốc.',
        'Đính kèm file: tải file lên trước qua POST /api/chat/upload (form multipart: file + room + sender_name là tên của bạn) rồi gửi kèm attachment trả về trong body.',
      ],
    },
  });
}
