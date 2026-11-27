// Invite link văn phòng chung + app_settings (Word v3, chốt 17:17 ngày 25/11).
// Ai có link đều vào được; link lộ thì thu hồi — token cũ hết hiệu lực ngay.
// Token lưu trong bảng app_settings (key='invite_token'), tự tạo khi chưa có.
import { uuid } from './auth.js';

export async function getSetting(env, key) {
  const row = await env.DB.prepare('SELECT value FROM app_settings WHERE key = ?').bind(key).first();
  return row ? row.value : null;
}
export async function setSetting(env, key, value) {
  await env.DB.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)')
    .bind(key, String(value)).run();
}
export async function getInviteToken(env) {
  let token = await getSetting(env, 'invite_token');
  if (!token) {
    token = uuid();
    await setSetting(env, 'invite_token', token);
  }
  return token;
}
export async function rotateInviteToken(env) {
  const token = uuid();
  await setSetting(env, 'invite_token', token);
  return token;
}
