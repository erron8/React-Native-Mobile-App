ALTER TABLE pin_images
  ADD COLUMN download_key VARCHAR(255) NULL AFTER display_key,
  ADD COLUMN revision VARCHAR(32) NOT NULL DEFAULT '1' AFTER tiny_data_uri;

ALTER TABLE users
  ADD COLUMN avatar_revision VARCHAR(32) NOT NULL DEFAULT '1' AFTER avatar_small_key,
  ADD COLUMN cover_revision VARCHAR(32) NOT NULL DEFAULT '1' AFTER cover_medium_key;
