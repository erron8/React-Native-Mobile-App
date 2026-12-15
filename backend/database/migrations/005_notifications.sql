CREATE TABLE IF NOT EXISTS notifications (
  id VARCHAR(64) NOT NULL,
  recipient_id VARCHAR(64) NOT NULL,
  actor_id VARCHAR(64) NULL,
  type ENUM('like', 'save', 'creator_milestone') NOT NULL,
  pin_id VARCHAR(64) NULL,
  reward_id VARCHAR(64) NULL,
  read_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_notifications_reward (reward_id),
  KEY idx_notifications_recipient_created (recipient_id, created_at, id),
  KEY idx_notifications_recipient_read (recipient_id, read_at),
  CONSTRAINT fk_notifications_recipient FOREIGN KEY (recipient_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_notifications_actor FOREIGN KEY (actor_id) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_notifications_pin FOREIGN KEY (pin_id) REFERENCES pins (id) ON DELETE SET NULL,
  CONSTRAINT fk_notifications_reward FOREIGN KEY (reward_id) REFERENCES creator_rewards (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
