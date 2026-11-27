# Yêu cầu 38 — Tối ưu Chăm sóc web/page: mặc định giao Thư Ký Mỹ Linh + lưu tài khoản admin mã hóa để Luna đăng bài hộ
Ngày: 17/11/2026. Anh Dy chốt 09:20 17/11 ("ok em").

## Vấn đề
1. Nhiệm vụ Chăm sóc web/page tạo mới không viết bài: cầu nối Telegram chỉ chạy khi ô
   "AI phụ trách" chọn "Thư Ký Mỹ Linh", nhưng mặc định web/page là Gemini nên
   nhiệm vụ chỉ chạy tiến độ giả, không viết, không gửi Telegram. (Backend viết bài
   bằng Gemini chưa từng được nối; chỉ Thiết kế hình ảnh có AI thật qua Pollinations.)
2. Form "Thêm website mới" bắt nhập Link admin / ID / Pass nhưng nút Lưu không đọc,
   không lưu, không gửi 3 ô đó đi đâu — bấm Lưu xong là mất. Vì vậy nhân viên nhận
   bài xong vẫn phải tự đăng lên web khách, app mất giá trị.
3. Tài khoản admin web khách hiện không có đường nào tới Luna một cách an toàn,
   nên Luna không thể đăng bài hộ nhân viên (kind 'posted' chỉ dùng cho dự án của anh).

## Thay đổi
1. **Mặc định AI web/page → Thư Ký Mỹ Linh**: `config/config.json`
   (cham-soc-web, cham-soc-page: `ai_primary` "gemini" → "mylinh") +
   `index.html` (`FEATURE_AI`, `APP_CONFIG`, option `selected` trong 2 select,
   tên/trạng thái/ghi chú hiển thị mặc định theo chế độ trực tiếp). Nhân viên vẫn
   đổi lại sang Gemini được nếu muốn; chọn Gemini thì nhiệm vụ chạy mô phỏng như cũ.
2. **Bảng `websites` (migration 006, chạy trên D1 live TRƯỚC khi deploy code mới)**:
   `id, user_id REFERENCES users(id) ON DELETE CASCADE, name, address, admin_url,
   admin_user, admin_pass_enc, created_at, updated_at`, `UNIQUE(user_id, name)`.
   Thêm cùng bảng vào `schema.sql` (cho setup mới). File migration KHÔNG có
   PRAGMA/BEGIN/COMMIT (D1 Console từ chối BEGIN).
3. **Mã hóa (`functions/_lib/credentials.js`)**: AES-256-GCM qua WebCrypto,
   khóa từ secret `CRED_ENCRYPTION_KEY` (base64, 32 byte, anh tự tạo bằng
   `openssl rand -base64 32` rồi dán vào Cloudflare). Chỉ mã hóa `admin_pass`
   (tên đăng nhập lưu thường). Thiếu khóa → API trả lỗi rõ, không lưu mật khẩu
   dạng thường bao giờ.
4. **API websites**: `GET /api/websites` (chỉ website của mình; admin thấy tất cả;
   KHÔNG trả mật khẩu, chỉ trả `has_creds`), `POST /api/websites`
   `{name, address?, admin_url?, admin_user?, admin_pass?}` (mã hóa pass rồi lưu),
   `GET/DELETE /api/websites/:id` (chủ sở hữu hoặc admin).
5. **Endpoint Luna**: `GET /api/luna/tasks/:id/credentials` (xác thực bằng header
   `X-Luna-Secret` như `/api/luna/delivery`). Tra nhiệm vụ → chủ nhiệm vụ →
   `payload.lines.Website` → dòng websites tương ứng → giải mã `admin_pass` →
   trả `{website, admin_url, admin_user, admin_pass}`. 404 khi không có website
   hoặc không có mật khẩu đã lưu. Không ghi giá trị vào log, không đưa vào brief
   Telegram bao giờ.
6. **Frontend (`index.html`)**: nút Lưu dự án mới — sau khi thêm option vào danh
   sách, nếu có nhập admin thì `POST /api/websites` (lỗi thì toast rõ, website
   vẫn thêm local, mật khẩu chưa lưu). Lúc mở app: `GET /api/websites` rồi thêm
   option vào select dự án web/page (bỏ trùng). Sửa dòng ghi chú dưới 3 ô admin
   thành: "Mật khẩu được mã hóa trước khi lưu trên server, chỉ Thư Ký Mỹ Linh
   dùng để đăng bài hộ — không hiện lại trong giao diện."
7. **Cầu nối Luna (`tools/luna-bridge.py`)**: thêm lệnh `creds <task-id>` — gọi
   endpoint trên, in credential ra stdout (chỉ để Luna dùng lúc làm việc, không
   gửi Telegram, không ghi log). Cập nhật docstring.
8. **Luồng mới**: nhân viên giao việc (mặc định Mỹ Linh) → brief sang Telegram →
   Luna viết bài → lấy credential qua endpoint Luna → tự đăng lên web khách →
   trả `kind: 'posted'` + link (như dự án của anh) → chờ anh duyệt → 'completed'.
   Không có credential thì Luna trả `kind: 'content'` như cũ.

## Bảo mật
- Mật khẩu admin chỉ tồn tại dạng mã hóa trong D1; khóa mã hóa chỉ nằm trên
  Cloudflare (secret), không có trong repo, không có trong brief Telegram.
- Nhân viên chỉ thấy website của mình; admin thấy tất cả. Xóa website khi nhân
  viên nghỉ / đổi mật khẩu web khách.
- Phạm vi: web Nasani trước (đa số khách); CMS khác tính sau khi gặp.

## Kiểm chứng trước khi giao
- `node --check` (qua bản sao .mjs) cho mọi file JS mới/sửa; rà SQL migration.
- Sau push: chạy migration 006 trên D1 live, thêm secret `CRED_ENCRYPTION_KEY`,
  redeploy, rồi test 1 nhiệm vụ web thật từ tạo → brief → Luna đăng → duyệt.

## Bổ sung 09:27 17/11/2026 — Chăm sóc page CHỈ ADMIN dùng (anh Dy chốt)
- Nhân viên KHÔNG được thấy tính năng Chăm sóc page. Lý do: Luna chỉ viết/đăng
  được trên page của anh (qua facebook-cli), không đăng được lên page của nhân viên.
- Frontend: ẩn hoàn toàn với tài khoản không phải admin — không hiện trong
  menu/sidebar, tabbar mobile, dòng "Tiến độ theo tính năng" trên Dashboard,
  nút tính năng ở Bảng tín hiệu (dùng đúng mẫu `data-admin-only` sẵn có);
  không vào được màn hình tính năng (`go("page")` chặn về Dashboard + toast).
- Backend: chặn nhân viên tạo/dùng nhiệm vụ page ở phía server — endpoint tạo
  nhiệm vụ và các endpoint liên quan page trả 403 cho tài khoản không phải admin
  khi feature là page. Không chỉ ẩn ở giao diện.
- Chăm sóc web vẫn giữ nguyên cho nhân viên (luồng YC38 trên). Đổi mặc định AI
  của cham-soc-page sang Mỹ Linh vẫn làm như spec (admin dùng).
- Hệ quả: dòng `kind: 'content'` cho page nhân viên ở YC30 không còn áp dụng —
  page nhân viên không tồn tại nữa; mọi nhiệm vụ page đều là page của anh và
  Luna đăng được (`kind: 'posted'`).

## Trạng thái (cập nhật khi làm xong)
- [ ] Code local + QA (đang làm) — commit local khi xong.
- [ ] CHƯA PUSH — cần anh tạo PAT tạm trên Chrome (Luna push rồi thu hồi ngay).
- [ ] Sau push, anh làm 3 việc: chạy migration 006 trên D1 console, tự tạo key
  bằng `openssl rand -base64 32` rồi dán vào Cloudflare làm secret
  `CRED_ENCRYPTION_KEY`, redeploy — rồi test 1 nhiệm vụ web thật từ tạo →
  brief → Luna lấy credential → đăng → duyệt.

---

# Yêu cầu 39 — Đấu nối Google Search Console (GSC) vào app theo từng dự án
Ngày: 17/11/2026. Anh Dy giao 13:01 17/11 ("đấu nối toàn bộ các GSC vào app theo từng dự án"). CHỈ khảo sát + viết spec — chưa triển khai, chưa sửa code, chưa tạo secret, chưa đổi gì trên live.

Tài liệu Google tra cứu 17/11/2026 (developers.google.com):
- API Reference: `developers.google.com/webmaster-tools/v1/api_reference_index` — 4 dịch vụ: Search Analytics, Sitemaps, Sites, URL Inspection.
- Usage Limits: `developers.google.com/webmaster-tools/limits` (cập nhật 2025-08-28).
- OAuth 2.0 tổng quan: `developers.google.com/identity/protocols/oauth2`; server-to-server: `developers.google.com/identity/protocols/oauth2/service-account`.
- URL Inspection API: `developers.google.com/search/blog/2022/01/url-inspection-api`.

## Mục tiêu
1. App tự lấy số liệu hiệu quả tìm kiếm của từng dự án (click, hiển thị, CTR, vị trí trung bình 28 ngày) và trạng thái index của bài mới, hiển thị trong khối "Thống kê theo dự án" trên Dashboard (YC31) — không phải mở Search Console tay từng web nữa.
2. Kiểm tra index tự động cho bài mới đăng (thay cho việc bấm tay từng URL, hay kẹt xác minh như các lần xin index 16/11).
3. 6 dự án: BlueMax, Bình Minh, Trần Vũ, Khánh Nghi, Nhất Linh, Bảo Khang.

## Map dự án → slug trong app → domain → GSC property
| Dự án | Slug trong app | Domain | GSC property (ghi khi triển khai) | Seed YC31? |
|---|---|---|---|---|
| BlueMax E10 | `bluemax` | bluemax.vn | | Có |
| Bình Minh Panel | `binhminh` | cachnhietbinhminh.com | | Có |
| Trần Vũ Furniture | `tranvu` (mới) | noithattranvu.com | | CHƯA — thêm mới |
| Khánh Nghi Audio | `khanhnghi` | khanhnghi.com | | Có |
| Nhất Linh Detailing | `nhatlinh` (mới) | nhatlinhdetailing.com | | CHƯA — thêm mới |
| Inox Bảo Khang | `inox` (giữ nguyên) | inoxbaokhang.vn | | Có (slug `inox` = Bảo Khang) |

- GSC property của mỗi web có 2 loại: URL-prefix (`https://bluemax.vn/`) hoặc Domain (`sc-domain:bluemax.vn`). Khi triển khai, ghi đúng identifier của từng property vào bảng `gsc_properties` (xem dưới); gọi sai identifier thì API trả rỗng hoặc 404. Nếu chưa rõ loại nào thì lấy từ `sites.list`.
- Thêm `tranvu` + `nhatlinh` vào `PROJECTS` trong `functions/_lib/projects.js` (mở rộng seed, không sửa 4 mục cũ). Hai dự án này không có lịch đăng bài cố định qua app → để `days: []`, `time: null`, `endDate: null` (số bài theo lịch = 0, chỉ hiện số liệu GSC); `matchProjectSlug` sẽ tự đoán dự án từ tên/domain trong nhiệm vụ như 4 dự án cũ.
- `config/config.json` đã có sẵn mục `ais.gsc` (key_status `not_started`, "Chưa nối", vai trò "Kiểm tra index, hiệu quả SEO") và `cham-soc-web.ai_backup` đã là `"gsc"` — triển khai xong thì cập nhật `key_status` → `connected` ở đó.

