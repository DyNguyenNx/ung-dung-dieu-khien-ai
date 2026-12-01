-- Migration 014 — Trả lời tin nhắn trong khung chat (01/12/2026,
-- anh Dy chốt: trả lời theo tin như nút trả lời trên side chat).
-- Thêm cột reply_to vào chat_messages: id của tin nhắn được trả lời
-- (cùng phòng); NULL nếu tin không trả lời tin nào.
-- Chỉ viết file — áp qua Dashboard Console (preview + production).

ALTER TABLE chat_messages ADD COLUMN reply_to TEXT;
