-- Migration 012 — Lựa chọn AI cho bộ chọn "AI phụ trách" (01/12/2026,
-- refocus xây kênh + quản lý AI theo phác thảo Word đã duyệt).
-- Chỉ viết file — áp qua Dashboard (parent áp sau, như migration 011).
-- LƯU Ý: file này KHÔNG chứa từ khóa mở/đóng giao dịch — D1 Console và bộ tách
-- SQL của wrangler từ chối file có các từ khóa đó, kể cả trong comment
-- (bài học từ migration 001).
--
-- Quy ước:
-- - 1 dòng = 1 AI Admin có thể thêm/xoá trong Phòng riêng (GET/POST/DELETE
--   /api/admin/ai-options, chỉ sau mã PIN). Bộ chọn AI ở 3 màn còn lại đọc
--   từ GET /api/ai-options (công khai, chỉ name/kind/screens).
-- - kind: 'auto' (AI tự động) / 'luna' (Thư Ký Mỹ Linh) / 'muse' (Muse nhân
--   viên — KHÔNG thêm tay, chỉ hiện khi có dòng tương ứng trong muse_links;
--   giá trị 'muse' chỉ để phòng trường hợp seed tay trong D1).
-- - screens: 'all' (mọi màn) hoặc danh sách màn cách nhau bằng dấu phẩy
--   (vd 'anh' — chỉ màn Thiết kế hình ảnh).
-- - sort_order: thứ tự hiện trong bộ chọn; created_at lưu mili-giây epoch.

CREATE TABLE IF NOT EXISTS ai_options (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('auto', 'luna', 'muse')),
  screens TEXT NOT NULL DEFAULT 'all',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ai_options_sort ON ai_options (sort_order, name);

-- Seed: các lựa chọn hiện có đúng màn của chúng (khớp FEATURE_AI cũ).
-- created_at = 2026-12-01 00:00 UTC (mili-giây epoch).
INSERT INTO ai_options (id, name, kind, screens, sort_order, created_at) VALUES
  ('seed-gemini', 'Gemini', 'auto', 'all', 1, 1796083200000),
  ('seed-wan-3', 'Wan 3.0', 'auto', 'all', 2, 1796083200000),
  ('seed-fal-ai', 'fal.ai', 'auto', 'all', 3, 1796083200000),
  ('seed-json2video', 'JSON2Video', 'auto', 'all', 4, 1796083200000),
  ('seed-elevenlabs', 'ElevenLabs', 'auto', 'all', 5, 1796083200000),
  ('seed-vbee', 'Vbee', 'auto', 'all', 6, 1796083200000),
  ('seed-groq', 'Groq', 'auto', 'all', 7, 1796083200000),
  ('seed-pollinations', 'Pollinations', 'auto', 'anh', 8, 1796083200000),
  ('seed-leonardo', 'Leonardo', 'auto', 'anh', 9, 1796083200000),
  ('seed-lightvisual', 'LightVisual', 'auto', 'anh', 10, 1796083200000),
  ('seed-grok', 'Grok', 'auto', 'anh', 11, 1796083200000),
  ('seed-my-linh', 'Thư Ký Mỹ Linh', 'luna', 'all', 12, 1796083200000);