## GSC API làm được gì — và KHÔNG làm được gì
Làm được (miễn phí, API chính thức của Google):
- `searchAnalytics.query` (`POST /sites/{siteUrl}/searchAnalytics/query`, host `www.googleapis.com/webmasters/v3`): click, hiển thị, CTR, vị trí TB theo ngày / trang / từ khóa / thiết bị / quốc gia. Dữ liệu 16 tháng gần nhất; tối đa 25.000 dòng/request (mặc định 1.000); tối đa 50.000 dòng/ngày/search type/property.
- `urlInspection.index.inspect` (`POST https://searchconsole.googleapis.com/v1/urlInspection/index:inspect`): trạng thái index của 1 URL, canonical Google chọn, lần crawl cuối, lỗi coverage, rich results.
- `sitemaps.list/get/submit/delete`: xem, nộp, xóa sitemap.
- `sites.list/add/get/delete`: danh sách property tài khoản có quyền.
KHÔNG làm được (ghi rõ để khỏi kỳ vọng sai):
- **Không có endpoint xin index.** Nút "Request indexing" trên giao diện KHÔNG có API tương đương; `index.inspect` chỉ đọc trạng thái bản đã index, không test live URL. Muốn xin index vẫn phải bấm tay trên giao diện (đúng bước hay kẹt xác minh). API Indexing riêng của Google chỉ nhận trang JobPosting/BroadcastEvent — web của mình không thuộc diện đó.
- Không có báo cáo Page indexing, Links, Core Web Vitals, không có dữ liệu backlink.
- Dữ liệu trễ 2–3 ngày, ngày tính theo giờ Pacific (không phải giờ VN); từ khóa hiếm bị Google ẩn vì riêng tư nên tổng theo từ khóa luôn nhỏ hơn tổng toàn property.
- Chỉ đọc được property mà tài khoản/service account đã được cấp quyền — chưa cấp quyền thì 403.

## So sánh 2 phương án xác thực (chưa chọn — chờ anh Dy chốt)
Google bắt buộc OAuth 2.0 cho Search Console API; không có đường API key. Hai scope: `https://www.googleapis.com/auth/webmasters.readonly` (chỉ đọc — đủ cho YC39) và `https://www.googleapis.com/auth/webmasters` (đọc + ghi — chỉ cần nếu muốn nộp sitemap qua API). **Luôn xin scope readonly trước; chỉ xin scope ghi khi anh chốt thêm nộp sitemap.**

### Phương án A — OAuth 2.0 web-server (anh đăng nhập Google một lần)
- Cách làm: tạo OAuth Client ID loại "Web application" trong Google Cloud → redirect URI `https://ung-dung-dieu-khien-ai.pages.dev/api/gsc/oauth/callback` → admin bấm "Kết nối Google" trong app → đăng nhập tài khoản Google của anh → cấp quyền `webmasters.readonly` → app đổi code lấy access token + refresh token, lưu refresh token đã mã hóa vào D1; access token hết hạn sau ~1 giờ thì tự refresh.
- Ưu: dùng đúng tài khoản Google của anh (đã có quyền trên các property), không cần thêm tài khoản lạ vào property khách; đổi tài khoản chỉ cần nối lại; không cần tạo service account.
- Nhược: **bẫy lớn nhất — OAuth consent screen ở chế độ Testing thì refresh token hết hạn sau 7 ngày** (job đồng bộ chết lặng sau 1 tuần). Phải đưa consent screen sang Production (đăng app) thì refresh token mới sống lâu; scope `webmasters.readonly` là scope nhạy cảm nên màn hình đồng ý sẽ hiện cảnh báo app chưa xác minh (vẫn dùng được cho tài khoản của anh; xác minh Google chỉ cần nếu muốn gỡ cảnh báo). Nếu 6 property nằm ở nhiều tài khoản Google khác nhau thì phải nối từng tài khoản (1 refresh token / tài khoản).
- Cần secret trên Cloudflare: `GSC_CLIENT_ID`, `GSC_CLIENT_SECRET`.

### Phương án B — Service account (tài khoản kỹ thuật của app)
- Cách làm: tạo service account trong Google Cloud, bật Search Console API → lấy email dạng `...@....iam.gserviceaccount.com` + private key → **thêm email đó làm user vào từng property trong Search Console (Settings → Users and permissions; chỉ owner của property mới thêm được; không có bước bulk, làm tay 6 lần)** → app tự ký JWT RS256 bằng private key (WebCrypto, vì Workers không có google-auth-library), đổi lấy access token tại `oauth2.googleapis.com/token`, cache token đến khi hết hạn.
- Ưu: chạy nền hoàn toàn (đồng bộ theo lịch không cần người, không lo refresh token hết hạn); không phụ thuộc tài khoản cá nhân của anh; 1 credential cho cả 6 property.
- Nhược: phải thêm tay email service account vào từng property (6 lần); ai là owner của từng property mới thêm được — property nào anh không phải owner thì phải nhờ owner đó thêm; private key là secret nhạy cảm (lưu làm secret Cloudflare, không vào repo/D1 dạng thường). Lỗi hay gặp nhất: tạo service account xong quên bước thêm user → mọi call 403 nhìn như lỗi auth.
- Cần secret trên Cloudflare: `GSC_SA_EMAIL`, `GSC_SA_PRIVATE_KEY` (PEM; hoặc 1 secret JSON key — để lúc triển khai quyết, nhưng KHÔNG lưu file JSON key trong repo).

### Đề xuất (điều kiện, không chốt thay anh)
- Nếu anh muốn "cắm là chạy nền, không động vào nữa" và anh là owner (hoặc nhờ được owner thêm tay) trên cả 6 property → **phương án B**.
- Nếu anh muốn dùng đúng tài khoản Google hiện có, không thêm tài khoản lạ vào property khách → **phương án A** (nhớ đưa consent screen sang Production để refresh token không chết sau 7 ngày).
- Triển khai viết code sao cho đổi phương án chỉ cần đổi secret + 1 cờ cấu hình, không sửa lại endpoint/DB (cả hai phương án đều ra access token rồi gọi cùng các endpoint GSC).

## Các bước phía Google (làm 1 lần, trước khi code xong cũng được)
Chung cả 2 phương án: tạo Google Cloud project (dùng project sẵn có của anh hoặc tạo mới) → bật **Search Console API** trong APIs & Services → ghi lại project dùng cho app.
- Phương án A: tạo OAuth Client ID (Web application) → redirect URI như trên → đưa OAuth consent screen sang Production.
- Phương án B: tạo service account → tạo key JSON (giữ file như mật khẩu, không gửi qua chat) → thêm email service account làm user vào từng property (Settings → Users and permissions; quyền Restricted đủ cho đọc, Full chỉ khi cần nộp sitemap).
- Sau đó đối chiếu: tài khoản/service account có thấy đủ 6 property qua `sites.list` không — chưa thấy property nào thì dừng ở đó, không code tiếp.

## Thiết kế backend
- Lib mới `functions/_lib/gsc.js`: gọi Google API bằng `fetch` (host `www.googleapis.com/webmasters/v3` cho Search Analytics/Sitemaps/Sites; `searchconsole.googleapis.com/v1` cho URL Inspection); lấy access token theo phương án đã chọn; map lỗi Google → lỗi rõ cho app (401 → refresh token, 403 → "chưa có quyền trên property này", 429 → quota, ghi rõ số còn lại nếu có); retry 1 lần với backoff khi 429/5xx.
- Token/secret: **tái dùng mã hóa AES-256-GCM của YC38** (`functions/_lib/credentials.js`, khóa `CRED_ENCRYPTION_KEY` đã có trên Cloudflare) — mở rộng lib thêm 2 hàm generic `encryptSecret/decryptSecret` (cùng khóa, cùng định dạng base64 iv+ciphertext) để mã hóa refresh token (phương án A) lưu trong D1. Không tạo khóa mã hóa thứ hai. Access token chỉ giữ trong bộ nhớ lúc gọi, không lưu D1, không ghi log.
- Bảng D1 (migration 007 `007-gsc.sql`, thêm vào `schema.sql`; KHÔNG có PRAGMA/BEGIN/COMMIT như migration 006):
  - `gsc_connections` (id, method `oauth`|`service_account`, account_label, refresh_token_enc NULL, scope, created_at, updated_at) — 1 dòng / tài khoản Google đã nối (phương án A) hoặc 1 dòng service account (phương án B).
  - `gsc_properties` (id, project TEXT UNIQUE, site_url TEXT NOT NULL, connection_id, status `ok`|`no_access`|`not_found`, last_sync_at, last_error, created_at, updated_at) — map slug dự án ↔ GSC property.
  - `gsc_daily` (id, project, date TEXT, clicks, impressions, ctr, position, UNIQUE(project, date)) — số liệu ngày, cache 28 ngày gần nhất (đồng bộ chỉ lấy đến hôm kia vì dữ liệu trễ 2–3 ngày).
  - `gsc_top_queries` (id, project, period TEXT, query, clicks, impressions, ctr, position) — top từ khóa theo kỳ, cap 50 dòng/dự án/kỳ (xóa cũ khi đồng bộ kỳ mới).
  - `gsc_url_status` (id, project, url TEXT, verdict TEXT, coverage_state, last_crawl, canonical, checked_at, UNIQUE(project, url)) — trạng thái index từng URL bài mới; cache 7 ngày, không inspect lại URL đã kiểm trong 24h.
  - `gsc_sync_log` (id, project, started_at, finished_at, status, error, rows_synced).
- Endpoints (Pages Functions, theo mẫu `functions/api/` hiện có; admin-only, trừ khi ghi khác):
  - `GET /api/gsc/status` — trạng thái nối của từng dự án (đã nối/chưa, lần đồng bộ cuối, lỗi cuối).
  - `POST /api/gsc/sync` (body `{project?}`) — đồng bộ 1 dự án hoặc tất cả: 28 ngày Search Analytics (3 query: tổng theo ngày; top trang; top từ khóa) + inspect URL bài mới (lấy URL từ `project_stats.details.articles` hoặc nhiệm vụ `completed` gần nhất). Cooldown 15 phút/dự án (trả 429 rõ nếu bấm liên tục).
  - `GET /api/gsc/summary?project=&period=` — số liệu đã cache trong D1 cho Dashboard (không gọi Google trực tiếp khi mở trang).
  - `POST /api/gsc/properties` — admin map project ↔ site_url (ghi vào `gsc_properties`).
  - OAuth (chỉ phương án A): `GET /api/gsc/oauth/start` (tạo state chống CSRF, redirect sang Google) + `GET /api/gsc/oauth/callback` (đổi code lấy token, mã hóa refresh token rồi lưu; state sai → từ chối).
  - Tùy chọn v2: `GET /api/luna/gsc/summary` (header `X-Luna-Secret`) để Luna/cron lấy số liệu; đồng bộ theo lịch bằng cron của Luna gọi `POST /api/gsc/sync` (Pages Functions **không có Cron Trigger** — không đặt lịch trong Cloudflare Pages được; 2 đường: cron Luna đã có sẵn, hoặc Worker cron riêng sau này).
- Nối với YC31: kết quả URL Inspection cập nhật trường `indexed` trong `project_stats.details.articles` (bài nào đã index thì cột Index trên Dashboard chuyển xanh mà không cần bấm tay kiểm tra nữa).

