// GET /api/access/verify?token=X — Kiểm tra link mời còn hiệu lực không.
// Khớp token hiện tại → {ok, valid:true}. Token khác token hiện tại (đã bị
// thu hồi) → {ok, valid:false, reason:'revoked'}. Không truyền token →
// {ok, valid:true, mode:'open'} (tiện chạy thử local).
import { json } from '../../_lib/auth.js';
import { getInviteToken } from '../../_lib/invite.js';

export async function onRequestGet(context) {
  const url = new URL(context.request.url);
  const token = url.searchParams.get('token');
  if (!token) return json({ ok: true, valid: true, mode: 'open' });
  const current = await getInviteToken(context.env);
  if (token === current) return json({ ok: true, valid: true });
  return json({ ok: true, valid: false, reason: 'revoked' });
}
