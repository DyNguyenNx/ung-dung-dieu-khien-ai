-- Migration 009 — Video theo dự án: quản lý dự án video + 3 kho + skill mẫu
-- (27/11/2026, theo Word v3 phác thảo luồng giao việc + file đề xuất cải tiến
-- app Muse/Antigravity đã duyệt). Chạy trên D1 local trước, live sau khi code
-- mới deploy (code mới đọc/ghi các bảng này).
--   wrangler d1 execute app-dieu-khien-ai-db --local --file=migrations/009-video-projects.sql
-- LƯU Ý: file này KHÔNG chứa lệnh mở/đóng giao dịch — D1 Console và bộ tách
-- SQL của wrangler từ chối file có các từ khóa đó, kể cả trong comment
-- (bài học từ migration 001).
--
-- Quy ước (khớp schema.sql):
-- - 1 video NGẮN (<=60s) = 1 nhiệm vụ feature='kenh', payload.video + payload.prompt
--   (prompt hiện hành duy nhất). 1 video DÀI = 1 nhiệm vụ cha + 1 nhiệm vụ con
--   / cảnh (parent_task_id = id cha, payload.scene + payload.prompt riêng).
-- - Hạn mức video: 10 lượt/tuần/nhân viên, tính THEO VIDEO (chỉ nhiệm vụ cha),
--   theo assignee_name, tuần ISO giờ VN.
-- - D1 không bật ép khóa ngoại mặc định nên code tự xóa liên đới khi xóa dự án.

-- ---------- Bảng mới ----------
CREATE TABLE IF NOT EXISTS video_projects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'done', 'archived')),
  skill_template TEXT NOT NULL DEFAULT '',
  assignee_name TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_video_projects_status ON video_projects(status);