## Thiết kế frontend
- Mở rộng khối "Thống kê theo dự án" trên Dashboard (`#projectStatsBlock`, đã admin-only) — **không làm màn riêng ở v1** (hỏi lại anh ở mục Câu hỏi nếu anh muốn màn riêng):
  - Hàng số liệu GSC 28 ngày theo dự án đang chọn: Click / Hiển thị / CTR / Vị trí TB (lấy từ `gsc_daily` qua `GET /api/gsc/summary`); ghi rõ "Số liệu Google Search Console, cập nhật lần cuối …" (dữ liệu trễ 2–3 ngày).
  - Bảng bài viết hiện có thêm cột trạng thái Index từ GSC (Đã index / Chưa index / Lỗi / Chưa kiểm) — dữ liệu từ `gsc_url_status`.
  - Nút "Đồng bộ GSC" (admin) + dòng trạng thái (đang đồng bộ / xong lúc … / lỗi …).
  - Màn "Kết nối Google" (admin, trong mục cài đặt/quản lý tài khoản): hiện trạng thái nối từng dự án (đã nối/chưa, tài khoản nào), nút nối/ngắt; lỗi 403 hiện rõ "Tài khoản này chưa có quyền trên property — thêm quyền trong Search Console rồi đồng bộ lại".
- Quyền xem: **chỉ admin** (như khối thống kê hiện tại) — nhân viên không thấy số liệu GSC (dữ liệu của khách). Nếu anh muốn nhân viên xem số liệu dự án của mình thì làm v2 (hỏi ở mục Câu hỏi).
- `config/config.json`: `ais.gsc.key_status` `not_started` → `connected` khi nối xong; `cham-soc-web.ai_backup` đã là `"gsc"` từ trước (flow "Kiểm tra qua GSC API / PageSpeed") — YC39 làm phần GSC trong flow đó thành thật.

## Quotas và cách tránh vượt quota
Số liệu chính thức (developers.google.com/webmaster-tools/limits, 2025-08-28):
- Search Analytics: 1.200 QPM/site, 1.200 QPM/user, 30.000.000 QPD + 40.000 QPM/project; thêm **load quota** (10 phút ngắn hạn + 1 ngày dài hạn) — query càng đắt khi group/filter theo cả page VÀ query, và khi khoảng ngày càng dài.
- URL Inspection: 2.000 QPD + 600 QPM/site; 10.000.000 QPD + 15.000 QPM/project.
- Các resource khác: 20 QPS + 200 QPM/user; 100.000.000 QPD/project.
- Cách tránh vượt (bắt buộc trong code, không trông chờ vào may mắn):
  - Đồng bộ mỗi dự án tối đa 1 lần/ngày (on-demand + cooldown 15 phút); mỗi lần đồng bộ chỉ 3 query Search Analytics/dự án (tổng theo ngày 28 ngày; top trang; top từ khóa) — 6 dự án = 18 query/ngày, không đáng kể so với quota.
  - URL Inspection chỉ kiểm URL bài mới/chưa có verdict, tối đa 100 URL/ngày/dự án, cache verdict 7 ngày, không inspect lại trong 24h; hết quota ngày thì dừng và báo rõ, đồng bộ tiếp vào hôm sau.
  - Không group/filter đồng thời page + query trong 1 query (đắt load quota nhất); khoảng ngày mỗi query ≤ 28 ngày; không query lại dữ liệu cũ (đọc từ D1).
  - Mọi lỗi quota (429) đều trả về app dòng lỗi rõ + thời gian thử lại, không retry vòng lặp vô hạn.

## Bảo mật
- Refresh token (A) / private key (B) không bao giờ vào repo, không vào brief Telegram, không vào log; refresh token chỉ lưu dạng mã hóa AES-GCM trong D1 (khóa `CRED_ENCRYPTION_KEY` đã có); private key service account chỉ nằm trên Cloudflare secret.
- Chỉ admin được nối/ngắt Google, map property, bấm đồng bộ, xem số liệu GSC. Endpoint GSC kiểm tra role admin ở server (như YC38 đã làm với page), không chỉ ẩn nút ở giao diện.
- Scope xin tối thiểu: `webmasters.readonly` trước; chỉ thêm `webmasters` (ghi) khi anh chốt nộp sitemap qua API.
- Xoá kết nối (ngắt Google) thì xóa refresh token/private key khỏi D1/secret và xóa cache GSC của dự án đó; nhân viên nghỉ không ảnh hưởng (họ không thấy GSC).

## Kiểm chứng trước khi giao (kế hoạch QA)
- Backend mock: `wrangler dev` + D1 local; fixture JSON giả lập response Google (không đốt quota thật): token hết hạn → tự refresh; 403 → trạng thái `no_access` rõ; 429 → backoff + lỗi rõ; sync 1 dự án → đủ 3 bảng `gsc_daily`/`gsc_top_queries`/`gsc_url_status`.
- `node --check` (qua bản sao .mjs) mọi file JS mới/sửa; rà SQL migration 007 (không PRAGMA/BEGIN).
- Frontend Chromium thật 390/768/1440 (luật bàn giao): admin thấy số liệu GSC + nút Đồng bộ; nhân viên không thấy khối GSC; không lỗi console, không tràn ngang.
- Live theo từng bước: nối 1 dự án trước (BlueMax) → đối chiếu số liệu Dashboard với giao diện Search Console (click/hiển thị/CTR/vị trí 28 ngày phải khớp) → kiểm URL Inspection của 2–3 bài mới → rồi mở rộng 5 dự án còn lại. Không nối ồ ạt 6 dự án cùng lúc rồi mới kiểm.
- Sau live: kiểm tra refresh token/service account vẫn sống sau 7 ngày (bẫy hết hạn của phương án A) và sau 30 ngày.

## Câu hỏi còn mở — cần anh Dy trả lời trước khi triển khai
1. **Tài khoản Google nào đang giữ quyền Search Console của từng web?** (BlueMax, Bình Minh, Trần Vũ, Khánh Nghi, Nhất Linh, Bảo Khang — liệt kê theo từng web.) Riêng Bình Minh: hồ sơ GA4/GBP trước đây ở tài khoản nina (báo "Thiếu quyền") — GSC của Bình Minh có nằm ở tài khoản nina không, hay ở tài khoản nguyenduy.nasani@gmail.com của anh? Web nào anh không phải owner?
2. **Chọn phương án xác thực nào: A (OAuth — đăng nhập Google của anh một lần) hay B (service account — thêm email kỹ thuật vào từng property)?** (Spec chưa chọn thay anh; xem bảng so sánh ở trên.)
3. **Xem số liệu ở đâu: trong khối "Thống kê theo dự án" trên Dashboard (đề xuất v1) hay một màn riêng?**
4. **Nhân viên có được xem số liệu GSC không, hay chỉ admin?** (Đề xuất: chỉ admin.)
5. **Đồng bộ bao lâu một lần: mỗi ngày 1 lần tự động, hay chỉ khi admin bấm nút "Đồng bộ GSC"?**
6. **GSC property của mỗi web là loại Domain (`sc-domain:`) hay URL-prefix (`https://...`)?** (Nếu anh chưa rõ thì lúc triển khai tự lấy từ `sites.list`, không cần anh trả lời.)
7. **Có muốn nộp sitemap qua API không?** (Nếu có thì xin thêm scope ghi `webmasters`; nếu không thì chỉ xin scope đọc.)

## Trạng thái
- [x] Spec YC39 xong (17/11/2026).
- [x] Anh trả lời câu 1 + 2 (14:01–14:02 17/11): Search Console cả 6 web đều ở tài khoản Google của anh; CHỐT phương án B (service account).
- [x] ĐÍNH CHÍNH 14:05 17/11: Search Console cả 6 web nằm ở tài khoản **nguyenduyit.nina@gmail.com** — KHÔNG phải nguyenduy.nasani@gmail.com. Cloud project + service account phải tạo dưới tài khoản nina. KẸT 14:03 17/11: Google Cloud chặn truy cập vì tài khoản chưa bật xác minh 2 bước (MFA) — anh cần tự bật 2FA rồi mới làm tiếp phía Google.
- [x] ĐÃ XONG 14:12 17/11 (tài khoản nina): project 'App Dieu Khien AI GSC' (ID app-dieu-khien-ai-gsc), Search Console API đã bật, service account luna-gsc@app-dieu-khien-ai-gsc.iam.gserviceaccount.com (không cấp role, chưa có key). Đổi sang nina thì Cloud Console mở bình thường, không bị chặn MFA như tài khoản nasani.
- [x] PHẦN 2 ĐÃ XONG 14:18 17/11 (tài khoản nina): key JSON đã tạo cho luna-gsc (file app-dieu-khien-ai-gsc-9d79e9c55798.json, chưa dán lên Cloudflare); email SA đã thêm quyền Full vào 5/6 property (bluemax.vn, cachnhietbinhminh.com, noithattranvu.com, khanhnghi.com, inoxbaokhang.vn — đều dạng URL-prefix); RIÊNG nhatlinhdetailing.com CHƯA thêm được vì tài khoản nina không có quyền truy cập property nào của web này (không có trong 16 property của nina) — cần chủ sở hữu property cấp quyền cho nina hoặc xác minh quyền sở hữu cho nina thì mới thêm được.
- [x] Code local + QA XONG 17/11 (commit local, xem dưới) — backend E2E 73/73 PASS (gồm Phase 3 key dạng escape + mock verify chữ ký JWT), unit test normalize 7/7 PASS, control A/B 5/5 PASS, frontend Chromium thật 49/49 PASS. Bổ sung 17/11: `normalizePrivateKeyPem()` chuẩn hoá `GSC_SA_PRIVATE_KEY` dạng escape `"\n"` (paste từ file JSON) thành xuống dòng thật trước khi ký JWT.
- [ ] CHƯA PUSH — cần anh tạo PAT tạm trên Chrome (Luna push rồi thu hồi ngay).
- [ ] Sau push, anh làm nốt phía Google/Cloudflare (tài khoản nina): dán 2 secret `GSC_SA_EMAIL` (= luna-gsc@app-dieu-khien-ai-gsc.iam.gserviceaccount.com) + `GSC_SA_PRIVATE_KEY` (lấy từ file JSON app-dieu-khien-ai-gsc-9d79e9c55798.json — dán NGUYÊN giá trị `private_key` kể cả dạng escape `"\n"`, code đã tự chuẩn hoá) lên Cloudflare → chạy migration 007 trên D1 console → redeploy → nối thử BlueMax (đối chiếu số liệu với giao diện Search Console) → mở rộng 4 dự án còn lại đã có quyền (Bình Minh, Trần Vũ, Khánh Nghi, Bảo Khang). RIÊNG Nhất Linh: xử lý quyền property trước (xem trên) rồi mới nối.

---

# Yêu cầu 40 — Bảng "Bài viết" trong khối "Thống kê theo dự án" hiển thị 10 link gần nhất
Ngày: 17/11/2026. Anh Dy yêu cầu 15:17 17/11/2026.

## Vấn đề
Bảng bài viết trong khối "Thống kê theo dự án" (Dashboard, chỉ Admin) hiện chỉ
liệt kê bài của tuần đang chọn (lọc `r.period === PS_SEL.week`). Muốn xem bài
tuần trước phải đổi tuần, không thấy được bức tranh gần nhất của dự án.

## Thay đổi
1. **Bảng bài viết hiển thị 10 bài gần nhất của dự án đang chọn** (chọn
   "Tất cả dự án" thì 10 bài gần nhất chung), sắp theo ngày đăng giảm dần,
   **không giới hạn theo tuần đang chọn**. Gom `articles` từ TẤT CẢ rows của
   dự án đang chọn (hoặc tất cả dự án khi chọn "all"), khử trùng theo link
   (giữ bản mới nhất), sắp theo `a.date` giảm dần (bài không có ngày thì xếp
   cuối), lấy 10 bài đầu.
2. **Các số theo tuần KHÔNG đổi**: "Bài theo lịch / Đã đăng / Tỉ lệ đúng hẹn /
   Bài trễ-thiếu" vẫn tính theo tuần đang chọn như cũ (từ các row
   `r.period === PS_SEL.week`).
