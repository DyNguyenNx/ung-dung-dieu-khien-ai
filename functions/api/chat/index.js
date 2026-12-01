// /api/chat — Khung chat trong Hộp thư (01/12/2026).
// GET ?room=<phòng>&since=<ms>&limit= — đọc tin trong 1 phòng (mới nhất
//   lên cuối, since = mili-giây epoch, chỉ lấy created_at > since).
// GET ?recent=1&since=<ms> — danh sách phòng kèm tin mới nhất từng phòng
//   (cho danh sách cuộc trò chuyện + hook kiểm app 10s).
// POST { room, body, sender_name?, attachment? } — gửi tin.
//   Xác thực người gửi theo thứ tự: (1) header X-Luna-Secret đúng → Mỹ Linh;
//   (2) session đăng nhập → tên + role của session; (3) khách vào bằng link →
//   sender_name trong body (tên tự khai như cơ chế link sẵn có của app).
//   Tin riêng 'rieng:<tên>' và phòng 'sep-dy' kiểm quyền gửi ở server.
//   Đọc: GET kèm ?me=<tên hiển thị> thì server lọc phòng theo người đó
//   (canViewRoom); không có me thì trả tất cả (hook nội bộ của anh).
import { json, err, uuid, lunaSecretOk, optionalAuth, requireAdmin } from '../../_lib/auth.js';
import {
  parseRoom, isAdminName, canSendToRoom, canViewRoom, chatMessageRow,
  fetchChatMessage, checkReplyTo, CHAT_MESSAGE_SELECT, fetchReactions,
  validAttachment, MAX_CHAT_BODY,
} from '../../_lib/chat-rooms.js';

export async function whoSends(env, request, body) {
  if (await lunaSecretOk(env, request)) {
    return { kind: 'luna', name: 'Mỹ Linh' };
  }
  const { user } = await optionalAuth(env, request);
  if (user) {
    return { kind: user.role === 'admin' ? 'admin' : 'muse', name: user.name };
  }
  const name = String((body && body.sender_name) || '').trim();
  if (!name) return null;
  return { kind: isAdminName(name) ? 'admin' : 'muse', name: name.slice(0, 100) };
}

export async function onRequestGet(context) {
  const url = new URL(context.request.url);
  const since = Math.max(parseInt(url.searchParams.get('since') || '0', 10) || 0, 0);
  const limit = Math.min(Math.max(parseInt(url.searchParams.get('limit') || '200', 10) || 200, 1), 500);
  // ?me=<tên hiển thị tự khai> — lọc phòng theo người đang dùng (xem
  // canViewRoom); không có me = hook nội bộ, xem tất cả để báo cho anh.
  const meName = String(url.searchParams.get('me') || '').trim().slice(0, 100);

  // Danh sách phòng + tin mới nhất từng phòng.
  if (url.searchParams.get('recent') === '1') {
    // ?read=room1:ms1,room2:ms2 — mốc đã đọc từng phòng của người đang dùng
    // (client gửi lên) để server đếm tin chưa đọc chính xác từng phòng.
    const readMap = {};
    const readParam = String(url.searchParams.get('read') || '');
    for (const part of readParam.split(',')) {
      const idx = part.lastIndexOf(':');
      if (idx > 0) {
        const ms = parseInt(part.slice(idx + 1), 10);
        if (!Number.isNaN(ms)) {
          try { readMap[decodeURIComponent(part.slice(0, idx))] = ms; } catch { readMap[part.slice(0, idx)] = ms; }
        }
      }
    }
    const { results: rooms } = await context.env.DB.prepare(
      'SELECT DISTINCT room FROM chat_messages ORDER BY room',
    ).all();
    const out = [];
    for (const r of rooms || []) {
      const last = await context.env.DB.prepare(
        'SELECT * FROM chat_messages WHERE room = ? ORDER BY created_at DESC LIMIT 1',
      ).bind(r.room).first();
      const cnt = await context.env.DB.prepare(
        'SELECT COUNT(*) AS n FROM chat_messages WHERE room = ? AND created_at > ?',
      ).bind(r.room, since).first();
      let unread = 0;
      if (meName) {
        // Chưa mở phòng lần nào (không có mốc đã đọc) thì mọi tin của người
        // khác đều tính là chưa đọc — đúng cho lần đầu mở app.
        const baseline = readMap[r.room] !== undefined ? readMap[r.room] : 0;
        const u = await context.env.DB.prepare(
          'SELECT COUNT(*) AS n FROM chat_messages WHERE room = ? AND created_at > ? AND sender_name != ?',
        ).bind(r.room, baseline, meName).first();
        unread = u ? u.n : 0;
      }
      out.push({
        room: r.room,
        last: chatMessageRow(last),
        new_count: cnt ? cnt.n : 0,
        unread,
        visible: await canViewRoom(context.env, r.room, meName),
      });
    }
    // Phòng chung luôn có mặt kể cả chưa có tin nào (để client hiện được).
    if (!out.some((o) => o.room === 'chung')) {
      out.unshift({ room: 'chung', last: null, new_count: 0, unread: 0, visible: true });
    }
    // Phòng Sếp Dy luôn liệt kê để anh mời người vào kể cả chưa có tin nào.
    if (!out.some((o) => o.room === 'sep-dy')) {
      out.push({ room: 'sep-dy', last: null, new_count: 0, unread: 0, visible: await canViewRoom(context.env, 'sep-dy', meName) });
    }
    return json({ ok: true, rooms: out });
  }

  const room = String(url.searchParams.get('room') || '').trim();
  if (!parseRoom(room)) return err('Thiếu room hoặc phòng không hợp lệ (?room=chung | rieng:<tên> | sep-dy).', 400);
  if (meName && !(await canViewRoom(context.env, room, meName))) {
    return err('Bạn chưa được vào phòng này.', 403);
  }
  const { results } = await context.env.DB.prepare(
    CHAT_MESSAGE_SELECT + ' WHERE m.room = ? AND m.created_at > ? ORDER BY m.created_at ASC LIMIT ?',
  ).bind(room, since, limit).all();
  const msgs = (results || []).map(chatMessageRow);
  const reactions = await fetchReactions(context.env, msgs.map((m) => m.id), meName);
  for (const m of msgs) m.reactions = reactions[m.id] || [];
  return json({ ok: true, room, messages: msgs });
}

