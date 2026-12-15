CREATE TABLE IF NOT EXISTS categories (
  id VARCHAR(64) NOT NULL,
  name VARCHAR(64) NOT NULL,
  slug VARCHAR(64) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_categories_slug (slug)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tags (
  id VARCHAR(64) NOT NULL,
  normalized_name VARCHAR(32) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_tags_normalized_name (normalized_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS pins (
  id VARCHAR(64) NOT NULL,
  creator_id VARCHAR(64) NOT NULL,
  category_id VARCHAR(64) NOT NULL,
  title VARCHAR(120) NOT NULL,
  description TEXT NOT NULL,
  status ENUM('published', 'unpublished') NOT NULL DEFAULT 'published',
  published_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  deleted_at DATETIME(3) NULL,
  allow_download TINYINT(1) NOT NULL DEFAULT 0,
  reward_eligible TINYINT(1) NOT NULL DEFAULT 1,
  qualified_count INT UNSIGNED NOT NULL DEFAULT 0,
  submission_key VARCHAR(128) NULL,
  request_hash CHAR(64) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_pins_creator_submission (creator_id, submission_key),
  KEY idx_pins_feed (status, deleted_at, category_id, published_at, id),
  KEY idx_pins_creator (creator_id, deleted_at, published_at, id),
  CONSTRAINT fk_pins_creator FOREIGN KEY (creator_id) REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT fk_pins_category FOREIGN KEY (category_id) REFERENCES categories (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS pin_images (
  id VARCHAR(64) NOT NULL,
  pin_id VARCHAR(64) NOT NULL,
  display_key VARCHAR(255) NOT NULL,
  thumb_key VARCHAR(255) NOT NULL,
  width INT UNSIGNED NOT NULL,
  height INT UNSIGNED NOT NULL,
  position INT UNSIGNED NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_pin_images_pin_position (pin_id, position),
  CONSTRAINT fk_pin_images_pin FOREIGN KEY (pin_id) REFERENCES pins (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS pin_tags (
  pin_id VARCHAR(64) NOT NULL,
  tag_id VARCHAR(64) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (pin_id, tag_id),
  KEY idx_pin_tags_tag_pin (tag_id, pin_id),
  CONSTRAINT fk_pin_tags_pin FOREIGN KEY (pin_id) REFERENCES pins (id) ON DELETE CASCADE,
  CONSTRAINT fk_pin_tags_tag FOREIGN KEY (tag_id) REFERENCES tags (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
