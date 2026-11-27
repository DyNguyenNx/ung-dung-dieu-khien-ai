// POST /api/access/revoke — Thu hồi link mời cũ (Word v3, chốt 17:17).
// Yêu cầu cookie admin PIN (phòng riêng admin). Tạo token mới → token cũ
// lập tức hết hiệu lực. Trả {ok, invite_token} (token mới).
import { json, requirePin } from '../../_lib/auth.js';
import { rotateInviteToken } from '../../_lib/invite.js';

export async function onRequestPost(context) {
  const { ok, response } = await requirePin(context.env, context.request);
  if (!ok) return response;
  const token = await rotateInviteToken(context.env);
  return json({ ok: true, invite_token: token });
}
