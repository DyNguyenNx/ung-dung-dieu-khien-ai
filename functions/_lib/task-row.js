// Serialise một dòng tasks thành JSON trả cho client (dùng chung cho
// /api/tasks, /api/projects/:id, /api/tasks/:id/scenes...).
// Kèm các cột mới của migration 009: assignee_name, parent_task_id, due_at,
// review_note, review_evidence, review_rounds, review_scores.
import { taskExtras } from './auth.js';

export function parsePayload(row) {
  if (!row || !row.payload) return null;
  try {
    return JSON.parse(row.payload);
  } catch {
    return null;
  }
}
export function parseReviewScores(row) {
  if (!row || !row.review_scores) return null;
  try {
    const v = JSON.parse(row.review_scores);
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}
export function taskRow(t) {
  return {
    id: t.id,
    user_id: t.user_id,
    user_name: t.user_name,
    user_email: t.user_email,
    assignee_name: t.assignee_name || null,
    parent_task_id: t.parent_task_id || null,
    due_at: t.due_at || null,
    review_note: t.review_note || null,
    review_evidence: t.review_evidence || null,
    review_rounds: t.review_rounds || 0,
    review_scores: parseReviewScores(t),
    feature: t.feature,
    title: t.title,
    status: t.status,
    progress: t.progress,
    payload: t.payload ? JSON.parse(t.payload) : null,
    result_url: t.result_url,
    ...taskExtras(t),
    created_at: t.created_at,
    updated_at: t.updated_at,
  };
}
export async function loadTask(env, id) {
  return env.DB.prepare(
    'SELECT t.*, u.name AS user_name, u.email AS user_email FROM tasks t JOIN users u ON u.id = t.user_id WHERE t.id = ?',
  ).bind(id).first();
}
