CREATE TABLE IF NOT EXISTS user_flashcard_progress (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT NOT NULL,
    flashcard_id VARCHAR(100) NOT NULL,
    card_type VARCHAR(20) NOT NULL DEFAULT 'VOCAB',
    source_id BIGINT NOT NULL,
    chapter_id INT DEFAULT NULL,
    lesson_id INT DEFAULT NULL,
    lesson_label VARCHAR(120) DEFAULT NULL,
    status VARCHAR(16) NOT NULL,
    review_count INT NOT NULL DEFAULT 0,
    correct_count INT NOT NULL DEFAULT 0,
    wrong_count INT NOT NULL DEFAULT 0,
    consecutive_correct INT NOT NULL DEFAULT 0,
    last_reviewed_at TIMESTAMP NULL DEFAULT NULL,
    next_review_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_user_flashcard_progress UNIQUE (user_id, flashcard_id),
    CONSTRAINT fk_ufp_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX idx_ufp_user_status ON user_flashcard_progress (user_id, status);
CREATE INDEX idx_ufp_user_next_review ON user_flashcard_progress (user_id, next_review_at);
CREATE INDEX idx_ufp_user_lesson ON user_flashcard_progress (user_id, chapter_id, lesson_id);
