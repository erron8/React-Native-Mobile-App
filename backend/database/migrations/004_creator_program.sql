CREATE TABLE IF NOT EXISTS creator_accounts (
  user_id VARCHAR(64) NOT NULL,
  enrolled_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  status ENUM('active', 'paused') NOT NULL DEFAULT 'active',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (user_id),
  CONSTRAINT fk_creator_accounts_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS pin_views (
  id VARCHAR(64) NOT NULL,
  pin_id VARCHAR(64) NOT NULL,
  viewer_id VARCHAR(64) NOT NULL,
  local_day DATE NOT NULL,
  qualified_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_pin_views_pin_viewer_day (pin_id, viewer_id, local_day),
  KEY idx_pin_views_pin_qualified (pin_id, qualified_at),
  CONSTRAINT fk_pin_views_pin FOREIGN KEY (pin_id) REFERENCES pins (id) ON DELETE CASCADE,
  CONSTRAINT fk_pin_views_viewer FOREIGN KEY (viewer_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS creator_rewards (
  id VARCHAR(64) NOT NULL,
  creator_id VARCHAR(64) NOT NULL,
  pin_id VARCHAR(64) NOT NULL,
  milestone_no INT UNSIGNED NOT NULL,
  rate_idr INT UNSIGNED NOT NULL,
  amount_idr INT UNSIGNED NOT NULL,
  awarded_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_creator_rewards_pin_milestone (pin_id, milestone_no),
  KEY idx_creator_rewards_creator_awarded (creator_id, awarded_at),
  CONSTRAINT fk_creator_rewards_creator FOREIGN KEY (creator_id) REFERENCES creator_accounts (user_id) ON DELETE RESTRICT,
  CONSTRAINT fk_creator_rewards_pin FOREIGN KEY (pin_id) REFERENCES pins (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
