-- Migration 011 — Mã kết nối Muse cho nhân viên (30/11/2026, theo phác thảo
-- Word "Bước kết nối Muse" đã duyệt + gallery 3 màn).
-- Chạy trên D1 preview trước (Luna áp sau khi code mới deploy preview),
-- live sau khi QA đạt.
--   wrangler d1 execute app-dieu-khien-ai-preview --remote --file=migrations/011-muse-links.sql
-- LƯU Ý: file này KHÔNG chứa từ khóa mở/đóng giao dịch — D1 Console và bộ tách
-- SQL của wrangler từ chối file có các từ khóa đó, kể cả trong comment
-- (bài học từ migration 001).
--
-- Quy ước (khớp Word mục 4):
-- - 1 nhân viên = 1 mã riêng dạng TÊN-XXXX (4 ký tự ngẫu nhiên, loại O/0/I/1).
-- - Mã dùng 1 lần để nối, sau đó thành danh tính cố định của Muse đó.
-- - status: 'unused' (chưa dùng) / 'linked' (đã kết nối) / 'revoked' (đã thu hồi).
-- - Ngắt kết nối hoặc thu hồi → mã về 'revoked', hết hiệu lực luôn; nối lại
--   cần mã mới do Admin cấp. connected_at / last_seen_at lưu mili-giây epoch
--   (INTEGER), code so sánh không phân biệt dấu gạch nối và hoa/thường.
-- - "Việc mới" của một Muse tính từ bảng tasks sẵn có (assignee_name =
--   staff_name, created_at sau lần hỏi trước) — KHÔNG thêm bảng việc mới.

CREATE TABLE IF NOT EXISTS muse_links (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  staff_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'unused' CHECK (status IN ('unused', 'linked', 'revoked')),
  connected_at INTEGER,
  last_seen_at INTEGER,
  created_at INTEGER NOT NULL,
  created_by TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_muse_links_status ON muse_links(status);
CREATE INDEX IF NOT EXISTS idx_muse_links_staff ON muse_links(staff_name);