CREATE TABLE IF NOT EXISTS characters (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES video_projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  face_desc TEXT NOT NULL DEFAULT '',
  hair TEXT NOT NULL DEFAULT '',
  outfit TEXT NOT NULL DEFAULT '',
  accessories TEXT NOT NULL DEFAULT '',
  images_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_characters_project_id ON characters(project_id);

CREATE TABLE IF NOT EXISTS library_items (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES video_projects(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('scene', 'reference', 'voice')),
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  file_ref TEXT NOT NULL DEFAULT '',
  reuse_count INTEGER NOT NULL DEFAULT 0,
  approved INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_library_items_project_id ON library_items(project_id);
CREATE INDEX IF NOT EXISTS idx_library_items_kind ON library_items(kind);

CREATE TABLE IF NOT EXISTS project_data (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES video_projects(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('script', 'timeline', 'voice', 'reference')),
  title TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  file_ref TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_project_data_project_id ON project_data(project_id);
CREATE INDEX IF NOT EXISTS idx_project_data_kind ON project_data(kind);

CREATE TABLE IF NOT EXISTS skill_templates (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL CHECK (type IN ('a', 'b', 'c')),
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  steps_json TEXT NOT NULL DEFAULT '[]',
  source TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_skill_templates_type ON skill_templates(type);

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT ''
);

-- ---------- Cột mới cho bảng tasks (luồng giao việc v3 + video) ----------
-- assignee_name: tên hiển thị của người nhận (tên Muse nhân viên / khách link).
-- parent_task_id: nhiệm vụ con của video dài trỏ về nhiệm vụ cha.
-- due_at: hạn hoàn thành (giờ VN, ISO). review_note/review_evidence:
-- ghi chú + bằng chứng lỗi khi Luna trả lại. review_rounds: số vòng sửa đã
-- trả (tối đa 3, hết 3 vòng Luna viết lại prompt gốc). review_scores: JSON
-- {prompt, ratio, character, voice, frame} (boolean) — bảng chấm 5 mục.
ALTER TABLE tasks ADD COLUMN assignee_name TEXT;
ALTER TABLE tasks ADD COLUMN parent_task_id TEXT;
ALTER TABLE tasks ADD COLUMN due_at TEXT;
ALTER TABLE tasks ADD COLUMN review_note TEXT;
ALTER TABLE tasks ADD COLUMN review_evidence TEXT;
ALTER TABLE tasks ADD COLUMN review_rounds INTEGER NOT NULL DEFAULT 0;
ALTER TABLE tasks ADD COLUMN review_scores TEXT;
CREATE INDEX IF NOT EXISTS idx_tasks_parent_task_id ON tasks(parent_task_id);
CREATE INDEX IF NOT EXISTS idx_tasks_assignee_name ON tasks(assignee_name);

-- ---------- Seed: user hệ thống cho khách vào bằng link ----------
-- Nhiệm vụ của khách link dùng user_id='link' để thỏa JOIN users trong các
-- endpoint tasks hiện có (không còn tài khoản đăng ký/đăng nhập cho khách link).
INSERT OR IGNORE INTO users (id, name, email, password_hash, role, status, deposit_vnd, created_at, updated_at)
VALUES ('link', 'Khách vào bằng link', 'link@local', '-', 'staff', 'active', 0, '2026-11-27T00:00:00.000Z', '2026-11-27T00:00:00.000Z');

-- ---------- Seed: skill mẫu (viết lại theo 6 tiêu chí video của anh, không copy nguyên si) ----------
-- Thứ tự làm anh chốt: (a) phim tài liệu lịch sử → (c) video Piano 30 giây → (b) giới thiệu sản phẩm.
INSERT OR IGNORE INTO skill_templates (id, type, name, description, steps_json, source, created_at) VALUES
('skill-a', 'a', 'Phim tài liệu lịch sử',
 'Skill mẫu làm phim tài liệu lịch sử nhiều cảnh — nhân vật đồng bộ, khớp frame nối giữa các cảnh, giọng kể chuyện.',
 '[{"key":"style_camera","title":"Phong cách & máy quay","text":"Chốt phong cách phim tài liệu lịch sử trước khi làm: tông màu trầm, ánh sáng tự nhiên, máy quay chậm, góc rộng cho cảnh thiên nhiên và cận cảnh cho chân dung nhân vật."},{"key":"prompt","title":"Prompt","text":"Viết prompt riêng cho từng cảnh: bối cảnh, hành động, ánh sáng, thời gian trong ngày. Prompt của cảnh nào chỉ dùng cho cảnh đó, không lẫn sang cảnh khác."},{"key":"ref360","title":"Ảnh tham chiếu 360","text":"Chuẩn bị bộ ảnh tham chiếu 360 của nhân vật (mặt trước, góc nghiêng, toàn thân) và của bối cảnh chính; mỗi cảnh gắn 1 ảnh tham chiếu riêng, mặc định lấy từ bộ 360."},{"key":"character","title":"Giữ nhân vật đồng bộ","text":"Giữ khuôn mặt, kiểu tóc và trang phục của nhân vật giống hệt ở mọi cảnh — gửi kèm ảnh nhân vật mỗi khi prompt nhắc tên nhân vật, đối chiếu với hồ sơ nhân vật đã lưu."},{"key":"frame_duration","title":"Khung hình & thời lượng","text":"Chốt khung hình 16:9 và tổng thời lượng trước; chia bảng mốc thời gian theo cảnh (cảnh nào từ giây nào tới giây nào, nói câu gì), mỗi cảnh là 1 clip ngắn rồi ghép lại."},{"key":"voice","title":"Voice","text":"Chuẩn bị giọng đọc kể chuyện từ trước (file giọng mẫu hoặc voice reference), đưa vào từng cảnh theo đúng câu thuyết minh trong bảng mốc thời gian."}]',
 'https://github.com/XuHo-IT/Content-Agent-Kit, https://github.com/WeZZard/antigravity-flow',
 '2026-11-27T00:00:00.000Z'),
('skill-c', 'c', 'Video Piano 30 giây',
 'Skill mẫu làm video giới thiệu phần mềm Piano 30 giây — dọc 9:16, không nhạc, motion graphics theo kịch bản.',
 '[{"key":"style_camera","title":"Phong cách & máy quay","text":"Chốt phong cách motion graphics sạch, nền sáng, chữ lớn dễ đọc trên điện thoại; máy quay tĩnh, chuyển cảnh nhẹ theo nhịp kịch bản."},{"key":"prompt","title":"Prompt","text":"Viết 1 prompt hiện hành duy nhất cho cả video 30 giây: mở đầu chạm đúng nhu cầu người học piano, thân giới thiệu tính năng chính, kết bằng lời mời dùng thử."},{"key":"ref360","title":"Ảnh tham chiếu 360","text":"Chuẩn bị ảnh tham chiếu của cô giáo (mặt trước, góc nghiêng, toàn thân bên đàn piano) để nhân vật xuất hiện đồng bộ trong video."},{"key":"character","title":"Giữ nhân vật đồng bộ","text":"Giữ khuôn mặt, kiểu tóc búi thấp, áo dài tím nhạt và phụ kiện (kính gọng mảnh, vòng ngọc trai) giống hệt trong mọi khung hình có cô giáo."},{"key":"frame_duration","title":"Khung hình & thời lượng","text":"Khung hình dọc 720x1280 (9:16), đúng 30 giây, không nhạc — chỉ motion graphics và chữ theo kịch bản; kiểm tra đủ 30 giây và đúng tỉ lệ trước khi bàn giao."},{"key":"voice","title":"Voice","text":"Dùng giọng mẫu của cô giáo đã lưu trong kho (file .mp3 24 giây) làm voice reference để giọng đọc trong video khớp giọng thật."}]',
 'https://github.com/Cuongyd196/remotion-cuongit-template',
 '2026-11-27T00:00:00.000Z'),
('skill-b', 'b', 'Giới thiệu sản phẩm',
 'Skill mẫu làm video giới thiệu sản phẩm — mở đầu bằng nỗi đau khách, sản phẩm chỉ là một phần giải pháp, kết bằng bước tiếp theo rõ ràng.',
 '[{"key":"style_camera","title":"Phong cách & máy quay","text":"Chốt phong cách quay sản phẩm thật: nền sạch, ánh sáng đủ để thấy rõ chi tiết sản phẩm, máy quay chậm quanh sản phẩm, cận cảnh điểm khác biệt."},{"key":"prompt","title":"Prompt","text":"Viết 1 prompt hiện hành duy nhất: mở đầu bằng nỗi đau thật của khách dùng sản phẩm, thân giới thiệu tính năng giải quyết đúng nỗi đau đó, kết bằng bước tiếp theo rõ ràng."},{"key":"ref360","title":"Ảnh tham chiếu 360","text":"Chuẩn bị ảnh thật của sản phẩm từ nhiều góc (mặt trước, mặt bên, chi tiết) — chỉ dùng ảnh chụp thật, không dùng ảnh vẽ lại."},{"key":"character","title":"Giữ nhân vật đồng bộ","text":"Nếu video có người dùng sản phẩm, giữ khuôn mặt, kiểu tóc và trang phục của người đó giống hệt ở mọi cảnh; sản phẩm xuất hiện phải đúng mẫu thật, đúng màu, đúng chi tiết."},{"key":"frame_duration","title":"Khung hình & thời lượng","text":"Chốt khung hình (dọc 9:16 cho mạng xã hội hoặc ngang 16:9 cho web) và thời lượng trước khi làm; video ngắn từ 60 giây trở xuống làm 1 prompt duy nhất."},{"key":"voice","title":"Voice","text":"Chuẩn bị giọng đọc trước (giọng mẫu hoặc voice reference) và khớp lời đọc với từng cảnh sản phẩm xuất hiện."}]',
 'https://github.com/iamaanahmad/agents-video-editing-skills',
 '2026-11-27T00:00:00.000Z');

-- ---------- Seed: dữ liệu mẫu (đồng bộ ví dụ thật trong Word v3 / gallery) ----------
INSERT OR IGNORE INTO video_projects (id, name, description, status, skill_template, assignee_name, created_at, updated_at) VALUES
('proj-piano-ngoc-minh', 'Video Piano Cô Ngọc Minh', 'Video giới thiệu phần mềm Piano 30 giây — dọc 720x1280, không nhạc, motion graphics theo kịch bản.', 'active', 'c', 'Cô Ngọc Minh', '2026-11-27T00:00:00.000Z', '2026-11-27T00:00:00.000Z'),
('proj-thanh-cat-tu-han', 'Phim tài liệu lịch sử — Thành Cát Tư Hãn', 'Phim tài liệu lịch sử 3 phút 20 giây, 5 cảnh, người nhận Vũ Phan.', 'active', 'a', 'Vũ Phan', '2026-11-27T00:00:00.000Z', '2026-11-27T00:00:00.000Z');

INSERT OR IGNORE INTO characters (id, project_id, name, face_desc, hair, outfit, accessories, images_json, created_at, updated_at) VALUES
('char-ngoc-minh', 'proj-piano-ngoc-minh', 'Cô Ngọc Minh', 'Khuôn mặt tròn phúc hậu', 'Tóc búi thấp', 'Áo dài tím nhạt', 'Kính gọng mảnh, vòng ngọc trai', '[]', '2026-11-27T00:00:00.000Z', '2026-11-27T00:00:00.000Z'),
('char-thanh-cat-tu-han', 'proj-thanh-cat-tu-han', 'Thành Cát Tư Hãn', 'Xương hàm rõ, râu ngắn', 'Tóc tết 2 bên kiểu Mông Cổ thế kỷ 13', 'Áo giáp da + áo choàng lông', 'Cung, bao tên', '[]', '2026-11-27T00:00:00.000Z', '2026-11-27T00:00:00.000Z');

INSERT OR IGNORE INTO library_items (id, project_id, kind, title, description, file_ref, reuse_count, approved, created_at, updated_at) VALUES
('lib-leu-trai-hoang-hon', 'proj-thanh-cat-tu-han', 'scene', 'Cảnh lều trại Mông Cổ lúc hoàng hôn', 'Clip 6 giây, 16:9.', '', 0, 1, '2026-11-27T00:00:00.000Z', '2026-11-27T00:00:00.000Z'),
('lib-song-onon', 'proj-thanh-cat-tu-han', 'reference', 'Ảnh tham chiếu sông Onon lúc sớm', 'Ảnh chụp thật.', '', 0, 1, '2026-11-27T00:00:00.000Z', '2026-11-27T00:00:00.000Z'),
('lib-giong-ngoc-minh', 'proj-piano-ngoc-minh', 'voice', 'Giọng mẫu — Cô Ngọc Minh', 'File .mp3, 24 giây.', '', 0, 1, '2026-11-27T00:00:00.000Z', '2026-11-27T00:00:00.000Z');

INSERT OR IGNORE INTO project_data (id, project_id, kind, title, content, file_ref, created_at, updated_at) VALUES
('data-kich-ban-lich-su', 'proj-thanh-cat-tu-han', 'script', 'Kịch bản — Phim tài liệu lịch sử Thành Cát Tư Hãn', 'Kịch bản phim tài liệu lịch sử 3 phút 20 giây, 5 cảnh: (1) 0:00–0:35 sông Onon lúc sớm; (2) 0:35–1:15 kỵ binh Mông Cổ; (3) 1:15–1:55 lều trại lúc hoàng hôn; (4) 1:55–2:45 vượt sông; (5) 2:45–3:20 chân dung Thành Cát Tư Hãn.', '', '2026-11-27T00:00:00.000Z', '2026-11-27T00:00:00.000Z'),
('data-moc-thoi-gian-lich-su', 'proj-thanh-cat-tu-han', 'timeline', 'Bảng mốc thời gian — 5 cảnh', '0:00–0:35 sông Onon; 0:35–1:15 kỵ binh; 1:15–1:55 lều trại; 1:55–2:45 vượt sông; 2:45–3:20 chân dung.', '', '2026-11-27T00:00:00.000Z', '2026-11-27T00:00:00.000Z');
