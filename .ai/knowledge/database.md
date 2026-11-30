# 🗄️ Database Schema & Lucene (.ai/knowledge/database.md)

Tài liệu này đặc tả chi tiết thiết kế cơ sở dữ liệu quan hệ (MySQL/H2) và kiến trúc lập chỉ mục tìm kiếm văn bản Hibernate Search / Apache Lucene của dự án.

---

## 1. Sơ đồ thực thể quan hệ (ERD - Entity Relationship Diagram)

Lược đồ cơ sở dữ liệu được tổ chức như sau:

```mermaid
erDiagram
    USERS ||--o| USER_SETTINGS : "has setting"
    USERS ||--o{ WORD_REVIEWS : "performs review"
    USERS ||--o{ STUDY_SESSIONS : "logs activity"
    USERS ||--o{ GRAMMAR_REVIEWS : "performs review"
    USERS ||--o{ CONVERSATIONS : "starts"
    USERS ||--o| SPEAKING_STATISTICS : "has"
    CONVERSATIONS ||--o{ CONVERSATION_MESSAGES : "contains"
    CONVERSATIONS ||--o{ CONVERSATION_CORRECTIONS : "identifies"
    CONVERSATIONS ||--o| REVIEW_RECOMMENDATIONS : "generates"
    VOCABULARY ||--o{ WORD_REVIEWS : "reviewed"
    GRAMMAR_CARDS ||--o{ GRAMMAR_REVIEWS : "reviewed"

    USERS {
        bigint id PK
        varchar username UK
        varchar password
        varchar role
        varchar avatar
        datetime created_at
    }

    CONVERSATIONS {
        bigint id PK
        bigint user_id FK
        varchar scenario
        varchar jlpt_level
        datetime start_time
        datetime end_time
        varchar status
    }

    CONVERSATION_MESSAGES {
        bigint id PK
        bigint conversation_id FK
        varchar sender
        text text_content
        text analysis_content
        datetime timestamp
    }

    CONVERSATION_CORRECTIONS {
        bigint id PK
        bigint conversation_id FK
        bigint message_id FK
        text original_text
        text corrected_text
        text explanation
        varchar type
        datetime created_at
    }

    SPEAKING_STATISTICS {
        bigint id PK
        bigint user_id FK
        int total_sessions
        int total_messages
        double avg_duration
        double avg_grammar_score
        double avg_vocab_score
        double avg_naturalness_score
        datetime last_active
    }

    REVIEW_RECOMMENDATIONS {
        bigint id PK
        bigint conversation_id FK
        text recommended_vocab
        text recommended_grammar
        text exercise_quiz
        datetime created_at
    }

    VOCABULARY {
        bigint id PK
        varchar kanji
        varchar hiragana
        varchar romaji
        varchar meaning
        varchar han_viet
        varchar word_type
        varchar level
        text kanji_words
        text sample_sentence
        text sample_translation
        text sample_reading
        varchar pitch_accent
        text synonyms
        text antonyms
        text common_mistakes
        text collocations
        text mnemonic
        text conversation_examples
    }

    GRAMMAR_CARDS {
        bigint id PK
        varchar grammar
        varchar meaning
        text formation
        text usage_desc
        text difference
        text similar_grammar
        text common_mistakes
        text examples
        text quizzes
        text reading_passage
        varchar jlpt
        varchar week_name
        varchar day_name
        varchar lesson_title
        datetime created_at
        datetime updated_at
    }

    GRAMMAR_REVIEWS {
        bigint id PK
        bigint user_id FK
        bigint grammar_card_id FK
        datetime next_review
        double ease_factor
        int interval_days
        int repetitions
        boolean is_learned
    }

    KNOWLEDGE_VERSIONS {
        bigint id PK
        varchar entity_type
        bigint entity_id
        int version
        text old_data
        varchar updated_by
        datetime created_at
    }

    USER_SETTINGS {
        bigint id PK
        bigint user_id FK
        varchar level
        int words_per_day
        text completed_days
    }

    WORD_REVIEWS {
        bigint id PK
        bigint user_id FK
        bigint vocab_id FK
        datetime next_review
        double ease_factor
        int interval_days
        int repetition
        boolean is_learned
    }

    STUDY_SESSIONS {
        bigint id PK
        bigint user_id FK
        date study_date
        int words_studied
        int correct_answers
        int total_questions
    }
```

