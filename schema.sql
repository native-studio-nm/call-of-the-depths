CREATE TABLE IF NOT EXISTS feedback (
 receipt TEXT PRIMARY KEY,
 downloaded_at INTEGER NOT NULL,
 posted_at INTEGER,
 updated_at INTEGER,
 stars INTEGER CHECK(stars BETWEEN 1 AND 5),
 comment TEXT NOT NULL DEFAULT '' CHECK(length(comment)<=500),
 hidden INTEGER NOT NULL DEFAULT 0 CHECK(hidden IN (0,1))
);
CREATE INDEX IF NOT EXISTS feedback_comments ON feedback(posted_at DESC) WHERE hidden=0 AND comment<>'';
CREATE INDEX IF NOT EXISTS feedback_stars ON feedback(stars) WHERE hidden=0 AND stars IS NOT NULL;
