-- Migration 016: thả cảm xúc (reaction) lên tin nhắn trong khung chat
-- (01/12/2026, anh chốt "cho thả tim hay like tin nhắn trên chat app,
-- có thêm phần thả icon càng tốt").
-- 1 icon / 1 người / 1 tin (khóa chính message_id + reactor): bấm icon
-- khác thì đổi, bấm lại icon đã thả thì gỡ.
CREATE TABLE IF NOT EXISTS chat_reactions (
  message_id TEXT NOT NULL,
  reactor TEXT NOT NULL,
  emoji TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (message_id, reactor)
);
CREATE INDEX IF NOT EXISTS idx_chat_reactions_message ON chat_reactions(message_id);
