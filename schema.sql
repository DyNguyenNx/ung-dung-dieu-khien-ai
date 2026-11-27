-- Schema D1 cho "Ứng dụng Điều Khiển AI"
-- Database: app-dieu-khien-ai-db
-- Chạy bằng: wrangler d1 execute app-dieu-khien-ai-db --remote --file=schema.sql
-- (hoặc dán vào mục SQL của D1 trên dashboard Cloudflare)
--
-- Quy ước:
-- - id dùng crypto.randomUUID() (TEXT).
-- - created_at / updated_at lưu dạng ISO 8601 UTC (vd: 2026-11-14T08:30:00.000Z).
--   "Tuần ISO hiện tại" tính theo giờ Việt Nam (+7) bằng
--   strftime('%Y-%W', created_at, '+7 hours').
-- - password_hash lưu dạng "salt_base64:hash_base64" (PBKDF2-SHA256, 100.000 vòng).
-- - sessions chỉ lưu SHA-256 của token (không lưu token thô).
-- - D1 không bật ép khóa ngoại (FOREIGN KEY) mặc định nên code tự xóa
--   liên đới (sessions, user_limits, tasks) khi xóa user.

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'staff' CHECK (role IN ('admin', 'staff')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'locked', 'rejected')),
  deposit_vnd INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_status ON users(status);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_token_hash ON sessions(token_hash);
CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);

CREATE TABLE IF NOT EXISTS user_limits (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  feature TEXT NOT NULL,
  weekly_limit INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(user_id, feature)
);
CREATE INDEX IF NOT EXISTS idx_user_limits_user_id ON user_limits(user_id);

CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  feature TEXT NOT NULL,
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'running'
    CHECK (status IN ('running', 'completed', 'waiting', 'scheduled', 'error', 'luna', 'review')),
  progress INTEGER NOT NULL DEFAULT 0,
  payload TEXT,
  result_url TEXT,
  -- Yêu cầu 28 (cầu nối Thư Ký Mỹ Linh): file HTML Luna trả về.
  -- result_html = HTML bản mới nhất; result_versions = JSON mảng
  -- [{v, delivered_at, size, note, html}] (đủ bản để Xem demo / Tải HTML từng bản).
  result_html TEXT,
  -- Yêu cầu 30: kết quả text Luna trả về cho Chăm sóc web/page.
  -- result_text = text bản mới nhất; result_versions = JSON mảng
  -- [{v, delivered_at, size, note, kind, text, link}] với kind 'posted'
  -- (Luna đã tự đăng — text là báo cáo, link là URL bài đã đăng) hoặc
  -- 'content' (nội dung hoàn chỉnh để nhân viên tự đăng).
  result_text TEXT,
  -- Yêu cầu 33: ảnh thật Gemini trả về cho Thiết kế hình ảnh.
  -- result_image = JSON {mime, data (base64), bytes, w, h, aspect, type,
  -- generated_at, ms} — CHỈ 1 ảnh / nhiệm vụ (bản mới nhất, xem migration 004).
  result_image TEXT,
  result_versions TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tasks_user_id ON tasks(user_id);
CREATE INDEX IF NOT EXISTS idx_tasks_feature ON tasks(feature);
CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);
CREATE INDEX IF NOT EXISTS idx_tasks_created_at ON tasks(created_at);

-- Yêu cầu 31: số liệu Luna đẩy từ Muse về từng dự án theo tuần
-- (nguồn 2 của dashboard thống kê theo dự án). Một dòng = 1 dự án +
-- 1 loại + 1 tuần; đẩy lại cùng khóa thì cập nhật đè (upsert).
-- links = JSON mảng URL bài đã đăng; details = JSON {seo, index,
-- late/missing, articles:[{date, title, link, seo, indexed}]}.
CREATE TABLE IF NOT EXISTS project_stats (
  id TEXT PRIMARY KEY,
  project TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('article', 'page', 'web')),
  period TEXT NOT NULL,
  scheduled INTEGER NOT NULL DEFAULT 0,
  posted INTEGER NOT NULL DEFAULT 0,
  links TEXT,
  details TEXT,
  source TEXT NOT NULL DEFAULT 'luna',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(project, kind, period)
);
CREATE INDEX IF NOT EXISTS idx_project_stats_project ON project_stats(project);
CREATE INDEX IF NOT EXISTS idx_project_stats_period ON project_stats(period);

-- Yêu cầu 43: việc Luna đẩy từ Muse về app (bài viết / thiết kế) để bảng
-- MCP luôn có luồng thật. Một dòng = 1 work_key (khóa chống trùng) ↔ 1
-- nhiệm vụ trong bảng tasks. Xem migration 008.
CREATE TABLE IF NOT EXISTS muse_work (
  work_key TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  project TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('article', 'design', 'web')),
  title TEXT NOT NULL,
  link TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_muse_work_task_id ON muse_work(task_id);
CREATE INDEX IF NOT EXISTS idx_muse_work_project ON muse_work(project);

