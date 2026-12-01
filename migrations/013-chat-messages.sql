-- Migration 013 — Khung chat trong Hộp thư (01/12/2026,
-- phác thảo Word 'Khung chat trong Hộp thư' đã duyệt + gallery v2).
-- Chỉ viết file — áp qua Dashboard (parent áp sau, như migration 011/012).
-- LƯU Ý: file này KHÔNG chứa từ khóa mở/đóng giao dịch — D1 Console và bộ tách
-- SQL của wrangler từ chối file có các từ khóa đó, kể cả trong comment.
--
-- Quy ước:
-- - chat_messages: 1 dòng = 1 tin nhắn. room = 'chung' (phòng chat chung) /
--   'rieng:<tên>' (tin riêng Mỹ Linh với từng người, vd 'rieng:Diễm Quỳnh') /
--   'sep-dy' (phòng riêng của Sếp Dy, chỉ người được mời trong room_members).
-- - sender_kind: 'luna' (Mỹ Linh) / 'muse' (Muse nhân viên) / 'admin' (anh Dy).
-- - attachment: null nếu tin chỉ có chữ; JSON {kind: 'image'/'video'/'file'/'link',
--   name, url, size} nếu có đính kèm — Kho lưu trữ đọc từ cột này.
-- - created_at lưu mili-giây epoch (giờ VN = UTC+7 khi hiển thị).
-- - room_members: danh sách người được mời vào phòng 'sep-dy' (anh Dy mời).
-- - muse_links.avatar_url: ảnh đại diện của Muse — Muse tự cập nhật qua
--   POST /api/muse/avatar (xác thực mã); UI lấy ảnh này, trống thì hiện chữ cái đầu.

CREATE TABLE IF NOT EXISTS chat_messages (
  id TEXT PRIMARY KEY,
  room TEXT NOT NULL,
  sender_kind TEXT NOT NULL CHECK (sender_kind IN ('luna', 'muse', 'admin')),
  sender_name TEXT NOT NULL,
  body TEXT NOT NULL,
  attachment TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_chat_messages_room_time ON chat_messages (room, created_at);

CREATE TABLE IF NOT EXISTS room_members (
  room TEXT NOT NULL,
  member_name TEXT NOT NULL,
  invited_by TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  PRIMARY KEY (room, member_name)
);

ALTER TABLE muse_links ADD COLUMN avatar_url TEXT;

-- Seed lịch sử mở đầu phòng chung (3 tin thật đã gửi qua Hộp thư cũ):
-- KHÔNG seed bằng INSERT ở đây — seed bằng API sau khi deploy, qua script
-- seed-chat-history.py (cùng thư mục này): đăng nhập PIN admin rồi POST
-- /api/chat với sender_kind/sender_name/created_at_ms ghi đè (đường backfill
-- dành cho admin trong functions/api/chat/index.js). Lý do: Console D1 gõ
-- tay từng câu, nội dung tin dài 2-3KB tiếng Việt dễ sai dấu; seed qua API
-- giữ nguyên văn 100% từ file gốc đã giao.