---

## 2. Danh sách các tệp Migration (Flyway SQL Script)

Cơ sở dữ liệu được khởi tạo và nâng cấp thông qua Flyway tại thư mục `backend/src/main/resources/db/migration/`:

* **`V1__init_schema.sql`**: Khởi tạo cấu trúc các bảng gốc `users`, `vocabulary`, `user_settings`, `word_reviews`, `study_sessions` và thiết lập khóa ngoại.
* **`V2__add_user_avatar.sql`**: Thêm cột `avatar` vào bảng `users` phục vụ đổi ảnh đại diện.
* **`V3__add_profile_fields.sql`**: Nâng cấp các trường thông tin trong bảng `users` (nếu có bổ sung).
* **`V4__add_completed_days.sql`**: Thêm cột `completed_days` (kiểu TEXT) trong `user_settings` để lưu danh sách các ngày đã hoàn thành của từng cấp độ học.
* **`V5__add_romaji.sql`**: Thêm cột `romaji` trong bảng `vocabulary` để lưu phiên âm Latin, hỗ trợ gõ tìm kiếm Romaji.
* **`V6__add_word_review_tracking.sql`**: Thêm cột `is_learned` (Boolean) vào bảng `word_reviews` để theo dõi chính xác trạng thái từ đã học của học viên, phục vụ quy tắc bảo toàn từ đã học khi ôn tập fail.
* **`V12__ai_knowledge_base.sql`**: Bổ sung các cột dữ liệu làm giàu vào bảng `vocabulary` và tạo các bảng mới `grammar_cards`, `grammar_reviews`, `knowledge_versions` hỗ trợ tính năng **AI Personal Japanese Knowledge Base** lưu trữ tri thức lâu dài, lập lịch ôn tập và kiểm soát lịch sử phiên bản.
* **`V14__ai_conversation_tutor.sql`**: Khởi tạo cấu trúc bảng lưu trữ các cuộc hội thoại (`conversations`), tin nhắn hội thoại (`conversation_messages`), phân tích lỗi sai (`conversation_corrections`), thống kê nói (`speaking_statistics`), và đề xuất ôn tập/mini-quiz (`review_recommendations`) hỗ trợ module **Gia sư Đóng vai Hội thoại AI**.

---

## 3. Cấu hình Hibernate Search & Apache Lucene Index

Để hỗ trợ tìm kiếm mờ thời gian thực hiệu năng cao, dự án sử dụng **Hibernate Search** kết hợp **Apache Lucene**:

* Lớp `Vocabulary.java` được đánh dấu annotation `@Indexed`.
* Các trường được lập chỉ mục tìm kiếm (`@FullTextField` hoặc `@KeywordField`):
  * `kanji`: Phục vụ tìm kiếm Hán tự.
  * `hiragana`: Phục vụ tìm kiếm chữ viết Kana.
  * `romaji`: Phục vụ tìm kiếm bằng phiên âm Latin.
  * `meaning`: Phục vụ tìm kiếm bằng nghĩa tiếng Việt.
* Lớp `SearchIndexer.java` thực hiện quét toàn bộ bảng từ vựng trong DB và khởi tạo chỉ mục Lucene lưu trên ổ đĩa cứng khi ứng dụng Spring Boot vừa khởi chạy:
  ```java
  SearchSession searchSession = Search.session(entityManager);
  MassIndexer indexer = searchSession.massIndexer(Vocabulary.class);
  indexer.startAndWait();
  ```
* Đường dẫn lưu file index ở môi trường sản xuất (EC2/Docker): `/data/lucene-index`.
* Môi trường local: `./data/lucene-index`.

---