3. **Dòng "Trạng thái index" tính theo đúng 10 bài đang hiển thị trong bảng**:
   X = số bài đã có kết quả kiểm tra index trong 10 bài đó, Y = số bài đã
   index — để số trong dòng khớp với bảng. (Trước đây dòng này tính theo tuần
   đang chọn, có thể lệch với bảng.)
4. **Dòng chú thích ngắn trên bảng** ghi rõ "10 bài gần nhất" cho anh dễ hiểu.
5. **Backend KHÔNG sửa**: GET /api/dashboard đã trả TOÀN BỘ rows project_stats
   (`ORDER BY period DESC, project ASC`, không LIMIT, không lọc kỳ) — đã kiểm
   chứng lại trong `functions/api/dashboard.js` trước khi làm. Cột Index lấy
   từ cờ `indexed` trong `details.articles` như cũ (sync GSC đã cập nhật cờ
   này tự động qua URL Inspection); bài chưa từng kiểm hiển thị "—".

## Phạm vi
- Chỉ sửa hàm vẽ bảng `renderProjectStats()` trong `index.html` (+ dòng chú
  thích trên bảng). Không đụng khối GSC, nút đồng bộ, hay tính năng khác.

## Kiểm chứng trước khi giao
- `node --check` (qua bản sao .mjs) toàn bộ block `<script>` inline của
  `index.html`.
- Frontend Chromium thật 390/768/1440 (luật bàn giao), dữ liệu mock nhiều tuần
  (ít nhất 3 tuần, tổng >10 bài, có bài đã index / chưa index / chưa kiểm):
  bảng hiện đúng 10 dòng; bài mới nhất lên đầu; có bài của tuần trước trong
  danh sách; cột Index đúng (Đã index / Chưa index / —); dòng trạng thái index
  khớp số bài trong bảng; các số theo tuần (Bài theo lịch / Đã đăng / Tỉ lệ)
  vẫn đúng tuần đang chọn; không tràn ngang, không lỗi console.
- QA: ~/workspace/qa-app2/qa40-10-link-gan-nhat/ (QA-REPORT.md + ảnh chụp).

## Trạng thái
- [x] Code local + QA XONG 17/11 — commit local 08671e8 (chỉ `index.html`; spec này không commit). `node --check` 4 block script inline OK; frontend Chromium thật 55/55 PASS (QA-REPORT + ảnh: ~/workspace/qa-app2/qa40-10-link-gan-nhat/). Backend không sửa; không migration, không secret.
- [ ] CHƯA PUSH — cần anh tạo PAT tạm trên Chrome (Luna push rồi thu hồi ngay).
- [ ] Sau push: redeploy rồi kiểm live lại 1 lần (bảng hiện 10 bài gần nhất, số theo tuần vẫn đúng).

