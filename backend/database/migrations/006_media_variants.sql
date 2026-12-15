ALTER TABLE pin_images
  ADD COLUMN tiny_key VARCHAR(255) NULL AFTER thumb_key,
  ADD COLUMN small_key VARCHAR(255) NULL AFTER tiny_key,
  ADD COLUMN medium_key VARCHAR(255) NULL AFTER small_key,
  ADD COLUMN tiny_data_uri TEXT NULL AFTER height;

ALTER TABLE users
  ADD COLUMN avatar_small_key VARCHAR(255) NULL AFTER avatar_key,
  ADD COLUMN cover_medium_key VARCHAR(255) NULL AFTER cover_key;
