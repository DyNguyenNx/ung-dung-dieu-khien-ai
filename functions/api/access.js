// GET /api/access — Link mời vào văn phòng chung (Word v3, chốt 17:17).
// Trả token mời hiện tại; nếu chưa có thì tự tạo và lưu vào app_settings.
// Không yêu cầu đăng nhập (ai có link đều vào được).
import { json } from '../_lib/auth.js';
import { getInviteToken } from '../_lib/invite.js';

export async function onRequestGet(context) {
  const token = await getInviteToken(context.env);
  return json({ ok: true, invite_token: token, revoked: false });
}