* **`V30__add_grammar_quiz_cache_and_lesson_pass_fields.sql`**: Bổ sung `vocab_passed`, `kanji_passed`, `grammar_passed` và bảng `jlpt_n3_grammar_quizzes`.
* **`V31__create_jlpt_n3_reading_table.sql`**: Tạo bảng `jlpt_n3_readings` lưu bài đọc hiểu trường văn N3 (~1500-2000 ký tự) kèm 10 câu hỏi trắc nghiệm, và bổ sung cột `reading_passed`, `reading_score` vào bảng `jlpt_n3_progress`.
* **`V32__create_jlpt_n3_grammar_groups_table.sql`**: Tạo bảng `jlpt_n3_grammar_groups` lưu nhóm ngữ pháp AI clustering.
* **`V33__add_grammar_group_and_review_fields.sql`**: Thêm `group_id`, `group_code`, `question_type` vào `jlpt_n3_grammar_quizzes`; thêm `grammar_review_passed`, `grammar_review_score`, `grammar_review_best_score` vào `jlpt_n3_progress`.
* **`V35__add_mock_exam_compound_indexes.sql`**: Bổ sung các chỉ mục phức hợp (Compound Indexes) cho bảng `jlpt_exams` và `mock_exam_attempts` tối ưu hóa truy vấn lọc đề thi theo trình độ/thời gian và tra cứu lịch sử thi thử.
* **`V36__create_high_frequency_grammar_tables.sql`**: Tạo bảng `jlpt_n3_high_frequency_grammar` (chứa 79 mẫu ngữ pháp xuất hiện nhiều nhất qua 30 kỳ thi JLPT N3 2010-2025) và bảng `high_frequency_grammar_reviews` (lưu tiến độ ôn tập ngắt quãng SRS SM-2 theo từng học viên, bảo lưu `is_learned = true` khi đánh giá < 3).
* **`V37__create_user_flashcard_progress.sql`**: Tạo bảng `user_flashcard_progress` (tương thích H2/MySQL 8.0 và đồng bộ collection `user_flashcard_progress` trên MongoDB qua `UserFlashcardProgressDoc`) lưu tiến độ đánh giá Xanh – Vàng – Đỏ (`status: green | yellow | red`), `review_count`, `correct_count`, `wrong_count`, `consecutive_correct`, `last_reviewed_at`, `next_review_at`, `chapter_id`, `lesson_id`, ràng buộc duy nhất `(user_id, flashcard_id)`, khóa ngoại `users(id) ON DELETE CASCADE` và các chỉ mục `(user_id, status)`, `(user_id, next_review_at)`, `(user_id, chapter_id, lesson_id)`.

---

## 3. Cấu hình Hibernate Search & Apache Lucene Index

Để hỗ trợ tìm kiếm mờ thời gian thực hiệu năng cao, dự án sử dụng **Hibernate Search** kết hợp **Apache Lucene**:

* Lớp `Vocabulary.java` được đánh dấu annotation `@Indexed`.
* Các trường được lập chỉ mục tìm kiếm (`@FullTextField` hoặc `@KeywordField`):
  * `kanji`: Phục vụ tìm kiếm Hán tự.
  * `hiragana`: Phục vụ tìm kiếm chữ viết Kana.
  * `romaji`: Phục vụ tìm kiếm bằng phiên âm Latin.
  * `meaning`: Phục vụ tìm kiếm bằng nghĩa tiếng Việt.
* Lớp `SearchIndexer.java` thực hiện quét toàn bộ bảng từ vựng trong DB và khởi tạo chỉ mục Lucene lưu trên ổ đĩa cứng khi ứng dụng Spring Boot vừa khởi chạy:
  ```java
  SearchSession searchSession = Search.session(entityManager);
  MassIndexer indexer = searchSession.massIndexer(Vocabulary.class);
  indexer.startAndWait();
  ```
* Đường dẫn lưu file index ở môi trường sản xuất (EC2/Docker): `/data/lucene-index`.
* Môi trường local: `./data/lucene-index`.

---

