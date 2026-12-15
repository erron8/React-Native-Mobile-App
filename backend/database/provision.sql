-- Folio V2 local MySQL 8 provisioning template
-- Run with a local MySQL administrator account after replacing the placeholder passwords.
-- Never commit real passwords into Git.

CREATE DATABASE IF NOT EXISTS folio_v2 CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE DATABASE IF NOT EXISTS folio_v2_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE DATABASE IF NOT EXISTS folio_v2_demo CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE USER IF NOT EXISTS 'folio_app'@'127.0.0.1' IDENTIFIED BY 'REPLACE_WITH_APP_PASSWORD';
CREATE USER IF NOT EXISTS 'folio_app'@'localhost' IDENTIFIED BY 'REPLACE_WITH_APP_PASSWORD';

CREATE USER IF NOT EXISTS 'folio_migrate'@'127.0.0.1' IDENTIFIED BY 'REPLACE_WITH_MIGRATE_PASSWORD';
CREATE USER IF NOT EXISTS 'folio_migrate'@'localhost' IDENTIFIED BY 'REPLACE_WITH_MIGRATE_PASSWORD';

GRANT SELECT, INSERT, UPDATE, DELETE ON folio_v2.* TO 'folio_app'@'127.0.0.1', 'folio_app'@'localhost';
GRANT SELECT, INSERT, UPDATE, DELETE ON folio_v2_test.* TO 'folio_app'@'127.0.0.1', 'folio_app'@'localhost';
GRANT SELECT, INSERT, UPDATE, DELETE ON folio_v2_demo.* TO 'folio_app'@'127.0.0.1', 'folio_app'@'localhost';

GRANT ALL PRIVILEGES ON folio_v2.* TO 'folio_migrate'@'127.0.0.1', 'folio_migrate'@'localhost';
GRANT ALL PRIVILEGES ON folio_v2_test.* TO 'folio_migrate'@'127.0.0.1', 'folio_migrate'@'localhost';
GRANT ALL PRIVILEGES ON folio_v2_demo.* TO 'folio_migrate'@'127.0.0.1', 'folio_migrate'@'localhost';

FLUSH PRIVILEGES;
