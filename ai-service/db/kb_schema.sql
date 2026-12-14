-- AccredCUI knowledge base schema (Module 3), revision 2. NOT applied to any database.
-- Lives in its own "kb" schema so it never touches Prisma-managed tables in "public".
-- Apply only after approval: python main.py db-schema --yes

CREATE EXTENSION IF NOT EXISTS vector;
CREATE SCHEMA IF NOT EXISTS kb;

CREATE TABLE IF NOT EXISTS kb.source_documents (
  document_id       varchar(12) PRIMARY KEY,
  sha256            char(64)    NOT NULL UNIQUE,
  course_code       varchar(10) NOT NULL,
  course_title      text,
  cdf_version       varchar(10),
  extraction_status varchar(10) NOT NULL CHECK (extraction_status IN ('success', 'partial')),
  parser_version    varchar(10) NOT NULL,
  page_count        int         NOT NULL CHECK (page_count > 0),
  record            jsonb       NOT NULL,
  record_hash       char(64)    NOT NULL,
  approval_status   varchar(12) NOT NULL DEFAULT 'unreviewed' CHECK (approval_status IN ('unreviewed', 'approved', 'superseded')),
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS source_documents_course_idx ON kb.source_documents (course_code);

CREATE TABLE IF NOT EXISTS kb.document_occurrences (
  document_id       varchar(12) NOT NULL REFERENCES kb.source_documents ON DELETE CASCADE,
  file_path         text        NOT NULL,
  program           varchar(10) NOT NULL,
  version_from_name varchar(10),
  PRIMARY KEY (document_id, file_path)
);
CREATE INDEX IF NOT EXISTS document_occurrences_program_idx ON kb.document_occurrences (program);

CREATE TABLE IF NOT EXISTS kb.chunks (
  chunk_id      varchar(64) PRIMARY KEY,
  content_hash  char(64)    NOT NULL UNIQUE,
  course_code   varchar(10) NOT NULL,
  course_title  text,
  section_type  varchar(20) NOT NULL CHECK (section_type IN ('course_information', 'prerequisites', 'objectives', 'contents', 'unit', 'clo', 'assessment', 'references')),
  section_key   varchar(40) NOT NULL,
  content       text        NOT NULL CHECK (length(content) > 0),
  data          jsonb       NOT NULL DEFAULT '{}',
  programs      text[]      NOT NULL CHECK (cardinality(programs) > 0),
  cdf_versions  text[]      NOT NULL DEFAULT '{}',
  variant_count int         NOT NULL DEFAULT 1 CHECK (variant_count > 0),
  quality_flags jsonb       NOT NULL DEFAULT '[]',
  char_count    int         NOT NULL CHECK (char_count > 0),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS chunks_course_section_idx ON kb.chunks (course_code, section_type);
CREATE INDEX IF NOT EXISTS chunks_programs_idx ON kb.chunks USING gin (programs);

CREATE TABLE IF NOT EXISTS kb.chunk_sources (
  chunk_id    varchar(64) NOT NULL REFERENCES kb.chunks ON DELETE CASCADE,
  document_id varchar(12) NOT NULL REFERENCES kb.source_documents ON DELETE CASCADE,
  pages       int[]       NOT NULL CHECK (cardinality(pages) > 0),
  PRIMARY KEY (chunk_id, document_id)
);
CREATE INDEX IF NOT EXISTS chunk_sources_document_idx ON kb.chunk_sources (document_id);

CREATE TABLE IF NOT EXISTS kb.prerequisites (
  id                     serial      PRIMARY KEY,
  document_id            varchar(12) NOT NULL REFERENCES kb.source_documents ON DELETE CASCADE,
  course_code            varchar(10) NOT NULL,
  prerequisite_code      varchar(10),
  prerequisite_key       text        NOT NULL,   -- prerequisite_code, or the raw text when no code is recognisable
  prerequisite_title_raw text,
  raw                    text        NOT NULL,
  resolved               boolean     NOT NULL,
  title_matches          boolean,
  UNIQUE (document_id, course_code, prerequisite_key)
);
CREATE INDEX IF NOT EXISTS prerequisites_course_idx ON kb.prerequisites (course_code);
CREATE INDEX IF NOT EXISTS prerequisites_target_idx ON kb.prerequisites (prerequisite_code);

CREATE TABLE IF NOT EXISTS kb.embedding_models (
  model_name     varchar(100) NOT NULL,
  model_revision varchar(64)  NOT NULL,   -- Hugging Face commit hash of the snapshot used
  dimension      int          NOT NULL CHECK (dimension > 0),
  max_seq_length int          NOT NULL CHECK (max_seq_length > 0),
  normalized     boolean      NOT NULL,
  created_at     timestamptz  NOT NULL DEFAULT now(),
  PRIMARY KEY (model_name, model_revision)
);

CREATE TABLE IF NOT EXISTS kb.chunk_embeddings (
  content_hash   char(64)     NOT NULL REFERENCES kb.chunks (content_hash) ON DELETE CASCADE,
  model_name     varchar(100) NOT NULL,
  model_revision varchar(64)  NOT NULL,
  segment_index  int          NOT NULL CHECK (segment_index >= 0),
  segment_count  int          NOT NULL CHECK (segment_count > 0),
  segment_text   text         NOT NULL,
  token_count    int          NOT NULL CHECK (token_count > 0),
  embedding      vector(384)  NOT NULL,
  embedded_at    timestamptz  NOT NULL,
  imported_at    timestamptz  NOT NULL DEFAULT now(),
  PRIMARY KEY (content_hash, model_name, model_revision, segment_index),
  FOREIGN KEY (model_name, model_revision) REFERENCES kb.embedding_models,
  CHECK (segment_index < segment_count)
);
-- Added in the retrieval phase:
-- CREATE INDEX chunk_embeddings_hnsw_idx ON kb.chunk_embeddings USING hnsw (embedding vector_cosine_ops);

CREATE TABLE IF NOT EXISTS kb.import_runs (
  id          serial      PRIMARY KEY,
  started_at  timestamptz NOT NULL,
  finished_at timestamptz NOT NULL DEFAULT now(),
  counts      jsonb       NOT NULL
);