## 4. Cấu trúc MongoDB Collections (JLPT N3 Course, Quizzes, Reading & Mock Exams)

Hệ thống lưu trữ dữ liệu khóa học JLPT N3, bộ trắc nghiệm, bài đọc hiểu và toàn bộ ngân hàng đề thi thử trực tiếp trong MongoDB:
* **`jlpt_n3_readings`**: Lưu trữ bài đọc hiểu trường văn N3 (~1500 - 2000 ký tự tiếng Nhật) có Furigana `[Kanji|hiragana]`, bản dịch tiếng Việt, và bộ 10 câu hỏi đọc hiểu kèm trích dẫn giải thích 100% tiếng Việt.
  * `_id`: Long sequence ID
  * `chapterId`, `lessonId`: Chương và Bài học (Compound unique index `{ chapterId: 1, lessonId: 1 }`)
  * `title`: Tiêu đề bài đọc
  * `passage`: Nội dung bài văn 1500~2000 chữ có cú pháp `[Kanji|hiragana]`
  * `translation`: Bản dịch nghĩa tiếng Việt đầy đủ
  * `questionsJson`: Chuỗi JSON mảng 10 câu hỏi (`id`, `question`, `options`, `answer`, `explanation`)
* **`jlpt_n3_lesson_quizzes`**: Chứa 20 câu hỏi trắc nghiệm kèm dịch câu, giải thích đáp án cho 26 bài học N3 (tổng 520 câu).
  * `_id`: `chapterId * 10 + lessonId`
  * `chapterId`, `lessonId`, `totalQuestions`: 20
  * `questions`: Danh sách 20 đối tượng câu hỏi (`id`, `question`, `translation`, `answer`, `options`)
  * `questionsJson`: Chuỗi JSON nạp siêu tốc
  * Index: `{ chapterId: 1, lessonId: 1 }`
* **`jlpt_n3_progress`**: Tiến độ học từng bài của học viên (`vocabPassed`, `kanjiPassed`, `grammarPassed`, `quizPassed`, `readingPassed`, `readingScore`, `completed`, `bestScore`, `grammarReviewPassed`, `grammarReviewScore`, `grammarReviewBestScore`).
* **`jlpt_n3_grammar_quizzes`**: Bộ 30 câu hỏi trắc nghiệm ngữ pháp AI tạo. Bổ sung `groupId`, `groupCode`, `questionType` cho Grammar Review.
* **`jlpt_n3_grammar_groups`**: Nhóm ngữ pháp AI clustering (~25-35 nhóm), chứa `groupCode`, `title`, `description`, `usageGuide`, `usageCases`, `grammarPatternIds`, `exampleSentencesJson`, `sortOrder`, `totalPatterns`.
* **`jlpt_exams`**: Ngân hàng đề thi JLPT N3/N2/N1 thật theo cấu trúc chuẩn JLPT (Knowledge, Reading, Listening) có hỗ trợ Furigana và Underline target.
  * Compound Index 1: `{ level: 1, year: -1, month: -1 }` (Lọc danh sách đề thi theo cấp độ và năm giảm dần)
  * Compound Index 2: `{ examId: 1, year: -1, month: -1 }`
  * Sub-document Index: `{ "sections.questions.id": 1 }` (Tra cứu nhanh câu hỏi)
* **`mock_exam_attempts`**: Lịch sử và phiên làm bài thi thử của người dùng.
  * Compound Index 1: `{ userId: 1, startedAt: -1 }` (Lấy lịch sử làm bài gần nhất của user)
  * Compound Index 2: `{ userId: 1, examId: 1, startedAt: -1 }` (Kiểm tra lượt làm đề cụ thể)
  * Compound Index 3: `{ userId: 1, examId: 1, status: 1 }` (Lấy phiên IN_PROGRESS)
  * Compound Index 4: `{ userId: 1, attemptId: 1 }` (Unique tra cứu lượt thi)
  * Compound Index 5: `{ userId: 1, completedAt: -1 }` (Thống kê kết quả thi đã hoàn thành)


