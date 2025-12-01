-- sample.sql - Supported file types configuration demo
--
-- This SQL script creates two tables:
--   file_category  - stores categories (image / video / audio / document / code)
--   file_extension - stores extensions belonging to each category
--
-- You can run this in SQLite / MySQL / PostgreSQL with small adjustments if needed.

-- Drop tables if they already exist (for convenience, adjust for your DB engine)
DROP TABLE IF EXISTS file_extension;
DROP TABLE IF EXISTS file_category;

-- Categories table
CREATE TABLE file_category (
  id          INTEGER PRIMARY KEY,
  key         VARCHAR(32) NOT NULL UNIQUE,
  label       VARCHAR(128) NOT NULL
);

-- Extensions table
CREATE TABLE file_extension (
  id            INTEGER PRIMARY KEY,
  category_id   INTEGER NOT NULL,
  extension     VARCHAR(32) NOT NULL,
  CONSTRAINT fk_category
    FOREIGN KEY (category_id)
    REFERENCES file_category(id)
);

-- Insert categories
INSERT INTO file_category (id, key, label) VALUES
  (1, 'image',    '图片 (Image)'),
  (2, 'video',    '视频 (Video)'),
  (3, 'audio',    '音频 (Audio)'),
  (4, 'document', '文档 (Document)'),
  (5, 'code',     '代码 / 配置 (Code / Config)');

-- Insert image extensions
INSERT INTO file_extension (category_id, extension) VALUES
  (1, 'jpg'),
  (1, 'jpeg'),
  (1, 'png'),
  (1, 'gif'),
  (1, 'webp'),
  (1, 'svg'),
  (1, 'bmp'),
  (1, 'ico'),
  (1, 'avif'),
  (1, 'tiff'),
  (1, 'heic'),
  (1, 'heif');

-- Insert video extensions
INSERT INTO file_extension (category_id, extension) VALUES
  (2, 'mp4'),
  (2, 'webm'),
  (2, 'ogg'),
  (2, 'mov'),
  (2, 'avi'),
  (2, 'mkv'),
  (2, 'flv'),
  (2, 'wmv'),
  (2, 'm4v'),
  (2, '3gp');

-- Insert audio extensions
INSERT INTO file_extension (category_id, extension) VALUES
  (3, 'mp3'),
  (3, 'wav'),
  (3, 'flac'),
  (3, 'aac'),
  (3, 'm4a'),
  (3, 'wma'),
  (3, 'opus'),
  (3, 'aiff');

-- Insert document extensions
INSERT INTO file_extension (category_id, extension) VALUES
  (4, 'pdf'),
  (4, 'txt'),
  (4, 'md'),
  (4, 'doc'),
  (4, 'docx'),
  (4, 'xls'),
  (4, 'xlsx'),
  (4, 'ppt'),
  (4, 'pptx'),
  (4, 'csv');

-- Insert code/config extensions
INSERT INTO file_extension (category_id, extension) VALUES
  (5, 'js'),
  (5, 'ts'),
  (5, 'jsx'),
  (5, 'tsx'),
  (5, 'css'),
  (5, 'scss'),
  (5, 'html'),
  (5, 'json'),
  (5, 'yaml'),
  (5, 'yml'),
  (5, 'py'),
  (5, 'java'),
  (5, 'go'),
  (5, 'c'),
  (5, 'cpp'),
  (5, 'php');

-- Example query: list all extensions with their category label
-- SELECT c.label AS category, e.extension
-- FROM file_extension e
-- JOIN file_category c ON e.category_id = c.id
-- ORDER BY c.id, e.extension;
