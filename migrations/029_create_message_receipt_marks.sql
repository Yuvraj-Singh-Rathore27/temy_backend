-- migrate:up
-- When each group member's delivered/read point moved. One row per move, not per message:
-- a member read message M at the first mark of theirs that reaches M.
CREATE TABLE message_receipt_marks (
  id               BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  conversation_id  BIGINT UNSIGNED NOT NULL,
  user_id          BIGINT UNSIGNED NOT NULL,
  kind             ENUM('delivered', 'read') NOT NULL,
  up_to_message_id BIGINT UNSIGNED NOT NULL,
  created_at       DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_receipt_marks_lookup (conversation_id, user_id, kind, up_to_message_id),
  KEY idx_receipt_marks_user (user_id),
  CONSTRAINT fk_receipt_marks_conversation FOREIGN KEY (conversation_id) REFERENCES conversations (id) ON DELETE CASCADE,
  CONSTRAINT fk_receipt_marks_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- migrate:down
DROP TABLE message_receipt_marks;
