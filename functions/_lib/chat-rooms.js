// Helpers dùng chung cho khung chat trong Hộp thư (01/12/2026,
// phác thảo Word "Khung chat trong Hộp thư" đã duyệt + gallery v2).
// - Phòng: 'chung' (phòng chat chung) / 'rieng:<tên>' (tin riêng Mỹ Linh
//   với từng người) / 'sep-dy' (phòng riêng của Sếp Dy, chỉ người được mời).
// - Người gửi: kind 'luna' (Mỹ Linh) / 'muse' (Muse nhân viên) / 'admin'
//   (anh Dy). Tên hiển thị: "Diễm Quỳnh" đầy đủ hoặc "Quỳn Quỳn" (thân mật),
//   KHÔNG gọi tắt "Quỳnh" (anh chốt 01/12).
// - LƯU Ý BẢO MẬT (theo mô hình sẵn có của app): nhiệm vụ vốn đọc công khai
//   qua GET /api/tasks; tin chat cũng đọc công khai qua GET /api/chat và
//   client lọc phòng theo người đang dùng. Lọc ở server chỉ áp cho GỬI
//   (ai được gửi vào phòng nào) và cho Muse (xác thực bằng mã).

// Danh sách tên admin — KHỚP mcIsAdminName trong index.html (đổi 1 nơi thì
// đổi cả 2): tên chuẩn hoá (lowercase, đ→d, bỏ dấu, [^a-z0-9]→khoảng trắng,
// gộp khoảng trắng) so với danh sách này.
const ADMIN_NAMES = [
  'dy', 'duy', 'duy nguyen', 'nguyen duy', 'nguyen dy', 'anh dy', 'anh duy',
  'mr dy', 'mr duy', 'mrdy', 'mrduy', 'mr duy nguyen', 'mr nguyen duy',
  'mr nguyen dy',
];

export function normalizeName(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/đ/g, 'd')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

export function isAdminName(name) {
  return ADMIN_NAMES.includes(normalizeName(name));
}

// Tên gọi thân mật trong khung chat: "Diễm Quỳnh" giữ nguyên;
// "Quỳn Quỳn" là biệt danh anh chốt — không chuẩn hoá tên hiển thị ở đây,
// chỉ dùng để hiển thị đúng tên đã lưu.
export function parseRoom(room) {
  const r = String(room || '').trim();
  if (r === 'chung') return { type: 'chung', peer: '' };
  if (r === 'sep-dy') return { type: 'sep-dy', peer: '' };
  if (r.startsWith('rieng:')) {
    const peer = r.slice('rieng:'.length).trim();
    if (peer) return { type: 'rieng', peer };
  }
  return null;
}

export function roomLabel(room) {
  const p = parseRoom(room);
  if (!p) return room;
  if (p.type === 'chung') return 'Phòng chat chung';
  if (p.type === 'sep-dy') return 'Phòng riêng của Sếp Dy';
  return `Mỹ Linh · ${p.peer}`;
}

// Ai được XEM phòng nào (lọc danh sách + đọc tin). meName là tên hiển thị
// tự khai của người đang dùng app (mô hình link sẵn có: tên tự khai, không
// có đăng nhập) — đủ để giao diện chỉ hiện đúng phòng cho đúng người;
// chặn gửi vẫn kiểm ở server bằng mã/secret/PIN. meName rỗng = hook nội bộ
// (xem tất cả để báo cho anh).
export async function canViewRoom(env, room, meName) {
  const p = parseRoom(room);
  if (!p) return false;
  if (!meName) return true;
  if (p.type === 'chung') return true;
  if (isAdminName(meName)) return true; // Anh Dy xem được tất cả.
  if (meName === 'Mỹ Linh') {
    if (p.type === 'rieng') return true; // Mỹ Linh xem các tin riêng của mình.
    const inv = await env.DB.prepare(
      'SELECT 1 FROM room_members WHERE room = ? AND member_name = ?',
    ).bind('sep-dy', 'Mỹ Linh').first();
    return !!inv;
  }
  if (p.type === 'rieng') return p.peer === meName;
  const inv = await env.DB.prepare(
    'SELECT 1 FROM room_members WHERE room = ? AND member_name = ?',
  ).bind('sep-dy', meName).first();
  return !!inv;
}