# Yêu cầu 41 — Giảm lag do gọi dữ liệu liên tục (cách nhẹ)
Ngày: 17/11/2026. Anh Dy hỏi 15:30 17/11/2026 ("app bị lag quá, do ứng dụng
hay do máy của anh"), chốt làm cách nhẹ 15:35 17/11/2026.

## Vấn đề
App gọi dữ liệu liên tục nên trình duyệt nặng dần, nhất là mở lâu nhiều tab:
- Bảng tín hiệu Dashboard (`signalTick`): 5 giây/nhịp, mỗi nhịp gọi
  GET /api/tasks?limit=500 rồi GET /api/dashboard.
- Nhiệm vụ Thiết kế hình ảnh (`pollAnhTasks`): 5 giây/nhịp, gọi
  GET /api/tasks?feature=anh&limit=100 — KHÔNG kiểm tra tab ẩn hay màn hình
  hiện tại, cứ chạy mãi khi còn nhiệm vụ 'anh' đang chạy.
- GET /api/dashboard trả TOÀN BỘ rows `project_stats` (không LIMIT) — dữ liệu
  càng về sau càng nặng khi mở Dashboard.
(Không liên quan: đồng bộ GSC mất ~2 phút là chờ Google trả kết quả, không
phải lag máy — bấm xong cứ làm việc khác, xong app tự báo.)

## Thay đổi
1. **Bảng tín hiệu: 5 giây → 15 giây/nhịp** (`SIG_POLL_MS` 5000 → 15000 trong
   `index.html`). Đã có sẵn chặn khi tab ẩn / rời Dashboard / chưa đăng nhập.
2. **`pollAnhTasks`: 5 giây → 15 giây/nhịp** (`ANH_POLL_MS` = 15000); **bỏ qua
   nhịp khi tab đang ẩn (`document.hidden`) hoặc không còn ở màn hình Thiết kế
   hình ảnh (`currentScreen !== "anh"`)**; **chỉ lấy nhiệm vụ đang chạy**
   (`GET /api/tasks?feature=anh&status=running&limit=10`) thay vì toàn bộ
   100 nhiệm vụ. Nhiệm vụ vừa xong/lỗi (biến mất khỏi danh sách đang chạy)
   thì lấy riêng 1 nhiệm vụ đó (`GET /api/tasks/:id`) để vẽ lại thẻ (hiện
   nút tải) — vì chỉ lấy danh sách đang chạy thì không thấy được nhiệm vụ vừa
   xong. Chống 2 nhịp chồng nhau khi mạng chậm (`anhPollBusy`). Poller vẫn
   chỉ chạy khi còn nhiệm vụ 'anh' đang chạy, tự dừng khi hết.
3. **GET /api/dashboard: chỉ gửi 8 kỳ gần nhất** (`project_stats` lọc theo
   `period IN (SELECT DISTINCT period ... ORDER BY period DESC LIMIT 8)`).
   Đủ cho Yêu cầu 40 (10 bài gần nhất: mỗi dự án đăng 2–5 bài/tuần → 8 tuần
   có 16–40 bài/dự án). Ô chọn tuần chỉ hiện 6 tuần gần nhất nên không thiếu.
   Không đụng phần gom nhiệm vụ trong app (đếm chính xác cần toàn bộ).

## Phạm vi
- Chỉ sửa 3 điểm trên: `SIG_POLL_MS` + khối `pollAnhTasks` trong `index.html`,
  câu truy vấn `project_stats` trong `functions/api/dashboard.js`. Không đổi
  giao diện, không đụng khối GSC, nút đồng bộ, hay tính năng khác. Không cần
  migration, không cần secret mới.

## Kiểm chứng trước khi giao
- `node --check` (qua bản sao .mjs) toàn bộ block `<script>` inline của
  `index.html` + file backend sửa.
- Backend mock (wrangler dev + D1 local): seed `project_stats` 10 kỳ → GET
  /api/dashboard chỉ trả 8 kỳ gần nhất; GET /api/tasks?feature=anh&
  status=running chỉ trả nhiệm vụ đang chạy; GET /api/tasks/:id trả đúng
  nhiệm vụ; bảng Bài viết vẫn đủ dữ liệu hiện 10 bài gần nhất (YC40).
- Frontend Chromium thật 390/768/1440 (luật bàn giao): Dashboard vẫn cập
  nhật số liệu (nhịp 15 giây); khi ẩn tab thì không còn request nào đi;
  nhiệm vụ ảnh đang chạy vẫn cập nhật % và hiện nút tải khi xong; bảng Bài
  viết vẫn hiện đúng 10 bài gần nhất; không tràn ngang, không lỗi console.
- Đếm số request/phút trước/sau (Dashboard mở 60 giây + màn hình ảnh 60
  giây) để chứng minh mức giảm.
- QA: ~/workspace/qa-app2/qa41-giam-lag/ (QA-REPORT.md + ảnh chụp).

## Trạng thái
- [x] Code local + QA XONG 17/11 — commit local 3bfcbbb (chỉ `index.html` + `functions/api/dashboard.js`; spec này không commit). `node --check` OK (dashboard.js + 4 block script inline); backend E2E mock PASS (dashboard 8 kỳ, tasks status filter, task by id); frontend Chromium thật 44/44 PASS; đếm request Dashboard 36 → 12/phút (−67%). QA: ~/workspace/qa-app2/qa41-giam-lag/ (QA-REPORT.md + ảnh chụp).
- [ ] CHƯA PUSH — cần anh tạo PAT tạm trên Chrome (Luna push rồi thu hồi ngay).
- [ ] Sau push: redeploy rồi kiểm live lại 1 lần (Dashboard cập nhật nhịp 15 giây, nhiệm vụ ảnh vẫn chạy đúng).

# Yêu cầu 42 — Bảng tín hiệu MCP mới thay bảng YC32 v2 + sửa chữ "5 giây" thành "15 giây"
Ngày: 17/11/2026. Anh Dy yêu cầu 19:03 17/11/2026 ("Cập nhật lên app").

## Vấn đề
Bảng tín hiệu live YC32 v2 đang chạy trên Dashboard anh KHÔNG ưng (chốt
14:21 17/11/2026): cần giao diện + hiệu ứng giống video mẫu 100% — đồ thị
nút nối đầy đủ, chấm sáng chạy dọc đường nối phải nhanh, đường cùng hàng
thẳng ngang, chỉ đường đổi tầng mới cong dài, vòng xếp thành vành tròn quanh
ĐANG TẠO, Muse là điểm ra, bố cục gọn không chồng chéo. Anh đã duyệt bố cục
qua Figma (frame "so-do-bo-cuc-mcp 1", 1600×940, 18 dây) và demo "Bảng Tín
Hiệu MCP" (artifact `bang-tin-hieu-mcp`). Ngoài ra dòng mô tả trong khối
Bảng tín hiệu vẫn ghi "cập nhật mỗi 5 giây" trong khi nhịp thật từ YC41 là
15 giây — anh chốt 16:18 17/11/2026 gộp sửa vào lần đẩy code tới (chính là
lần này).

## Thay đổi
1. **Thay toàn bộ khối bảng tín hiệu YC32 v2 bằng đồ thị MCP của demo**
   (bố cục Figma "so-do-bo-cuc-mcp 1": khung 1600×940, 5 thẻ số trên cùng,
   cột "AI tạo" + danh sách nhiệm vụ bên trái, 18 dây luồng, hub Thư Ký
   Mỹ Linh, vòng MUSE, 6 vòng tính năng, 6 vòng trạng thái, 2 vòng con
   Content / Tạo ảnh). Giữ nguyên các trạng thái anh đã chốt tối 17/11:
   không còn vòng tròn nét đứt mờ quanh ĐANG TẠO; vòng con trên "Content"
   (tím #C084FC), vòng con dưới "Tạo ảnh" (cam #FB923C); LED tia
   MUSE → ĐANG TẠO (Muse ra lệnh thì mới Đang tạo); LED Đang tạo → Content
   và Đang tạo → Tạo ảnh (mỗi đoạn 1 chấm, ~0,5 giây/đoạn, chạy chậm);
   dây LỖI chỉ có LED khi Lỗi > 0; dây Hoàn tất → hub chỉ có LED khi
   Hoàn tất > 0; tên/nhãn lấy theo nguồn đúng của app, KHÔNG lấy tên trong
   file Figma (anh dặn 18:46 17/11).
2. **Số liệu NỐI DỮ LIỆU LIVE của YC32, không để số cứng của demo.**
   Nguồn: `GET /api/dashboard` (`byStatus`) + `GET /api/tasks?limit=500`
   (danh sách nhiệm vụ kèm `payload`). Ánh xạ (quyết định ghi trong spec,
   cần anh duyệt nếu muốn khác):
   - Lệnh đang chạy = running + luna; Luồng đang chạy = running + luna +
     waiting + scheduled + review; Muse đang làm = luna; Hoàn tất =
     completed; Lỗi = error.
   - HÀNG CHỜ = waiting + scheduled; GỬI MUSE = luna; ĐANG TẠO =
     running + luna; TÁI VỀ = review.
   - Content = nhiệm vụ Đang tạo có viết bài (tiêu đề bắt đầu "Viết bài
     SEO", hoặc payload có dòng "Chủ đề:", hoặc tính năng Viết truyện);
     Tạo ảnh = nhiệm vụ Đang tạo còn lại. Tổng 2 vòng con luôn bằng
     ĐANG TẠO (quy ước suy từ dữ liệu demo 14:16 17/11: 1 bài SEO + 3
     việc chăm sóc web chung). Lưu ý: "Luồng đang chạy" = 6 trong snapshot
     demo không suy ra được công thức chắc chắn từ dữ liệu đó — công thức
     trên là quyết định đã ghi vào spec.
   - Dây agent chỉ sáng (2 chấm LED, màu theo tính năng) khi tính năng đó
     có running + luna > 0, đồng thời dây sáng rõ (opacity 0,85, width 2)
     thay vì mờ (0,13 / 1,1). Lớp LED chỉ vẽ lại khi chữ ký số lượng đổi
     (tránh chấm nhảy về đầu mỗi nhịp poll).
   - Cột "AI tạo" vẽ live tối đa 4 thẻ nhiệm vụ theo bộ lọc hiện tại
     (tiêu đề tối đa 2 dòng, meta = dự án · số từ, owner = AI · tên người,
     thanh tiến độ + %); nếu tổng > 4 thì hiện dòng "…và N nhiệm vụ nữa —
     xem danh sách bên dưới". Danh sách HTML `#sigList` bên dưới giữ
     nguyên cho đủ 50 nhiệm vụ (nhóm theo tính năng, textContent chống
     XSS như cũ). Bấm thẻ SVG → mở đúng màn hình tính năng (`go(feature)`).
3. **Giữ nguyên tầng dữ liệu + nhịp poll YC41**: `SIG_POLL_MS = 15000`
   (15 giây/nhịp), dừng khi tab ẩn / rời Dashboard / chưa đăng nhập;
   giữ tên hàm `renderSignalBoard(d)`, `signalMarkOk/Paused/Error`,
   `signalTick`, `start/stopSignalPolling`, `wireSignalBoard` (được gọi từ
   `go()`, `loadTasks`, `refreshDashboard` như cũ). Bấm vòng để lọc:
   vòng tính năng → lọc thêm theo tính năng (bấm lại để bỏ); vòng trạng
   thái → lọc theo trạng thái (GỬI MUSE lọc riêng `luna`, khác ĐANG TẠO
   lọc `running`); bấm hub / pill ✕ → bỏ lọc. Pill báo đang lọc nằm trong
   đồ thị, tự co giãn theo chữ.
4. **Sửa chữ "5 giây" → "15 giây"** trong dòng mô tả của khối Bảng tín hiệu
   (nhịp thật từ YC41).
5. **Asset**: dùng ảnh đại diện Luna + logo Muse sẵn có của app
   (`assets/luna-avatar.webp`, `assets/muse-logo.png` — copy từ demo,
   vì app chưa có 2 file này). App đã load font Be Vietnam Pro sẵn, không
   thêm font.

## Phạm vi
- Chỉ sửa khối bảng tín hiệu trong `index.html` (CSS + HTML card + JS) và
  thêm 2 asset. Không đụng 7 tính năng, đăng nhập, khối GSC, thống kê dự
  án, hay YC khác. Backend KHÔNG sửa, không migration, không secret mới.
- Spec này không commit (pattern đã chốt từ YC38: chỉ commit code).

## Kiểm chứng trước khi giao
- `node --check` (qua bản sao .mjs) toàn bộ block `<script>` inline của
  `index.html`.
- Frontend Chromium thật 390/768/1440/1920 (luật bàn giao), dữ liệu mock
  đúng định dạng endpoint (seed đủ mọi trạng thái/tính năng): bảng vẽ đúng
  bố cục Figma; chấm LED chạy đúng chiều đã chốt (Muse → Đang tạo, Đang
  tạo → vòng con, Hoàn tất → hub, Lỗi chỉ có LED khi Lỗi > 0); số liệu
  khớp dữ liệu live (kịch bản seed: running 2, luna 2, waiting 1,
  scheduled 1, review 1, completed 2, error 1 → Lệnh đang chạy 4, Luồng
  đang chạy 7, Muse đang làm 2, Hoàn tất 2, Lỗi 1; Content 2 + Tạo ảnh 2
  = Đang tạo 4; panel mặc định 4 thẻ); bấm vòng lọc đúng; không chồng lấn;
  không lỗi console; avatar/logo hiện trong ảnh chụp; nhịp poll 15 giây +
  dừng khi tab ẩn; Dashboard và các tính năng khác vẫn tải bình thường.
- QA: ~/workspace/qa-app2/qa42-bang-tin-hieu-mcp/ (QA-REPORT.md + ảnh chụp).

## Trạng thái
- [x] Code local + QA XONG 17/11 — commit local c6ffca1 (chỉ `index.html` + `assets/luna-avatar.webp` + `assets/muse-logo.png`; spec này không commit). `node --check` 4 block script inline OK; frontend Chromium thật 53/53 PASS (QA-REPORT + ảnh: ~/workspace/qa-app2/qa42-bang-tin-hieu-mcp/): 390/768/1440/1920 không tràn ngang, không lỗi console; số liệu khớp live (seed: Lệnh 4 / Luồng 7 / Muse 2 / Hoàn tất 2 / Lỗi 1; Content 2 + Tạo ảnh 2 = Đang tạo 4; panel mặc định 4 thẻ); LED đúng chiều đã chốt (32 chấm, Muse → Đang tạo, Đang tạo → vòng con, Hoàn tất → hub, Lỗi chỉ có LED khi Lỗi > 0); bấm vòng lọc đúng (Gửi Muse → 2 thẻ, agent web → 2 thẻ + pill, hub/pill → về mặc định); bấm thẻ panel mở đúng màn hình tính năng; nhịp poll 15 giây có request mới, ẩn tab 40 giây → 0 request /api/; avatar/logo hiện trong ảnh chụp. Backend không sửa; không migration, không secret.
- [ ] CHƯA PUSH — cần anh tạo PAT tạm trên Chrome (Luna push rồi thu hồi ngay).
- [ ] Sau push: redeploy rồi kiểm live lại 1 lần (bảng MCP hiện số live, LED đúng chiều, nhịp 15 giây).

# Yêu cầu 43 — Kết quả việc từ Muse tự đẩy vào app để bảng MCP luôn có luồng thật + đồng bộ % tiến độ
Ngày: 17/11/2026. Anh Dy chốt 19:46–19:48 ("kết quả việc (bài viết, thiết kế) tự đẩy vào app" + "để MCP luôn có dữ liệu chạy") và bổ sung 19:52 (đồng bộ % tiến độ).

## Vấn đề
1. Việc Luna làm bên Muse (bài viết, thiết kế cho các dự án của anh) hiện
   không vào app: bảng MCP chỉ có luồng khi có nhiệm vụ tạo trong app. Muốn
   MCP luôn có dữ liệu thật chạy thì việc bên Muse khi bắt đầu làm phải đẩy
   vào app thành nhiệm vụ đang chạy trong luồng, xong việc thì đẩy kết quả
   về — chứ không chỉ hiện số cuối (thống kê tuần YC31).
2. % tiến độ: 4 nhiệm vụ luna trên app đều hiện 0% dù Luna đã có tiến độ
   thật. Vd nhiệm vụ cd085669 "Viết bài SEO cách lắp đặt cửa kéo đài loan":
   bài 1.549 từ ĐÃ VIẾT XONG, chỉ còn chờ credential để đăng ẩn — tiến độ
   thật khoảng 90%, không phải 0%. 3 nhiệm vụ "Việc chăm sóc web mới"
   (11:19–11:20) thì không có nội dung gì — không có số liệu thật thì giữ
   nguyên, không bịa %.

## Thiết kế
### 1. Endpoint mới POST /api/luna/muse-work (secret X-Luna-Secret)
Hai hành động trong một endpoint, khóa chống trùng là `work_key` do Luna
đặt (vd `bluemax-2026-11-18-dap-ga-xe-i`).
- `action: 'start'` — tạo nhiệm vụ thật trong bảng `tasks`, chủ sở hữu =
  admin đầu tiên (anh Dy, admin active tạo sớm nhất), trạng thái `'luna'`,
  feature map theo kind, `payload.lines` đúng định dạng MCP đọc
  ("Website: …", "Chủ đề: …", "Số từ mong muốn: …"),
  `payload.ai = 'Thư Ký Mỹ Linh'`,
  `payload.muse = {work_key, project, kind, source: 'muse', started_at}`.
  Ghi dòng vào bảng mới `muse_work` (migration 008) để tra cứu + chống
  trùng. Start lại cùng `work_key` → trả lại task cũ (`created: false`),
  KHÔNG tạo thêm nhiệm vụ.
- `action: 'finish'` — tra `muse_work` theo `work_key` (404 nếu chưa start);
  nhiệm vụ phải ở `'luna'` (đang chờ) hoặc `'review'` (giao lại bản mới);
  trạng thái khác → 409. Cập nhật: status `'review'`, progress 100,
  `result_text` = báo cáo, `result_versions` thêm
  `{kind: 'posted'|'content', text, link}`, `result_url` = link khi posted.
  Gửi thông báo Telegram cho anh (best-effort, dùng chung `notifyDelivery`).
  Đồng thời upsert `project_stats` tuần ISO hiện tại (giờ VN) — chỉ kind
  article/web; design không vào bảng thống kê bài viết: `posted` đếm theo
  link phân biệt (giao lại cùng link không nhân đôi; đổi link thì thay link
  cũ trong `links` + `details.articles`, `posted` không đổi).
- kind: `'article'` → feature `'web'`, tiêu đề `"Viết bài SEO '<title>'"`
  (để `mcpIsArticle` xếp vào vòng Content); `'design'` → feature `'anh'`,
  tiêu đề `"Thiết kế hình ảnh '<title>'"` (vào vòng Tạo ảnh); `'web'` →
  feature `'designweb'`, tiêu đề `"Design Web '<title>'"` (vào vòng Tạo
  ảnh). Viết truyện KHÔNG thuộc YC43 (không gắn dự án web nào trong 6 dự
  án của app — để YC sau nếu anh muốn).
- Map dự án: đúng 6 slug trong `functions/_lib/projects.js` (bluemax,
  binhminh, khanhnghi, inox, tranvu, nhatlinh); slug sai → 400.
- Chỉ đẩy kết quả ĐÃ KIỂM CHỨNG link live: kind `'posted'` BẮT BUỘC có
  link http(s); helper kiểm tra live (GET, theo redirect, yêu cầu HTTP
  200) TRƯỚC khi gọi finish — link chết/timeout thì helper từ chối đẩy,
  không gọi server. Server chỉ kiểm định dạng URL. kind `'content'` (trả
  nội dung/thiết kế để người khác đăng) link tùy chọn, không kiểm live
  (link demo/artifact có thể không công khai).
- Hộp pending của Luna (`GET /api/luna/pending`) LOẠI TRỪ nhiệm vụ từ Muse
  (`payload.muse.source === 'muse'`): pending là việc app giao cho Luna;
  việc Luna tự làm bên Muse không nằm trong hộp này, tránh Luna nhận trùng
  việc của chính mình.

### 2. Endpoint mới POST /api/luna/progress {task_id, progress, note?}
- Secret X-Luna-Secret. Nhiệm vụ phải ở trạng thái `'luna'` (đang làm) —
  trạng thái khác → 409; không tìm thấy → 404. `progress` số nguyên 0–99
  (100% chỉ đặt khi giao kết quả qua finish/delivery, không đặt tay qua
  đây). `note` tối đa 500 ký tự, lưu vào
  `payload.luna.progress = {value, note, at}`. Chỉ cập nhật progress +
  `updated_at`, KHÔNG đổi trạng thái.
- Quy tắc tính % (mốc neo theo việc thật, không suy từ tiêu đề):
  - 0% — chưa bắt đầu / chưa có nội dung thật (vd 3 nhiệm vụ web trống
    ngày 17/11 giữ 0%).
  - 30% — đã có dàn ý + tư liệu đã kiểm chứng.
  - 70% — đã viết xong bản nháp nội dung (chưa soát/chưa đủ chuẩn SEO).
  - 90% — nội dung đã xong + soát 3 lượt + đủ chuẩn SEO, chỉ còn chờ
    đăng (vd cd085669: 1.549 từ đã viết xong, chờ credential để đăng ẩn
    → 90%).
  - Thiết kế: 30% đã có phác thảo/bố cục; 70% đã có bản vẽ đầu tiên; 90%
    bản cuối chờ duyệt/giao.
  - Chỉ đẩy % khi có căn cứ thật từ công việc Luna đã làm; không tự suy
    ra % từ tiêu đề chung chung.
- % chỉ reset về 0 khi anh yêu cầu sửa lại (`revision.js` đưa về luna +
  progress 0) hoặc Luna tự đặt lại — nhịp poll 15 giây của bảng CHỈ ĐỌC,
  không ghi, nên không reset %. (PATCH /api/tasks/:id của session admin
  vẫn set được progress 0–100 như cũ — đó là đường riêng của người đăng
  nhập, không phải của Luna.)

### 3. Thay đổi phụ để luồng khép kín
- `approve.js`: cho phép duyệt nhiệm vụ `'anh'` CÓ nguồn Muse
  (`payload.muse.source === 'muse'`) — UI đã có nút Duyệt cho mọi task
  review, chỉ server chặn. Nhiệm vụ `'anh'` thường (Pollinations) vẫn
  giữ luật cũ (không duyệt qua endpoint này).
- `result.js`: nhiệm vụ `'anh'` có `result_text` (nguồn Muse) mà không có
  `result_image` → trả JSON kết quả text như web/page (thay vì 404 "chưa
  có ảnh"). Nhiệm vụ `'anh'` thường vẫn trả ảnh như cũ.
- `downloadRowHtml`: nhiệm vụ `'anh'` nguồn Muse có `result_text` → hiện
  nút "Xem kết quả" / "Tải kết quả" (như web/page) thay vì nút "Tải hình
  ảnh" (sẽ 404 vì không có ảnh).
- `renderTaskItem` (nhánh `'luna'`): hiện thanh tiến độ + dòng
  "Tiến độ X% — <note>" khi progress > 0 (trước đây thẻ luna không hiện
  %; thẻ MCP trong đồ thị đã hiện sẵn %).

### 4. Helper luna-bridge: lệnh mới push-result + progress
- Repo tool `tools/luna-bridge.py` + connector helper
  `bin/luna_bridge.py` (dùng chung secret qua dynamic_credentials, không
  đọc env):
  - `push-result start --project <slug> --kind article|design|web --work-key <key> --title "..." [--words N] [--note ...]`
  - `push-result finish --work-key <key> --result-kind posted|content --text-file <file> [--link <url>] [--seo N] [--words-done N] [--note ...]` — posted bắt buộc `--link` và helper kiểm live trước.
  - `progress <task-id> <0-99> [--note "..."]`
- `CONNECTOR.md` cập nhật danh sách lệnh.

### 6. Đồng bộ % lên màn hình nhiệm vụ — sửa trong lúc QA (phát hiện thật)
QA frontend lần 1 rớt 2/39, đều là lỗi đồng bộ thật (không phải lỗi script):
- Thẻ nhiệm vụ trên màn tính năng (vd Chăm sóc web) KHÔNG hiện 90% dù
  panel trên bảng đã hiện — vì `go()` chỉ đổi màn, không vẽ lại danh sách
  (danh sách chỉ vẽ lúc `loadTasks()`); và poll 15s của YC41 chỉ chạy khi
  đang ở Dashboard.
- Panel trên bảng sau khi finish vẫn còn 2 thẻ dù số Tái về đã = 1 — vì
  2 nhịp poll chồng nhau (nhịp trước fetch chậm, về sau) ghi đè
  `AppState.tasks` mới bằng dữ liệu cũ; số trên bảng lấy từ `dashData`
  (mới) còn panel/danh sách lấy từ `AppState.tasks` (cũ) nên lệch nhau.
Sửa (không đổi công thức đếm, không đổi nhịp 15s):
- `signalTick`: thêm cờ `sigTickBusy` — nhịp trước chưa xong thì bỏ nhịp
  sau. Ngoài Dashboard chỉ fetch `/api/tasks` (không fetch dashboard,
  đỡ 1 request/nhịp); trên Dashboard vẫn fetch cả hai như cũ.
- Poll chạy mọi màn (không chỉ Dashboard) — THAY ĐỔI CÓ CHỦ Ý so với
  YC41 ("dừng khi rời Dashboard"): YC43 yêu cầu % hiện cả trên màn tính
  năng nên poll phải chạy cả ngoài Dashboard. Vẫn dừng khi tab ẩn (YC41
  giữ nguyên). Anh đổi lại bằng một câu nếu muốn khác.
- Hàm mới `renderFeatureLists()` (trong AppBackend, expose qua
  `window.AppBackend`): vẽ lại danh sách từng màn tính năng từ
  `AppState.tasks`, chỉ vẽ màn nào có thay đổi (chữ ký
  id:trạng thái:% từng màn) để không làm mất nút đang bấm, không reset
  hiệu ứng thanh tiến độ. `loadTasks()` vẫn vẽ lại hết (vd nút Canva đổi
  theo trạng thái kết nối) nên nó xóa chữ ký trước khi gọi hàm này.
- `go()`: không bật/tắt poll nữa; vẽ lại danh sách màn đích từ
  `AppState.tasks` mới nhất để % hiện ngay khi mở màn.
- `signalTick` gọi `renderFeatureLists()` sau mỗi nhịp lấy nhiệm vụ xong.

### 7. Không đổi
- Công thức đếm bảng MCP (YC42) giữ nguyên: luna tính vào "Muse đang
  làm" + ĐANG TẠO. Thư Ký Mỹ Linh và Muse là CÙNG MỘT người (anh chốt
  19:51 17/11) — hub + vòng Muse giữ nguyên bố cục, dữ liệu nhất quán:
  nhiệm vụ luna chính là việc của Muse.
- Không sửa file artifact demo `bang-tin-hieu-mcp`. Không commit
  `repo/yeu-cau-moi.md`.

## Kiểm chứng trước khi giao
- Backend mock (wrangler pages dev local + D1 local seed `schema.sql`):
  401 không secret; 400 sai project/kind/work_key/thiếu title/link
  posted; start idempotent (gọi 2 lần cùng work_key → 1 task, byStatus
  không đổi); finish 404 work_key lạ; finish posted thiếu link → 400;
  finish posted → review + result_versions kind posted + link +
  project_stats posted 1 + bài vào details.articles; giao lại cùng link
  không nhân đôi posted; đổi link thay link cũ, posted không đổi; finish
  content → review, stats không đổi; design finish → review, stats không
  đổi; approve task 'anh' nguồn Muse được, task 'anh' thường vẫn 400;
  pending loại trừ task Muse; progress: 401/400 (>99, <0)/404/409
  (completed); set 90 → GET /api/tasks hiện 90, poll lại vẫn 90.
- Frontend Chromium thật 390/768/1440: start 1 bài + 1 thiết kế qua
  endpoint → bảng hiện ĐANG TẠO +2, Gửi Muse +2, Content 1 + Tạo ảnh 1,
  panel có 2 thẻ (thanh % 0%); push progress 90 cho bài → thẻ panel +
  thẻ nhiệm vụ màn web hiện 90%; finish bài posted → Tái về +1, bài vào
  danh sách "Bài viết" (YC40); không lỗi console, không tràn ngang.
  Lần 1 rớt 2/39 (2 lỗi đồng bộ thật, đã sửa ở mục 6 rồi chạy lại đủ).
- QA: ~/workspace/qa-app2/qa43-day-ket-qua-muse-vao-app/ (QA-REPORT.md +
  ảnh chụp). Lưu ý QA: connector helper không gọi được về D1 local DEV
  theo thiết kế (surrogate chỉ cấp cho host production
  ung-dung-dieu-khien-ai.pages.dev — gọi 127.0.0.1 bị từ chối); QA helper
  chỉ kiểm được phần kiểm tra đầu vào offline + đúng luật chặn host.
  Đường gọi live của helper sẽ kiểm chứng khi Luna dùng lần đầu trên app
  live sau deploy (việc đầu tiên: progress 90 cho cd085669). Trong lúc
  QA còn sửa 1 lỗi nhỏ: ký tự `%` trong chuỗi help của argparse làm crash
  `--help` (đã sửa ở cả 2 tool: bỏ `%` trong help).

## Trạng thái
- [x] Code local + QA xong 17/11/2026 — commit local `08a0e68` (10 file, +596/−26). Backend 72/72 PASS + frontend Chromium thật 390/768/1440 39/39 PASS (tổng 111/111). Báo cáo: ~/workspace/qa-app2/qa43-day-ket-qua-muse-vao-app/QA-REPORT.md.
- [ ] CHƯA PUSH — cần anh tạo PAT tạm trên Chrome (Luna push rồi thu hồi ngay).
- [ ] Sau push: chạy migration 008 trên D1 live qua Console TRƯỚC khi code
      mới nhận request (bảng `muse_work` chưa có thì start/finish lỗi 500);
      redeploy rồi kiểm live lại 1 lần. Việc đầu tiên sau live: đẩy 90%
      cho nhiệm vụ cd085669 (bài 1.549 từ đã viết xong, chờ credential).

# Yêu cầu 44 — Bỏ danh sách nhiệm vụ HTML dưới bảng MCP; bấm vòng mở thẳng màn hình tính năng
Ngày: 17/11/2026. Anh Dy chốt 19:51 ("Có CMP rồi thì phần dưới này bỏ đi được rồi em", kèm ảnh chụp danh sách "Chăm sóc web — 4 nhiệm vụ") + 19:52 ("Luna chính là em chính là Muse rồi, em đồng bộ đi").

## Vấn đề
1. Danh sách nhiệm vụ HTML bên dưới đồ thị MCP (`#sigList`, renderSigList...)
   trùng với cột "AI tạo" trong đồ thị (panel 4 thẻ) + màn hình từng tính năng
   — thừa, dài trang.
2. Bấm vòng tính năng hiện chỉ lọc danh sách — muốn mở màn hình phải bấm
   thêm thẻ nhiệm vụ, thừa 1 bước.

## Thiết kế
### 1. Bỏ hẳn danh sách HTML dưới đồ thị
- Xóa `<div id="sigList"></div>` trong thẻ `#signalBoard`.
- Xóa hàm renderSigList / sigEnsureGroup / sigEnsureRow + biến chỉ phục vụ
  nó (SIG_LIST_MAX, sigRowMap, sigGroupMap, sigEmptyEl) + hàm phụ chỉ nó
  dùng (sigFmtTime, sigStatusLabel).
- Xóa CSS chỉ của danh sách (.sig-group, .sig-row, .sig-row-main,
  .sig-row-title, .sig-row-meta, .sig-row .bar, .sig-row .bar > i).
  Class .bar/.tag dùng chung ở màn tính năng — GIỮ nguyên.
- renderSignalBoard không gọi renderSigList nữa.

### 2. Giữ lại panel trong đồ thị + lọc theo trạng thái (quyết định ghi rõ)
- Cột "AI tạo" trong SVG (mcpPanelTasks, tối đa 4 thẻ) là MỘT PHẦN của bảng,
  không phải "phần dưới" — GIỮ. Vì panel vẫn là một danh sách (4 thẻ) nên
  logic lọc theo trạng thái vẫn còn việc để làm: GIỮ sigFilteredTasks (bỏ
  nhánh SIG_FEAT_FILTER), mcpUpdatePill, SIG_FILTER/SIG_FILTERS.
- Đây là điểm lệch khỏi danh sách gỡ trong lệnh giao (ghi "bỏ mcpFilterPill,
  sigFilteredTasks"): giữ lại vì bỏ hết thì vòng trạng thái thành nút chết,
  mất hành vi "bấm vòng lọc" đã QA ở YC42. Nếu anh muốn bỏ cả lọc panel
  thì nói một câu, gỡ nốt trong 5 phút.
- Bỏ biến SIG_FEAT_FILTER và mọi chỗ dùng nó (mcpUpdateCounts,
  mcpUpdatePill, sigFilteredTasks, wireSignalBoard).

### 3. Đi dây lại click
- Vòng tính năng (.mcp-agent): bấm → mở thẳng màn hình tính năng đó
  (go(feature)). Không còn lọc theo tính năng.
- Vòng trạng thái (.mcp-status): bấm → lọc cột AI tạo theo trạng thái đó
  (bấm lại vòng đang chọn để về mặc định "Đang chạy"). Đây là hành vi tối
  giản nhất còn lại — không thêm UI mới, dùng đúng panel đã có.
- Vòng chỉ huy (hub) / pill ✕: về mặc định (SIG_FILTER = "running").
- Thẻ nhiệm vụ trong panel ([data-mcp-go]): bấm → mở màn hình tính năng
  (giữ như cũ).
- Bàn phím (Enter/Space) giữ nguyên qua keydown handler.

### 4. Chữ trong giao diện
- Hint bảng: "Nhiệm vụ thật trong app, cập nhật mỗi 15 giây. Chấm sáng
  chạy dọc các luồng khi có việc thật; bấm vòng tính năng để mở màn hình
  tính năng đó; bấm vòng trạng thái để xem các nhiệm vụ ở trạng thái đó
  trong cột AI tạo; bấm một nhiệm vụ để mở đúng màn hình tính năng đó."
- aria-label vòng tính năng: "<Tên> — N đang chạy. Bấm để mở màn hình <Tên>".
- aria-label vòng trạng thái: "<Tên> — N tác vụ. Bấm để xem trong cột AI tạo".
- mcpPanelMoreText: "…và N nhiệm vụ nữa — mở màn hình tính năng để xem hết"
  (cũ: "xem danh sách bên dưới" — danh sách đã bỏ).
- Pill aria-label: "Bỏ lọc cột AI tạo".
- Comment đầu khối board cập nhật theo hành vi mới.

### 5. Không đổi công thức đếm
- Công thức đếm MCP giữ nguyên YC42 (luna tính vào "Muse đang làm" /
  "Đang chạy") — câu hỏi nhãn "đang chạy" vẫn chờ anh trả lời, YC44 không
  đụng.
- Luna = Muse = cùng một người (anh chốt 19:52): bảng giữ nguyên bố cục
  hình ảnh (hub Thư Ký Mỹ Linh + vòng Muse), không tách/gộp vòng nào.

## QA (mục tiêu)
- Backend: không đổi (chỉ index.html) — kiểm node --check + wrangler dev
  boot OK.
- Frontend Chromium thật 390/768/1440: #sigList không còn trong DOM; không
  còn .sig-row; bấm vòng tính năng mở đúng màn hình; bấm vòng trạng thái lọc
  đúng panel (vd Hoàn tất → panel chỉ thẻ completed, pill hiện
  "Lọc: Hoàn thành", bấm pill về mặc định); bấm thẻ panel mở đúng màn hình;
  poll 15s vẫn chạy; ẩn tab dừng poll; không tràn ngang, không lỗi console.

## Trạng thái
- [x] Code local + QA xong 17/11/2026 — commit local (chỉ `index.html`; spec này không commit). Backend 17/17 PASS + frontend Chromium thật 390/768/1440 59/59 PASS (tổng 76/76). Báo cáo: ~/workspace/qa-app2/qa44-bo-danh-sach-duoi-bang/QA-REPORT.md.
- [ ] CHƯA PUSH — cần anh tạo PAT tạm trên Chrome (Luna push rồi thu hồi ngay).
- [ ] Sau push: redeploy rồi kiểm live lại 1 lần.

---

# Yêu cầu 45 — Bảng MCP ai cũng thấy + nhiều tác vụ cùng lúc phải xếp hàng chờ
Ngày: 17/11/2026. Anh Dy chốt 19:53 ("MCP này thì ai cũng có thể thấy nha, nếu nhiều tác vụ cùng 1 lúc thì phải sắp hàng chờ").

## Vấn đề
1. Bảng MCP hiện đếm theo phạm vi người xem: nhân viên chỉ thấy số của chính mình
   (GET /api/dashboard `byStatus` + GET /api/tasks đều lọc theo `user_id`). Anh chốt
   bảng là chung cho cả đội — mọi tài khoản đăng nhập đều thấy cùng một bảng.
2. Nhiệm vụ mới tạo vào thẳng `luna`/`running` không qua hàng chờ: nhiều việc tới cùng
   lúc thì tất cả cùng "Đang tạo". Trạng thái `waiting`/`scheduled` hiện gần như không
   bao giờ được dùng (backend không tạo ra). Cần luật xếp hàng: tối đa 1 nhiệm vụ
   Đang tạo cho mỗi AI phụ trách tại một thời điểm, còn lại chờ trong HÀNG CHỜ theo thứ
   tự tới trước làm trước (FIFO theo `created_at`).
   **SỬA LUẬT 20:42 17/11/2026 (anh Dy chốt: "nếu trùng AI thì xếp hàng chờ, khác
   thì cho chạy song song"):** luật gốc cổng theo tính năng đã đổi thành cổng theo AI
   phụ trách của nhiệm vụ (`payload.ai`). Hai nhiệm vụ cùng AI thì tối đa 1 chạy,
   còn lại xếp Hàng chờ; hai nhiệm vụ khác AI thì chạy song song. Bỏ luôn việc miễn
   riêng `anh`. Nhiệm vụ không có giá trị AI giữ cổng theo tính năng như cũ (an toàn).

## Thiết kế
### 1. Endpoint mới GET /api/board — bảng chung, không lọc theo người xem
- Xác thực: session đăng nhập bất kỳ vai trò (admin + nhân viên). Không cần secret Luna.
- Trả: `{ok, byStatus, featCounts, subCounts, tasks}` — toàn app, KHÔNG lọc `user_id`.
  - `byStatus`: đếm toàn app theo 7 trạng thái (TASK_STATUSES).
  - `featCounts`: số running+luna theo từng tính năng (GROUP BY).
  - `subCounts`: {content, image} trong số running+luna (content = feature `truyen`
    HOẶC title bắt đầu "Viết bài SEO" HOẶC payload chứa "Chủ đề:") — cùng luật
    `mcpIsArticle` của frontend.
  - `tasks`: tối đa 500, mới nhất trước, CHỈ các trường bảng cần: `id, title, feature,
    status, progress, user_name, created_at, lines` (mảng payload.lines), `ai`
    (payload.ai). KHÔNG trả payload đầy đủ, `result_text/html/image/url/versions` —
    không có gì nhạy cảm lọt qua bảng.
- Ngoại lệ YC38 được giữ: nhân viên KHÔNG thấy dữ liệu Chăm sóc page trên bảng
  (counts + tasks đều loại feature `page`). Đây là ngoại lệ có chủ ý — page chỉ
  admin; anh muốn mở thì nói một câu.
- Frontend: `signalTick` lấy `/api/board` trước (`AppState.boardData`/`boardTasks`),
  bảng vẽ từ đó; `/api/tasks` (lọc theo người xem như cũ) vẫn dùng cho danh sách
  màn tính năng; `/api/dashboard` vẫn dùng cho các khối khác. Thêm 1 request/nhịp
  (15 giây) — ghi nhận: Dashboard 2 → 3 request/nhịp.
- Panel Hàng chờ hiển thị theo thứ tự FIFO (cũ nhất trước) để thấy việc nào tới lượt;
  các trạng thái khác giữ mới nhất trước như API trả.
- Hint bảng thêm câu: "Bảng tín hiệu chung cho cả đội — mọi người đều thấy."
  Banner phân quyền (staff/admin) thêm chú thích bảng là ngoại lệ.

### 2. Luật xếp hàng chờ — TỐI ĐA 1 Đang tạo / AI phụ trách (sửa luật 20:42 17/11/2026)
- Hằng số duy nhất một chỗ: `QUEUE_MAX_ACTIVE = 1` trong `functions/_lib/queue.js`
  — anh đổi số này là đổi luật.
- Khóa cổng = AI phụ trách của nhiệm vụ (`payload.ai` — vd "Thư Ký Mỹ Linh",
  "Gemini", "Pollinations"): cùng AI thì tối đa 1 Đang tạo, khác AI chạy song song.
  Nhiệm vụ không có giá trị AI (payload.ai rỗng/thiếu — dữ liệu cũ, việc mô phỏng
  frontend) giữ cổng theo tính năng như cũ. `anh` KHÔNG còn được miễn: việc ảnh
  dùng AI khác với việc của Luna nên tự chạy song song; hai việc ảnh cùng AI thì
  xếp hàng như luật chung.
- "Đang tạo" (chiếm suất) = status `running` hoặc `luna`. `review` đã giao xong
  (chờ duyệt) thì NHẢ suất.
- Tạo mới (POST /api/tasks + POST /api/luna/muse-work start): muốn vào trạng thái
  `luna`/`running` nhưng suất đã có người → tạo ở `waiting` (HÀNG CHỜ). Brief
  Telegram vẫn gửi lúc tạo như cũ (Luna chỉ làm việc trong /api/luna/pending —
  pending chỉ liệt kê `luna` nên việc đang chờ chưa tới tay Luna; Luna chờ tới lượt).
- Đẩy lên (`promoteNext`, trong queue.js): khi có suất trống, nhiệm vụ `waiting` cũ
  nhất của CÙNG AI đó (ORDER BY created_at ASC, id ASC; nhiệm vụ không có AI thì
  cùng tính năng) lên trạng thái muốn vào của nó (`luna` nếu là việc Luna — designweb,
  web/page có payload.ai chứa "Mỹ Linh", hoặc nguồn Muse; ngược lại `running`).
  UPDATE có điều kiện số suất còn trống nên 2 lần đẩy cùng lúc không vượt quá 1 suất.
- Sửa kèm khi đổi luật (phát hiện lúc QA sửa luật 17/11/2026 — nếu không sửa thì
  luật xếp hàng chỉ đúng trên giấy, việc chờ vẫn chạy lén):
  (a) Job ảnh Pollinations (`pollinations-image.js`): trước đây job chạy ngay lúc
  tạo nhiệm vụ `anh` bất kể trạng thái — việc ảnh đang chờ vẫn gọi Pollinations và
  hoàn tất thẳng, phá luật xếp hàng. Nay job CHỜ tới lượt mới gọi Pollinations
  (poll trạng thái mỗi 3 giây, tối đa 10 phút; quá hạn vẫn tạo để khỏi mất việc);
  khi tạo xong chỉ hoàn tất nếu nhiệm vụ còn ở Đang tạo, không thì lưu ảnh + đánh
  dấu `payload.pollinations.ready`, giữ nguyên trạng thái — `promoteNext` hoàn tất
  luôn khi đẩy việc ảnh đã có ảnh sẵn lên.
  (b) Frontend (`index.html`): `onAssign` trước đây chạy mô phỏng cho mọi nhiệm vụ
  không phải Luna/`anh` — nhiệm vụ chờ cũng mô phỏng rồi hoàn tất thẳng. Nay nhiệm
  vụ `waiting` chỉ hiện toast "Đã xếp hàng chờ", KHÔNG chạy mô phỏng; mỗi nhịp
  `signalTick` resume các nhiệm vụ vừa được đẩy lên Đang tạo (mô phỏng có chống
  chạy trùng qua `simStarted`).
  (c) Job ảnh xong phải đẩy việc chờ lên: `runPollinationsImageTask` chạy nền nên
  trước đây xong việc không gọi `promoteNext` (không sao khi `anh` được miễn) —
  nay việc ảnh xong/lỗi đều gọi `promoteNext(env, 'anh', payload)` để việc chờ
  cùng AI lên làm tiếp.
- Điểm gọi đẩy lên (chỉ khi suất vừa NHẢ, không gọi lung tung):
  - delivery.js (luna→review), muse-work.js finish (luna→review).
  - PATCH /api/tasks/:id khi đổi từ trạng thái chiếm suất sang trạng thái không chiếm
    suất (kể cả mô phỏng frontend finishTask running→completed).
  - DELETE /api/tasks/:id khi nhiệm vụ bị xóa đang chiếm suất.
  - revision.js (review/completed→luna) LẤY suất: suất trống thì về `luna` như cũ;
    suất bận thì về `waiting` (xếp hàng, đẩy lên sau) + thông báo ghi rõ.
  - approve.js (review→completed) không cần đẩy (review không chiếm suất).
  - Lỗi đẩy lên không làm hỏng request chính (try/catch, best-effort).
- Đua tạo cùng lúc (2 request cùng thấy suất trống): chấp nhận được ở app nội bộ ít
  người — lần đẩy lên sau vẫn chỉ đẩy khi suất trống, và việc trùng suất (nếu xảy ra)
  sẽ tự hết khi một trong hai xong. Không dùng transaction (D1 Console không nhận BEGIN).
- Quy tắc cho Luna (ghi vào CONNECTOR.md + spec): Luna chỉ start muse-work khi
  không còn nhiệm vụ luna/running nào của CÙNG AI phụ trách (Thư Ký Mỹ Linh — Luna
  chính là AI đó); nếu lỡ start khi AI đang bận thì nhiệm vụ vào Hàng chờ, finish sẽ
  409 cho tới khi được đẩy lên (finish vẫn yêu cầu `luna`/`review` như YC43, không tự
  đẩy). Việc của AI khác đang chạy không chặn Luna.
- Không cần migration mới (dùng cột `status` sẵn có).

## QA (mục tiêu)
- Backend mock: tạo ồ ạt 5 nhiệm vụ cùng AI → chỉ 1 vào Đang tạo
  (luna/running), 4 còn lại ở Hàng chờ đúng thứ tự tạo; 2 nhiệm vụ khác AI → cả 2
  cùng chạy; 2 việc ảnh cùng AI → 1 chạy + 1 chờ; xong việc đầu
  (delivery/finish/PATCH completed) → việc tiếp theo lên Đang tạo; revision khi suất
  bận → waiting; revision khi suất trống → luna; nhiệm vụ không có AI vẫn cổng theo
  tính năng; /api/board: chưa đăng nhập → 401; nhân viên thấy board toàn app trừ page; admin thấy
  đủ; board không trả result_text/payload đầy đủ.
- Frontend Chromium thật 390/768/1440 (cả admin + nhân viên): nhân viên đăng nhập vẫn
  thấy bảng với số toàn app (khớp admin trừ page); tạo ồ ạt 5 nhiệm vụ web → bảng hiện
  Hàng chờ 4, Đang tạo 1; xong việc đầu → Hàng chờ 3, việc tiếp theo lên Đang tạo;
  không tràn ngang, không lỗi console.

## Trạng thái
- [x] Code local + QA xong 17/11/2026 — commit local (spec này không commit). Backend 68/68 PASS + frontend Chromium thật 390/768/1440 (admin + nhân viên) 67/67 PASS (tổng 135/135). Báo cáo: ~/workspace/qa-app2/qa45-bang-public-xep-hang-cho/QA-REPORT.md.
- [x] Sửa luật 20:42 17/11/2026 (cổng theo AI thay vì theo tính năng) — code local + QA xong, commit local riêng (spec này không commit). Backend 56/56 PASS + frontend Chromium thật 390/768/1440 45/45 PASS (tổng 101/101). Báo cáo: ~/workspace/qa-app2/qa45b-cong-xep-hang-theo-ai/QA-REPORT.md. Sửa kèm: job ảnh chờ tới lượt + không mô phỏng việc chờ + job ảnh xong đẩy việc chờ lên.
- [ ] CHƯA PUSH — cần anh tạo PAT tạm trên Chrome (Luna push rồi thu hồi ngay).
- [ ] Sau push: redeploy rồi kiểm live lại 1 lần (KHÔNG cần migration — YC45 không thêm bảng/cột).

# Yêu cầu 46 — Tiêu đề mặc định lấy theo tên tính năng + chuẩn hoá tiêu đề cũ ở tầng hiển thị

## Vấn đề (anh Dy chốt 20:40 17/11/2026, kèm ảnh chụp)
- Nhiệm vụ tạo không nhập tiêu đề thì app đặt tiêu đề chung chung nên nhiều dòng
  trùng nhau y hệt (vd 3 nhiệm vụ "Việc chăm sóc web mới"). Anh chốt: lấy theo
  tính năng thôi — vd Chăm sóc web, Chăm sóc page, Design Web...

## Mục tiêu
- Tạo nhiệm vụ không có chủ đề/tiêu đề riêng → tiêu đề = đúng tên hiển thị của
  tính năng (APP_CONFIG.features[key].name): web → "Chăm sóc web", page →
  "Chăm sóc page", kenh → "Xây dựng kênh", truyen → "Viết truyện", anh →
  "Thiết kế hình ảnh", designweb → "Design Web".
- Nhiệm vụ CŨ đã lưu trong D1 với tiêu đề chung chung cũ → KHÔNG viết lại dữ
  liệu, chuẩn hoá ở TẦNG HIỂN THỊ: chỗ nào vẽ tiêu đề mà khớp đúng mẫu chung
  chung cũ của chính tính năng đó thì hiện tên tính năng thay thế.

## Thiết kế
- `collect()` trong index.html (chỗ duy nhất đặt tiêu đề mặc định khi tạo nhiệm
  vụ; backend POST /api/tasks bắt buộc title nên không có default phía server):
  - web: có chủ đề → "Viết bài SEO “chủ đề”" như cũ; không chủ đề → "Chăm sóc web"
    (cũ: "Việc chăm sóc web mới").
  - page: có chủ đề → chủ đề như cũ; không chủ đề → "Chăm sóc page" (cũ: loại nội
    dung đã chọn, vd "Bài kiến thức", rồi "Bài đăng page mới" — bỏ cả hai fallback
    này; loại nội dung vẫn giữ trong meta/lines).
  - kenh: có chủ đề → chủ đề như cũ; không chủ đề → "Xây dựng kênh" (cũ: "Video mới").
  - truyen: không đổi (không có fallback chung chung — truyện mới bắt buộc tên,
    viết tiếp bắt buộc chọn truyện).
  - anh: có tên ảnh → tên ảnh như cũ; không tên → "Thiết kế hình ảnh" (cũ:
    "<loại ảnh> — <dự án>" hoặc "<loại ảnh> — dự án mới"; loại ảnh + dự án vẫn
    giữ trong meta/lines).
  - designweb: có khách hàng → tên dự án đã chọn nguyên văn (vd "Trang chủ ZA
    Project", "Landing page Dư Dư Beauty Spa") — KHÔNG ghép thêm "Trang chủ "
    như code cũ (option đã mang sẵn tiền tố nên code cũ ra "Trang chủ Trang chủ
    ZA Project", phát hiện khi QA bằng mắt 17/11); chọn "+ Thêm mới..." thì lấy
    tên đã nhập ở ô np-name-design; không khách hàng → "Design Web" (cũ:
    "Trang chủ khách hàng mới").
- Chuẩn hoá hiển thị — helper `window.displayTaskTitle(t)` (index.html, block 1,
  dùng chung cả 3 block script): trả tên tính năng khi tiêu đề rỗng hoặc khớp đúng
  mẫu chung chung cũ của chính tính năng đó; còn lại giữ nguyên tiêu đề riêng.
  Các mẫu cũ được chuẩn hoá (lấy đúng từ code cũ, không bịa thêm):
  - web: "Việc chăm sóc web mới".
  - page: "Bài đăng page mới".
  - kenh: "Video mới".
  - anh: mọi tiêu đề dạng "<…> — dự án mới" (vd "Thumbnail YouTube — dự án mới",
    "Hình ảnh — dự án mới"); tiêu đề "<loại> — <dự án thật>" KHÔNG chuẩn hoá
    (đó là tiêu đề riêng, có thông tin thật).
  - designweb: "Trang chủ khách hàng mới".
  - truyen: không có mẫu cũ (code cũ không có fallback chung chung).
- Dùng `displayTaskTitle` ở mọi chỗ vẽ tiêu đề nhiệm vụ: thẻ panel trên bảng MCP
  (`mcpPanelCard`), danh sách màn tính năng (`.t-name`), feed "Hoạt động gần đây"
  trên Dashboard, meta thông báo (chuông), tiêu đề overlay kết quả, hộp xác nhận
  xoá, toast hoàn thành/lỗi. Không dùng cho tên file tải về (`slug(task.title)`)
  và alt ảnh (không phải tiêu đề hiển thị).
- KHÔNG đổi công thức đếm MCP (`mcpIsArticle` vẫn soi tiền tố "Viết bài SEO" và
  dòng "Chủ đề:" như cũ — nhiệm vụ web không chủ đề trước đây đã vào vòng Tạo ảnh
  thì nay vẫn vậy). KHÔNG đụng YC44/YC45. Không cần migration (không sửa D1).

## QA (mục tiêu)
- Frontend Chromium thật 390/768/1440: tạo nhiệm vụ không nhập tiêu đề ở từng
  tính năng (web/page/kenh/anh/designweb) → tiêu đề hiện đúng tên tính năng;
  3 nhiệm vụ cũ "Việc chăm sóc web mới" (seed) hiển thị thành "Chăm sóc web"
  (thẻ panel + danh sách màn tính năng + feed); nhiệm vụ có tiêu đề riêng
  ("Viết bài SEO …", "Thumbnail YouTube — BlueMax") không đổi; không lỗi console,
  không tràn ngang.
- Backend: không đụng (POST /api/tasks vẫn bắt buộc title; không default phía
  server) nên không QA backend riêng.

## Trạng thái
- [x] Code local + QA xong 17/11/2026 — commit local (spec này không commit). Frontend Chromium thật 390/768/1440: 61/61 PASS. Backend không đụng nên không QA backend riêng. Báo cáo: ~/workspace/qa-app2/qa46-tieu-de-theo-tinh-nang/QA-REPORT.md. Lỗi tìm ra khi kiểm bằng mắt: designweb ghép thêm "Trang chủ " trước option đã có sẵn tiền tố ("Trang chủ Trang chủ ZA Project") — đã sửa dùng nguyên văn tên dự án.
- [ ] CHƯA PUSH — gộp chung với YC44/YC45, cần anh tạo PAT tạm trên Chrome (Luna push rồi thu hồi ngay).