-- Yêu cầu 36: nút "Chỉnh tiếp trên Canva" — OAuth Canva (xem migration 005).
-- canva_tokens: CHỈ 1 dòng (id='admin') — access + refresh token của Canva
-- (tài khoản Canva của admin). Refresh token xoay 1 lần: lưu token mới ngay
-- sau khi refresh. Token lưu dạng chữ thường trong D1 vì cần dùng được để
-- refresh; chỉ Worker đọc được, không trả token ra client bao giờ.
-- canva_oauth_states: state + PKCE code_verifier tạm (1 lần, hết hạn 10 phút).
CREATE TABLE IF NOT EXISTS canva_tokens (
  id TEXT PRIMARY KEY,
  access_token TEXT NOT NULL,
  refresh_token TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  scope TEXT NOT NULL DEFAULT '',
  connected_by TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS canva_oauth_states (
  state TEXT PRIMARY KEY,
  code_verifier TEXT NOT NULL,
  user_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_canva_oauth_states_expires ON canva_oauth_states(expires_at);

-- Yêu cầu 38: website khách mà nhân viên thêm ở form "Thêm website mới"
-- (Chăm sóc web). admin_pass_enc = mật khẩu admin đã mã hóa AES-256-GCM
-- (xem functions/_lib/credentials.js) — KHÔNG BAO GIỜ lưu mật khẩu dạng thường.
-- Xem migration 006.
CREATE TABLE IF NOT EXISTS websites (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  address TEXT NOT NULL DEFAULT '',
  admin_url TEXT NOT NULL DEFAULT '',
  admin_user TEXT NOT NULL DEFAULT '',
  admin_pass_enc TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(user_id, name)
);
CREATE INDEX IF NOT EXISTS idx_websites_user_id ON websites(user_id);

-- Yêu cầu 39: Google Search Console (phương án B — service account).
-- gsc_connections: 1 dòng / tài khoản đã nối (phương án B: 1 dòng service
-- account, refresh_token_enc NULL; access token chỉ giữ trong bộ nhớ).
-- gsc_properties: map slug dự án ↔ GSC property (site_url ghi đúng
-- identifier: URL-prefix https://... hoặc Domain sc-domain:...).
-- gsc_daily: số liệu ngày (cache 28 ngày gần nhất); gsc_top_queries: top
-- từ khóa theo kỳ (cap 50 dòng/dự án/kỳ); gsc_url_status: trạng thái index
-- từng URL (cache verdict 7 ngày); gsc_sync_log: nhật ký đồng bộ.
-- Xem migration 007.
CREATE TABLE IF NOT EXISTS gsc_connections (
  id TEXT PRIMARY KEY,
  method TEXT NOT NULL CHECK (method IN ('oauth', 'service_account')),
  account_label TEXT NOT NULL DEFAULT '',
  refresh_token_enc TEXT,
  scope TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS gsc_properties (
  id TEXT PRIMARY KEY,
  project TEXT NOT NULL UNIQUE,
  site_url TEXT NOT NULL,
  connection_id TEXT,
  status TEXT NOT NULL DEFAULT 'ok' CHECK (status IN ('ok', 'no_access', 'not_found')),
  last_sync_at TEXT,
  last_error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_gsc_properties_project ON gsc_properties(project);
CREATE TABLE IF NOT EXISTS gsc_daily (
  id TEXT PRIMARY KEY,
  project TEXT NOT NULL,
  date TEXT NOT NULL,
  clicks INTEGER NOT NULL DEFAULT 0,
  impressions INTEGER NOT NULL DEFAULT 0,
  ctr REAL NOT NULL DEFAULT 0,
  position REAL NOT NULL DEFAULT 0,
  UNIQUE(project, date)
);
CREATE INDEX IF NOT EXISTS idx_gsc_daily_project_date ON gsc_daily(project, date);
CREATE TABLE IF NOT EXISTS gsc_top_queries (
  id TEXT PRIMARY KEY,
  project TEXT NOT NULL,
  period TEXT NOT NULL,
  query TEXT NOT NULL,
  clicks INTEGER NOT NULL DEFAULT 0,
  impressions INTEGER NOT NULL DEFAULT 0,
  ctr REAL NOT NULL DEFAULT 0,
  position REAL NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_gsc_top_queries_project_period ON gsc_top_queries(project, period);
CREATE TABLE IF NOT EXISTS gsc_url_status (
  id TEXT PRIMARY KEY,
  project TEXT NOT NULL,
  url TEXT NOT NULL,
  verdict TEXT NOT NULL DEFAULT '',
  coverage_state TEXT NOT NULL DEFAULT '',
  last_crawl TEXT NOT NULL DEFAULT '',
  canonical TEXT NOT NULL DEFAULT '',
  checked_at TEXT NOT NULL,
  UNIQUE(project, url)
);
CREATE INDEX IF NOT EXISTS idx_gsc_url_status_project ON gsc_url_status(project);
CREATE TABLE IF NOT EXISTS gsc_sync_log (
  id TEXT PRIMARY KEY,
  project TEXT NOT NULL,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  status TEXT NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'ok', 'error')),
  error TEXT,
  rows_synced INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_gsc_sync_log_project_started ON gsc_sync_log(project, started_at);

-- Migration 009 (27/11/2026): video theo dự án — quản lý dự án video + 3 kho
-- + skill mẫu + link mode. Cột mới của bảng tasks (assignee_name,
-- parent_task_id, due_at, review_note, review_evidence, review_rounds,
-- review_scores) nằm trong migrations/009-video-projects.sql (ALTER TABLE) —
-- chạy schema.sql rồi chạy 009 để có đủ trạng thái cuối. Xem 009 để đọc
-- chú thích đầy đủ từng bảng/cột.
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

-- Seed 009: user hệ thống 'link', 3 skill mẫu (a → c → b), 2 dự án mẫu,
-- 2 nhân vật, 3 kho cảnh, 2 dữ liệu dự án (nội dung y hệt migrations/009).
INSERT OR IGNORE INTO users (id, name, email, password_hash, role, status, deposit_vnd, created_at, updated_at)
VALUES ('link', 'Khách vào bằng link', 'link@local', '-', 'staff', 'active', 0, '2026-11-27T00:00:00.000Z', '2026-11-27T00:00:00.000Z');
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