// Ai được GỬI vào phòng nào (server kiểm tra ở POST /api/chat và
// POST /api/muse/chat). sender = { kind: 'luna'|'muse'|'admin', name }.
export async function canSendToRoom(env, room, sender) {
  const p = parseRoom(room);
  if (!p) return { ok: false, error: 'Phòng không hợp lệ.' };
  if (sender.kind === 'luna') {
    // Mỹ Linh: phòng chung + mọi tin riêng của mình + phòng Sếp Dy nếu được mời.
    if (p.type === 'chung' || p.type === 'rieng') return { ok: true };
    if (p.type === 'sep-dy') {
      const inv = await env.DB.prepare(
        'SELECT 1 FROM room_members WHERE room = ? AND member_name = ?',
      ).bind('sep-dy', 'Mỹ Linh').first();
      return inv ? { ok: true } : { ok: false, error: 'Mỹ Linh chưa được mời vào phòng riêng của Sếp Dy.' };
    }
  }
  if (sender.kind === 'admin') return { ok: true }; // Anh Dy vào được mọi phòng.
  // Muse nhân viên: phòng chung + tin riêng của chính mình + phòng Sếp Dy nếu được mời.
  if (p.type === 'chung') return { ok: true };
  if (p.type === 'rieng') {
    return p.peer === sender.name
      ? { ok: true }
      : { ok: false, error: 'Tin riêng này không phải của bạn.' };
  }
  const inv = await env.DB.prepare(
    'SELECT 1 FROM room_members WHERE room = ? AND member_name = ?',
  ).bind('sep-dy', sender.name).first();
  return inv ? { ok: true } : { ok: false, error: 'Bạn chưa được mời vào phòng riêng của Sếp Dy.' };
}

// Các phòng một người ĐƯỢC XEM (client lọc danh sách theo đó).
export async function visibleRooms(env, sender) {
  const rooms = ['chung'];
  if (sender.kind === 'luna' || sender.kind === 'admin') {
    // Mỹ Linh + anh Dy xem được mọi tin riêng (anh xem tất cả, Mỹ Linh xem các phòng của mình).
    const { results } = await env.DB.prepare(
      "SELECT DISTINCT room FROM chat_messages WHERE room LIKE 'rieng:%'",
    ).all();
    for (const r of results || []) rooms.push(r.room);
  } else {
    rooms.push('rieng:' + sender.name);
  }
  const invited = await env.DB.prepare(
    'SELECT 1 FROM room_members WHERE room = ? AND member_name = ?',
  ).bind('sep-dy', sender.name).first();
  if (invited || sender.kind === 'admin') rooms.push('sep-dy');
  return rooms;
}

export function chatMessageRow(row) {
  if (!row) return null;
  let attachment = null;
  try {
    attachment = row.attachment ? JSON.parse(row.attachment) : null;
  } catch {
    attachment = null;
  }
  // Tin được trả lời (reply_to, migration 014): câu SELECT kèm sẵn
  // reply_sender / reply_body / reply_attachment qua subselect — client
  // hiện khối trích dẫn mà không cần tải thêm.
  let replyExcerpt = null;
  let replyKind = null;
  if (row.reply_to) {
    const rb = String(row.reply_body || '').trim();
    if (rb) {
      replyExcerpt = rb.replace(/\s+/g, ' ').slice(0, 120);
      replyKind = 'text';
    } else if (row.reply_attachment) {
      try {
        const ra = JSON.parse(row.reply_attachment);
        if (ra && ra.kind) {
          replyKind = ra.kind;
          replyExcerpt = ra.kind === 'image' ? 'Ảnh'
            : ra.kind === 'video' ? 'Video'
            : ra.kind === 'link' ? 'Link: ' + (ra.name || '')
            : 'File: ' + (ra.name || '');
        }
      } catch { replyExcerpt = null; }
    }
  }
  return {
    id: row.id,
    room: row.room,
    sender_kind: row.sender_kind,
    sender_name: row.sender_name,
    body: row.body,
    attachment,
    created_at: row.created_at,
    reply_to: row.reply_to || null,
    reply_sender: row.reply_sender || null,
    reply_excerpt: replyExcerpt,
    reply_kind: replyKind,
  };
}

