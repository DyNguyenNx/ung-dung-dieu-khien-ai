// GET /api/ai-options — Danh sách AI cho bộ chọn "AI phụ trách" ở 3 màn
// xây kênh (01/12/2026, refocus + quản lý AI).
// Đọc công khai, chỉ trả name/kind/screens — KHÔNG lộ secret.
// Bảng ai_options chưa có (migration 012 chưa áp) hoặc rỗng thì trả danh
// sách seed cứng để app vẫn chạy.
import { json } from '../../_lib/auth.js';

const FALLBACK_OPTIONS = [
  { id: 'seed-gemini', name: 'Gemini', kind: 'auto', screens: 'all' },
  { id: 'seed-wan-3', name: 'Wan 3.0', kind: 'auto', screens: 'all' },
  { id: 'seed-fal-ai', name: 'fal.ai', kind: 'auto', screens: 'all' },
  { id: 'seed-json2video', name: 'JSON2Video', kind: 'auto', screens: 'all' },
  { id: 'seed-elevenlabs', name: 'ElevenLabs', kind: 'auto', screens: 'all' },
  { id: 'seed-vbee', name: 'Vbee', kind: 'auto', screens: 'all' },
  { id: 'seed-groq', name: 'Groq', kind: 'auto', screens: 'all' },
  { id: 'seed-pollinations', name: 'Pollinations', kind: 'auto', screens: 'anh' },
  { id: 'seed-leonardo', name: 'Leonardo', kind: 'auto', screens: 'anh' },
  { id: 'seed-lightvisual', name: 'LightVisual', kind: 'auto', screens: 'anh' },
  { id: 'seed-grok', name: 'Grok', kind: 'auto', screens: 'anh' },
  { id: 'seed-my-linh', name: 'Thư Ký Mỹ Linh', kind: 'luna', screens: 'all' },
];

export async function onRequestGet(context) {
  try {
    const { results } = await context.env.DB.prepare(
      'SELECT id, name, kind, screens FROM ai_options ORDER BY sort_order ASC, name ASC',
    ).all();
    if (results && results.length) return json({ ok: true, options: results });
  } catch {
    // Bảng chưa có (migration 012 chưa áp) — dùng seed cứng bên dưới.
  }
  return json({ ok: true, options: FALLBACK_OPTIONS, fallback: true });
}
