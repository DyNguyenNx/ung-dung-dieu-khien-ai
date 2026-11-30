// Helpers dùng chung cho mã kết nối Muse (30/11/2026, theo phác thảo Word
// "Bước kết nối Muse" đã duyệt).
// - Mã dạng TÊN-XXXX: tên bỏ dấu tiếng Việt, viết hoa, nối bằng gạch nối +
//   4 ký tự ngẫu nhiên (loại O/0/I/1 để không nhầm khi đọc/nhập).
// - So sánh mã không phân biệt dấu gạch nối, khoảng trắng và hoa/thường —
//   vì ô nhập ở app tự thêm gạch nối mỗi 4 ký tự (vd gõ "vuphan7k2q" thành
//   "VUPH-AN7K-2Q") trong khi mã lưu dạng theo tên (vd "VU-PHAN-7K2Q").

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // loại O/0/I/1

export function normalizeCode(code) {
  return String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function slugWord(word) {
  return String(word || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function genMuseCode(staffName) {
  const words = String(staffName || '').trim().split(/\s+/).map(slugWord).filter(Boolean);
  const prefix = words.join('-').slice(0, 24) || 'MUSE';
  const rnd = crypto.getRandomValues(new Uint8Array(4));
  let suffix = '';
  for (let i = 0; i < 4; i++) suffix += CODE_ALPHABET[rnd[i] % CODE_ALPHABET.length];
  return prefix + '-' + suffix;
}

// Mốc thời gian lưu INTEGER mili-giây epoch — trả ra ISO cho client.
function toIso(ms) {
  return ms ? new Date(ms).toISOString() : null;
}

export function museLinkRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    code: row.code,
    staff_name: row.staff_name,
    status: row.status,
    connected_at: toIso(row.connected_at),
    last_seen_at: toIso(row.last_seen_at),
    created_at: toIso(row.created_at),
    created_by: row.created_by || '',
  };
}

export async function findLinkByCode(env, code) {
  const norm = normalizeCode(code);
  if (!norm) return null;
  const row = await env.DB.prepare(
    "SELECT * FROM muse_links WHERE REPLACE(REPLACE(code, '-', ''), ' ', '') = ?",
  ).bind(norm).first();
  return row || null;
}