// Câu SELECT tin kèm thông tin tin được trả lời (dùng cho GET phòng và
// sau khi INSERT để trả về đúng dòng vừa lưu).
export const CHAT_MESSAGE_SELECT = `SELECT m.*,
  (SELECT sender_name FROM chat_messages r WHERE r.id = m.reply_to) AS reply_sender,
  (SELECT body FROM chat_messages r WHERE r.id = m.reply_to) AS reply_body,
  (SELECT attachment FROM chat_messages r WHERE r.id = m.reply_to) AS reply_attachment
FROM chat_messages m`;

export async function fetchChatMessage(env, id) {
  const row = await env.DB.prepare(
    CHAT_MESSAGE_SELECT + ' WHERE m.id = ?',
  ).bind(id).first();
  return chatMessageRow(row);
}

// Kiểm tra reply_to: phải là id của một tin đã có trong CÙNG phòng.
// Trả null nếu hợp lệ (hoặc không có reply_to), trả thông báo lỗi nếu không.
export async function checkReplyTo(env, room, replyTo) {
  const id = String(replyTo || '').trim().slice(0, 100);
  if (!id) return { id: null, error: null };
  const orig = await env.DB.prepare(
    'SELECT 1 FROM chat_messages WHERE id = ? AND room = ?',
  ).bind(id, room).first();
  if (!orig) return { id: null, error: 'Tin nhắn được trả lời không tồn tại trong phòng này.' };
  return { id, error: null };
}

export const ATTACH_KINDS = ['image', 'video', 'file', 'link'];
export const MAX_CHAT_BODY = 5000;
export const MAX_UPLOAD_BYTES = 100 * 1024 * 1024; // 100 MB / file (giới hạn request của Functions).

// Thả cảm xúc lên tin nhắn (migration 016, anh chốt 01/12): tim/like +
// thêm icon. 1 icon / 1 người / 1 tin — bấm icon khác thì đổi, bấm lại
// icon đã thả thì gỡ.
export const REACTION_EMOJIS = ['❤️', '👍', '😂', '😮', '😢', '🙏', '🔥', '👏'];

// Gom cảm xúc theo tin: { message_id: [{ emoji, count, mine, reactors }] }.
// reactors chỉ để hiện tên khi rê chuột (tối đa 5 tên), không trả toàn bộ.
export async function fetchReactions(env, messageIds, meName) {
  const ids = (messageIds || []).filter(Boolean);
  const out = {};
  if (!ids.length) return out;
  for (const id of ids) out[id] = [];
  try {
    const placeholders = ids.map(() => '?').join(',');
    const { results } = await env.DB.prepare(
      `SELECT message_id, emoji, reactor FROM chat_reactions WHERE message_id IN (${placeholders}) ORDER BY created_at ASC`,
    ).bind(...ids).all();
    const grouped = {};
    for (const r of results || []) {
      const key = r.message_id + '|' + r.emoji;
      if (!grouped[key]) grouped[key] = { message_id: r.message_id, emoji: r.emoji, count: 0, mine: false, reactors: [] };
      grouped[key].count += 1;
      if (meName && r.reactor === meName) grouped[key].mine = true;
      if (grouped[key].reactors.length < 5) grouped[key].reactors.push(r.reactor);
    }
    for (const key of Object.keys(grouped)) {
      const g = grouped[key];
      out[g.message_id].push({ emoji: g.emoji, count: g.count, mine: g.mine, reactors: g.reactors });
    }
    for (const id of ids) out[id].sort((a, b) => b.count - a.count);
  } catch {
    // Bảng chưa có (migration chưa áp) thì trả rỗng, không làm gãy GET tin.
  }
  return out;
}

export function validAttachment(a) {
  if (!a || typeof a !== 'object') return null;
  const kind = String(a.kind || '');
  if (!ATTACH_KINDS.includes(kind)) return null;
  const name = String(a.name || '').trim().slice(0, 200);
  const url = String(a.url || '').trim();
  if (!name || !url) return null;
  if (!/^https?:\/\//i.test(url) && !url.startsWith('/api/chat/file') && !url.startsWith('/assets/')) return null;
  const size = Number(a.size) || 0;
  if (size < 0 || size > MAX_UPLOAD_BYTES) return null;
  return { kind, name, url, size };
}
