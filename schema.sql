CREATE TABLE IF NOT EXISTS papers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  subject TEXT NOT NULL,
  year INTEGER NOT NULL,
  state TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(subject, year, state)
);

CREATE TABLE IF NOT EXISTS questions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  paper_id INTEGER NOT NULL,
  q_num INTEGER NOT NULL,
  file_id TEXT NOT NULL,
  correct_option INTEGER NOT NULL,
  explanation TEXT NOT NULL DEFAULT '',
  FOREIGN KEY (paper_id) REFERENCES papers(id) ON DELETE CASCADE,
  UNIQUE(paper_id, q_num)
);

CREATE TABLE IF NOT EXISTS admin_uploads (
  user_id INTEGER PRIMARY KEY,
  subject TEXT NOT NULL,
  year INTEGER NOT NULL,
  state TEXT NOT NULL,
  question_pdf_file_id TEXT,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_papers_lookup ON papers(status, subject, year, state);
CREATE INDEX IF NOT EXISTS idx_questions_paper ON questions(paper_id, q_num);
