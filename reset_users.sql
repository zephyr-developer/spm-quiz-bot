-- Clear ALL existing user history for internal testing launch
-- Keeps `papers`, `questions`, and `admin_uploads` 100% intact!
DELETE FROM active_polls;
DELETE FROM quiz_sessions;
DELETE FROM user_answers;
DELETE FROM user_paper_scores;
DELETE FROM auth_states;
DELETE FROM users;