export async function onRequestPost(context) {
  let body;
  try {
    body = await context.request.json();
  } catch {
    return err('Dữ liệu gửi lên không hợp lệ.', 400);
  }
  // Admin (session admin hoặc mã PIN phòng riêng) được ghi đè người gửi +
  // mốc giờ — để nhập lại lịch sử thật (backfill) khi chuyển từ Hộp thư cũ
  // sang khung chat mới; người thường không có đường này.
  let adminOverride = null;
  try {
    const { user: adminUser, response: adminResp } = await requireAdmin(context.env, context.request);
    if (!adminResp && adminUser) adminOverride = adminUser;
  } catch {
    adminOverride = null;
  }
  let sender = await whoSends(context.env, context.request, body);
  if (!sender) return err('Thiếu tên người gửi (sender_name).', 400);
  let createdAt = Date.now();
  if (adminOverride) {
    const k = String(body.sender_kind || '').trim();
    const n = String(body.sender_name || '').trim();
    if (k === 'luna' || k === 'muse' || k === 'admin') sender = { kind: k, name: n || sender.name };
    else if (n) sender = { kind: sender.kind, name: n.slice(0, 100) };
    const ms = Number(body.created_at_ms);
    if (Number.isFinite(ms) && ms > 0 && ms <= Date.now()) createdAt = Math.floor(ms);
  }
  const room = String(body.room || '').trim();
  if (!parseRoom(room)) return err('Phòng không hợp lệ.', 400);
  const text = String(body.body || '').trim();
  const attachment = validAttachment(body.attachment);
  if (!text && !attachment) return err('Tin nhắn trống — nhập nội dung hoặc đính kèm file.', 400);
  if (text.length > MAX_CHAT_BODY) return err(`Tin nhắn dài quá ${MAX_CHAT_BODY} ký tự.`, 400);
  const perm = await canSendToRoom(context.env, room, sender);
  if (!perm.ok) return err(perm.error, 403);
  // Trả lời một tin (migration 014): reply_to phải là tin đã có trong
  // cùng phòng, nếu không thì báo lỗi chứ không lưu id lạ.
  const reply = await checkReplyTo(context.env, room, body.reply_to);
  if (reply.error) return err(reply.error, 400);
  const now = createdAt;
  const id = uuid();
  await context.env.DB.prepare(
    'INSERT INTO chat_messages (id, room, sender_kind, sender_name, body, attachment, reply_to, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  ).bind(id, room, sender.kind, sender.name, text, attachment ? JSON.stringify(attachment) : null, reply.id, now).run();
  const row = await fetchChatMessage(context.env, id);
  return json({ ok: true, message: row }, 201);
}
