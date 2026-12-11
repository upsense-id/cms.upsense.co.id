CREATE TABLE IF NOT EXISTS next_cms_sessions (
  token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  expires_at BIGINT NOT NULL,
  KEY next_cms_sessions_expires_at (expires_at),
  KEY next_cms_sessions_user_id (user_id),
  CONSTRAINT next_cms_sessions_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS next_cms_rate_limits (
  `key` CHAR(64) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  attempts INT NOT NULL,
  expires_at BIGINT NOT NULL,
  KEY next_cms_rate_limits_expires_at (expires_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS next_cms_media_redirects (
  path VARCHAR(1024) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  path_hash BINARY(32) GENERATED ALWAYS AS (UNHEX(SHA2(path, 256))) STORED,
  blob_url TEXT NOT NULL,
  checksum VARCHAR(64),
  UNIQUE KEY next_cms_media_redirects_path_hash (path_hash)
) ENGINE=InnoDB;
