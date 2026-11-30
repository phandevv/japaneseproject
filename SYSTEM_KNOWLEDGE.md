# 📖 Hướng Dẫn Kiến Thức Hệ Thống Toàn Diện (SYSTEM_KNOWLEDGE.md)

Tài liệu này tổng hợp toàn bộ kiến thức hiện tại của dự án **NihongoCards**, bao gồm kiến trúc công nghệ, các tính năng cốt lõi, quy trình phát triển và kiểm thử ở local, luồng triển khai (CI/CD) lên production trên AWS, cùng các thuật toán vận hành hệ thống.

---

## 🗂️ Mục lục
1. [Tổng Quan Hệ Thống](#1-tổng-quan-hệ-thống)
2. [Chi Tiết Công Nghệ (Tech Stack)](#2-chi-tiết-công-nghệ-tech-stack)
3. [Cấu Trúc Thư Mục & Phân Lớp (Directory Structure)](#3-cấu-trúc-thư-mục--phân-lớp-directory-structure)
4. [Lược Đồ Cơ Sở Dữ Liệu (Database Schema)](#4-lược-đồ-cơ-sở-dữ-liệu-database-schema)
5. [Thuật Toán Cốt Lõi & Nghiệp Vụ](#5-thuật-toán-cốt-lõi--nghiệp-vụ)
6. [Môi Trường Phát Triển & Kiểm Thử Cục Bộ (Local)](#6-môi-trường-phát-triển--kiểm-thử-cục-bộ-local)
7. [Quy Trình Triển Khai Lên Production (AWS CI/CD)](#7-quy-trình-triển-khai-lên-production-aws-cicd)
8. [Danh Sách Các Endpoint API REST](#8-danh-sách-các-endpoint-api-rest)
9. [Đánh Giá Ưu Điểm & Nhược Điểm](#9-đánh-giá-ưu-điểm--nhược-điểm)

---

## 1. Tổng Quan Hệ Thống

**NihongoCards** là một ứng dụng SaaS thông minh hỗ trợ học từ vựng tiếng Nhật từ cấp độ N5 đến N1. Hệ thống hoạt động dựa trên phương pháp học tập giãn cách (**Spaced Repetition System - SRS**) giúp tối ưu hóa khả năng ghi nhớ từ vựng của học viên theo thời gian.

Hệ thống được thiết kế theo mô hình **Client-Server** phân tách hoàn toàn:
* **Frontend**: SPA (Single Page Application) xây dựng bằng React & Vite, giao diện tối (Dark Mode) bóng bẩy theo phong cách Glassmorphism.
* **Backend**: RESTful API sử dụng Java Spring Boot 3.5.x, bảo mật bằng JWT Stateless Token.

---

## 2. Chi Tiết Công Nghệ (Tech Stack)

### Backend (Spring Boot)
* **Ngôn ngữ & Runtime**: Java 21, Spring Boot 3.5.x.
* **Security & Auth**: Spring Security cấu hình Stateless, xác thực qua **JWT Bearer Token**.
* **Database Access**: Spring Data JPA kết hợp Hibernate.
* **Database Migrations**: **Flyway** quản lý phiên bản cơ sở dữ liệu (`backend/src/main/resources/db/migration/`).
* **Full-text Search**: **Hibernate Search** tích hợp **Apache Lucene** để lập chỉ mục phục vụ tìm kiếm nhanh chóng, đa dạng.
* **Rate Limiting**: Sử dụng thư viện **Bucket4j** (thuật toán Token Bucket) giới hạn tần suất yêu cầu ở các API nhạy cảm (như Auth) để chống tấn công Brute-force.
* **Monitoring**: **Spring Boot Actuator** cung cấp `/actuator/health` phục vụ kiểm tra trạng thái hoạt động của container.

### Frontend (React)
* **Build tool**: Vite (tốc độ đóng gói siêu tốc).
* **Styling**: Vanilla CSS (CSS thuần) tối ưu hóa kích thước bundle và thiết kế giao diện tùy biến tối đa.
* **Icons**: Thư viện `lucide-react`.
* **API Client**: Axios được trang bị Interceptors để tự động đính kèm Token và tự động logout khi nhận mã phản hồi lỗi `401/403` (Token hết hạn).

### Cơ Sở Dữ Liệu (Dual-Database)
* **Local (H2 File)**: Sử dụng H2 database dạng file lưu trữ tại `./data/flashcard` giúp lập trình viên phát triển nhanh không cần cài MySQL cá nhân.
### Cơ Cấu AI Động & Phân Tách Môi Trường (Dynamic AI & Profile Separation)
* **Dùng Chung Database (Atlas & Redis Cloud)**: Môi trường Local và Production dùng chung cơ sở dữ liệu MongoDB Atlas và Redis Cloud để đảm bảo dữ liệu học tập thực tế và thống nhất.
* **Phân Tách Môi Trường Gọi AI**:
  * **Local (`application-local.properties`)**: Mặc định chuyển hướng các cuộc gọi LLM sang **9router** (`https://api.9router.com/v1/chat/completions`, model `deepseek/deepseek-chat`). Hỗ trợ cấu hình riêng qua file `.env.local` (nằm trong `.gitignore`).
  * **Production (`application-prod.properties` / `docker-compose.yml`)**: Kết nối trực tiếp đến **DeepSeek chính thức** (`https://api.deepseek.com/chat/completions`, model `deepseek-chat`).
* **Biến Môi Trường**:
  * `DEEPSEEK_API_KEY`: API Key cho LLM (9router key ở local, DeepSeek key ở prod).
  * `DEEPSEEK_API_URL`: Endpoint gọi API (9router / DeepSeek / OpenAI-compatible).
  * `DEEPSEEK_MODEL`: Model sử dụng (ví dụ `deepseek/deepseek-chat` ở local, `deepseek-chat` ở prod).
* **Cơ Chế Nạp Động (Priority Cascade trong `AiConfig`)**:
  1. Quét tệp cục bộ `.env.local` (ưu tiên cao nhất cho dev máy local).
  2. Spring Property (`ai.deepseek.*`) / OS Environment Variable.
  3. Java System Property (`-DDEEPSEEK_*`).
  4. Quét tệp `.env` (`.env`, `../.env`, `../../.env`).

---

## 3. Cấu Trúc Thư Mục & Phân Lớp (Directory Structure)

### Backend Modules (`com.flashcard.*`)
Cấu trúc tái cấu trúc theo mô hình **Module-based / Package-by-feature**:
* **`common`**: Các cấu hình hệ thống & AI core shared.
  * `common.config`: `SecurityConfig`, `JwtAuthFilter`, `WebSocketConfig`, `SearchIndexer`, `ExcelDataLoader`, `AiConfig`.
  * `common.ai`: `AIProvider`, `DeepSeekProvider`, `PromptBuilder`.
* **`user`**: Module quản lý người dùng và xác thực.
  * `user.controller`: `AuthController`, `UserController`, `UserSettingController`.
  * `user.service`: `AuthService`, `UserSettingService`, `OnlineUserService`.
  * `user.repository`: `UserRepository`, `UserSettingRepository`.
  * `user.model`: `User`, `UserSetting`.
* **`vocabulary`**: Module từ điển và nhập dữ liệu từ vựng.
  * `vocabulary.controller`: `VocabularyController`, `ImportController`.
  * `vocabulary.service`: `VocabularyService`, `ExcelImportService`.
  * `vocabulary.repository`: `VocabularyRepository`.
  * `vocabulary.model`: `Vocabulary`.
* **`srs`**: Module học tập giãn cách (Spaced Repetition System - SM-2 & FSRS).
  * `srs.controller`: `SrsController`, `StudyController`.
  * `srs.service`: `SrsService`, `GrammarSrsService`, `FsrsAlgorithm`, `SpacedRepetitionAlgorithm`, `LearningStrategyService`, `StudySessionHelper`.
  * `srs.repository`: `WordReviewRepository`, `GrammarReviewRepository`, `ReviewLogRepository`, `ReviewRecommendationRepository`, `StudySessionRepository`, `DailyStudyStatsRepository`.
  * `srs.model`: `WordReview`, `GrammarReview`, `ReviewLog`, `ReviewRecommendation`, `ReviewRating`, `WordReviewState`, `StudySession`, `DailyStudyStats`.
  * `srs.dto`: `WordReviewDto`.
* **`knowledge`**: Module AI Enrichment, Kho tri thức cá nhân, Khóa học JLPT N3 & Đọc hiểu Trường văn, Chat & Hội thoại, Flashcard Ngữ Pháp Tần Suất Cao Đề Thi Thật (79 mẫu 2010-2025).
  * `knowledge.controller`: `KnowledgeController`, `JlptN3CourseController`, `HighFrequencyGrammarController`, `AiExerciseController`, `ChatController`, `ConversationController`, `ConversationWebSocketHandler`, `FeedbackController`.
  * `knowledge.service`: `KnowledgeService`, `JlptN3CourseService`, `HighFrequencyGrammarService`, `DeepSeekEnrichmentService`, `PersonalCorpusService`, `ChatService`, `ConversationManager`, `FeedbackService`, `SchedulerService`.
  * `knowledge.repository`: `GrammarCardRepository`, `HighFrequencyGrammarRepository`, `HighFrequencyGrammarReviewRepository`, `JlptN3ReadingRepository`, `KnowledgeVersionRepository`, `ConversationRepository`, `ConversationMessageRepository`, `ConversationCorrectionRepository`, `SpeakingStatisticsRepository`, `FeedbackRepository`.
  * `knowledge.model`: `GrammarCard`, `HighFrequencyGrammar`, `HighFrequencyGrammarReview`, `JlptN3Reading`, `JlptN3Progress`, `KnowledgeVersion`, `Conversation`, `ConversationMessage`, `ConversationCorrection`, `SpeakingStatistics`, `Feedback`.
  * **Quy chuẩn Đọc hiểu JLPT N3**: Sinh bài đọc trường văn (1500-2500 ký tự) bắt buộc bảo đảm **100% ngữ pháp** của bài học và **> 50% từ vựng** (được đối soát tự động bởi `calculateReadingCoverage` và hiển thị trực quan trên giao diện `JlptN3ReadingView.jsx`).
* **`analytics`**: Module thống kê tiến trình học tập và bảng xếp hạng.
  * `analytics.controller`: `AnalyticsController`.
  * `analytics.service`: `AnalyticsService`.


### Frontend Structure (`frontend/src/*`)
* **`components`**: Các thành phần tái sử dụng.
  * `FlashcardCard.jsx`: Thẻ ghi nhớ 2 mặt (lật mặt khi nhấn, phát âm thủ công qua SpeechSynthesis).
  * `KanjiDetailModal.jsx`: Modal tra cứu chi tiết hán tự gồm bộ thủ, âm On/Kun, nghĩa và từ ghép đi kèm.
  * `Navbar.jsx` / `Footer.jsx` / `ProfileModal.jsx`.
* **`context`**: Quản lý State toàn cục.
  * `AuthContext.jsx`: Cung cấp trạng thái đăng nhập, phương thức login/logout và lưu trữ Token.
  * `LanguageContext.jsx`: Cấu hình đa ngôn ngữ (Tiếng Việt và Tiếng Anh).
* **`pages`**: Các trang chức năng của ứng dụng.
  * `HomePage.jsx`: Dashboard chính, bảng xếp hạng điểm số và lưới lịch sử học tập 30 ngày.
  * `DailyStudyPage.jsx`: Chế độ học hàng ngày theo bài học và bài kiểm tra trắc nghiệm/tự luận.
  * `FlashcardPage.jsx`: Chế độ ôn tập qua Flashcards hỗ trợ lọc theo ngày và SRS.
  * `HighFrequencyGrammarFlashcardPage.jsx`: Chế độ Flashcard 3D ôn tập 79 mẫu ngữ pháp xuất hiện nhiều nhất qua 30 kỳ thi JLPT N3 (2010-2025) tích hợp SM-2 SRS, trích dẫn đề thi thật có Furigana, mẹo thi và quiz.
  * `SearchPage.jsx`: Tìm kiếm từ vựng thời gian thực qua Kanji, Kana, Romaji hoặc nghĩa tiếng Việt.
  * `VocabAdminPage.jsx`: Trang quản lý từ điển dành riêng cho tài khoản admin.
  * `AuthPage.jsx`: Trang đăng nhập và đăng ký.
* **`services/api.js`**: Cấu hình Axios Client kết nối backend, tích hợp tự động Token và Base URL động (`grammarFrequencyApi`, `vocabularyApi`, v.v.).

---

## 4. Lược Đồ Cơ Cơ Sở Dữ Liệu (Database Schema)

Cấu trúc cơ sở dữ liệu bao gồm các bảng chính được thiết kế chuẩn hóa và theo dõi qua các tệp migration của Flyway:

1. **`users`**: Lưu trữ thông tin tài khoản người dùng.
   * `id` (Primary Key), `username` (Unique), `password` (BCrypt), `role`, `avatar`, `created_at`.
2. **`vocabulary`**: Danh mục từ điển gốc.
   * `id` (Primary Key), `kanji`, `hiragana`, `romaji`, `meaning`, `han_viet`, `word_type`, `level`.
3. **`user_settings`**: Cấu hình tiến trình học tập của từng người dùng.
   * `id` (Primary Key), `user_id` (Foreign Key -> `users.id`), `level`, `words_per_day`, `completed_days`.
4. **`word_reviews`**: Theo dõi trạng thái học tập giãn cách (SRS) cho từng từ của người dùng.
   * `id` (Primary Key), `user_id` (Foreign Key -> `users.id`), `vocab_id` (Foreign Key -> `vocabulary.id`), `next_review` (DateTime), `ease_factor` (Double), `interval_days` (Int), `repetition` (Int), `is_learned` (Boolean).
5. **`study_sessions`**: Ghi nhận lịch sử làm bài để vẽ biểu đồ commit.
   * `id` (Primary Key), `user_id` (Foreign Key -> `users.id`), `study_date` (Date), `words_studied` (Int), `correct_answers` (Int), `total_questions` (Int).
6. **`jlpt_n3_high_frequency_grammar`**: Lưu trữ 79 mẫu ngữ pháp tần suất cao từ 30 kỳ thi JLPT N3 (2010-2025) kèm số lần ra đề, năm xuất hiện, công thức, ngữ cảnh đề thi, danh sách câu hỏi đề thi thật có Furigana và bẫy ngữ pháp.
7. **`high_frequency_grammar_reviews`**: Lập lịch ôn tập SRS SM-2 cho từng mẫu ngữ pháp theo tài khoản học viên (`user_id`, `grammar_id`, `repetitions`, `interval_days`, `ease_factor`, `is_learned`, `next_review`).

---

## 5. Thuật Toán Cốt Lõi & Nghiệp Vụ

### 1. Thuật Toán Học Tập Giãn Cách (SM-2)
Hệ thống sử dụng thuật toán **SuperMemo-2 (SM-2)** để lập lịch ôn tập từ vựng cho từng người dùng:
* Khi học viên ôn tập một từ, họ sẽ đánh giá mức độ ghi nhớ theo thang điểm:
  * `1` - **Forgot** (Quên)
  * `2` - **Hard** (Khó)
  * `3` - **Good** (Tốt)
  * `4` - **Easy** (Dễ)
* **Cập nhật Ease Factor (EF)**:
  $$EF' = EF + (0.1 - (5 - q) \times (0.08 + (5 - q) \times 0.02))$$
  *(với $q$ là điểm đánh giá từ 1 đến 4, EF mặc định ban đầu là 2.5).*
* **Tính toán Khoảng cách ôn tập tiếp theo (Interval)**:
  * Lần học đầu tiên ($Repetition = 1$): $Interval = 1$ ngày.
  * Lần học thứ hai ($Repetition = 2$): $Interval = 6$ ngày.
  * Lần học thứ ba trở đi ($Repetition > 2$): $Interval' = Interval \times EF$.

> [!IMPORTANT]
> **Quy tắc bảo toàn từ đã học**: Khi từ vựng đã lọt vào danh sách **Tổng số từ đã học** (từng đạt đánh giá $\ge 3$), nếu sau này người dùng ôn tập lại mà đánh giá thấp (`Forgot` hoặc `Hard`), hệ thống sẽ reset chu kỳ lặp lại về `1` ngày chứ **không xóa từ vựng đó ra khỏi danh sách Tổng số từ đã học**.

### 2. Thuật Toán Tìm Kiếm Đa Năng (Fuzzy Search)
Được hỗ trợ bởi Hibernate Search / Lucene index, hệ thống tìm kiếm từ vựng theo cả 4 trường dữ liệu:
* **Kanji** (Hán tự)
* **Hiragana** (Kana)
* **Romaji** (Phiên âm chữ cái Latin)
* **Nghĩa tiếng Việt**
Sử dụng tìm kiếm mờ (Fuzzy matching) để xử lý sai sót gõ phím nhẹ hoặc thiếu dấu phụ trong tiếng Việt.

### 3. Biểu Đồ Lịch Sử Học Tập Commit-Style
* Được thiết kế tương tự biểu đồ đóng góp (commit grid) của GitHub.
* Số lượng từ học được đánh giá $\ge 3$ càng nhiều trong ngày thì màu sắc ô vuông tương ứng trên lưới hoạt động 30 ngày sẽ càng đậm.
* Đặt song song cùng hàng ngang với **Bảng xếp hạng điểm số** trên màn hình lớn và tự động xuống dòng trên thiết bị di động.

---

## 6. Môi Trường Phát Triển & Kiểm Thử Cục Bộ (Local)

Dự án cung cấp 2 phương pháp khởi chạy ở máy local:

### Cách 1: Chạy Direct (Không cần Docker)
Phương pháp này sử dụng H2 Database làm file lưu trữ cục bộ:
1. **Khởi động Backend**:
   ```bash
   cd backend
   ./mvnw.cmd spring-boot:run
   ```
2. **Khởi động Frontend**:
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
   *Giao diện chạy tại: `http://localhost:5173`, API tại `http://localhost:8080`*

### Cách 2: Chạy Bằng Docker Compose (Khuyên Dùng)
Khởi động một môi trường hoàn chỉnh bao gồm cả cơ sở dữ liệu MySQL thật:
```bash
# Khởi động các container (Database, BE, FE)
docker compose -f docker-compose.local.yml up --build -d

# Dừng môi trường local
docker compose -f docker-compose.local.yml down
```
* **Giao diện Web**: `http://localhost` (Cổng 80)
* **API Backend**: `http://localhost:8080`
* **MySQL Database**: `localhost:3306` (User: `root`, Password: `root`, DB: `flashcard`)
* Dữ liệu MySQL được lưu trữ bền vững thông qua volume `db_data`, chỉ mục Lucene của backend lưu tại thư mục `./data` của host.

---

## 7. Quy Trình Triển Khai Lên Production (AWS CI/CD)

Luồng triển khai lên AWS được thực hiện hoàn toàn tự động thông qua **GitLab CI/CD**:

```mermaid
graph TD
    Developer[Developer Push Code] -->|Git Push| GitLab[GitLab CI/CD Pipeline]
    GitLab -->|Build & Push Image| ECR[AWS ECR - Container Registry]
    GitLab -->|Deploy Signal via SSM| EC2[AWS EC2 Instance]
    
    subgraph AWS Cloud
        EC2 -->|Docker Compose Pull| ECR
        EC2 -->|Connects via VPC Security Groups| RDS[AWS RDS MySQL Database]
    subgraph AWS Cloud
        EC2 -->|Docker Compose Pull| ECR
        EC2 -->|Connects via VPC Security Groups| RDS[AWS RDS MySQL Database]
        Nginx[Nginx Reverse Proxy on Host] -->|HTTPS 443 proxy to local ports| EC2
    end
```

### Các bước trong GitLab CI/CD Pipeline (`.gitlab-ci.yml`):
1. **Build Stage (`build_images`)**:
   * GitLab Runner sử dụng Docker-in-Docker (`dind`) để đóng gói các Dockerfile của backend và frontend thành Container Images.
   * Sử dụng AWS CLI đăng nhập vào AWS ECR và đẩy các Image mới lên registry với thẻ `:latest`.
2. **Deploy Stage (`deploy_aws`)**:
   * GitLab Runner dùng AWS CLI tìm kiếm ID của EC2 đang chạy thuộc Stack CloudFormation `JapaneseProjectStack`.
   * Gửi lệnh triển khai từ xa thông qua **AWS Systems Manager (SSM) Agent** chạy trên EC2:
     * Truy cập thư mục `/home/ec2-user/app`.
     * Đăng nhập ECR, thực hiện kéo (`docker-compose pull`) các Image mới nhất.
     * Cập nhật động biến môi trường `DEEPSEEK_API_KEY` và `CORS_ORIGINS=https://phandeptrai.id.vn` vào file `.env`.
     * Khởi động lại container bằng tệp sản xuất: `docker-compose --env-file .env up -d --remove-orphans`.
   * Nhờ sử dụng SSM Agent, cổng SSH (port 22) trên EC2 hoàn toàn có thể đóng lại, giúp hệ thống an toàn trước các cuộc tấn công quét cổng SSH.

### Cấu hình HTTPS và Nginx Reverse Proxy
Hệ thống sử dụng **Nginx được cài đặt trực tiếp trên Host EC2** để quản lý lưu lượng và chứng chỉ SSL:
* **HTTPS**: Sử dụng chứng chỉ SSL Let's Encrypt cấp miễn phí cho tên miền `phandeptrai.id.vn`, tự động gia hạn 12h/lần qua systemd timer.
* **HTTP Redirect**: Tự động chuyển tiếp toàn bộ yêu cầu HTTP (cổng 80) và truy cập bằng địa chỉ IP trực tiếp (`http://100.53.226.133`) về tên miền chính thức `https://phandeptrai.id.vn`.
* **Cổng Chuyển Tiếp**:
  * Frontend React: được map sang cổng `3000:80` để Nginx proxy pass nội bộ từ cổng 443.
  * Backend API: proxy pass nội bộ sang cổng `8080`.
* **Tránh Trình Duyệt Cache Stale JS**: Cấu hình Header `Cache-Control` đặc biệt của Nginx không cho phép trình duyệt cache tệp `index.html`, từ đó luôn cập nhật các asset JS/CSS mới nhất sau mỗi đợt deploy.

---

## 8. Danh Sách Các Endpoint API REST

Dưới đây là một số API RESTful chính được công bố trên backend (cần gửi kèm header `Authorization: Bearer <token>` ngoại trừ Auth):

* **Xác thực (`/api/auth/*`)**:
  * `POST /api/auth/register`: Đăng ký tài khoản mới.
  * `POST /api/auth/login`: Đăng nhập, nhận về Token và thông tin User.
  * `GET /api/auth/me`: Lấy thông tin cá nhân hiện tại.
* **Cấu hình học tập (`/api/settings/*`)**:
  * `GET /api/settings/{level}`: Lấy cấu hình `wordsPerDay` và danh sách ngày hoàn thành của cấp độ tương ứng.
  * `POST /api/settings/{level}?wordsPerDay={count}`: Cập nhật số từ học mỗi ngày của cấp độ.
  * `POST /api/settings/{level}/complete-day?day={day}`: Đánh dấu ngày học đó đã hoàn thành.
* **Học tập và ôn tập SRS (`/api/srs/*`)**:
  * `GET /api/srs/due`: Lấy danh sách các từ vựng đến hạn ôn tập hôm nay.
  * `POST /api/srs/review?vocabId={id}&quality={quality}`: Gửi kết quả đánh giá (1-4) của từ vựng để thuật toán SM-2 lập lịch ôn tập.
  * `GET /api/srs/learned-stats`: Lấy thống kê số từ đã học toàn thời gian (`learnedCount`) và số từ đã học hôm nay (`learnedToday`).
  * `GET /api/srs/random-learned?limit={limit}`: Lấy ngẫu nhiên danh sách các từ đã học để phục vụ ôn tập Flashcard.
* **Từ vựng (`/api/vocab/*`)**:
  * `GET /api/vocab/level/{level}?page={page}&size={size}`: Lấy danh sách từ vựng phân trang theo cấp độ.
  * `GET /api/vocab/search?query={text}`: Tìm kiếm từ vựng theo Kanji, Kana, Romaji hoặc nghĩa tiếng Việt.
  * `POST /api/vocab/import`: Admin upload file Excel để import thêm từ vựng mới.
* **Ngữ pháp JLPT (`/api/grammar/*`)**:
  * `GET /api/grammar`: Lấy danh sách mẫu ngữ pháp phân trang, lọc theo cấp độ (N3), Tuần (`week`), Ngày (`day`), và từ khóa tìm kiếm (`query`).
  * `GET /api/grammar/navigation`: Lấy cây điều hướng phân loại danh sách các Tuần và Ngày của cấp độ tương ứng.
  * `GET /api/grammar/{id}`: Lấy chi tiết mẫu ngữ pháp theo ID.
* **Khóa học & Đọc hiểu JLPT N3 (`/api/jlpt-n3/*`)**:
  * `GET /api/jlpt-n3/overview`: Lấy tổng quan 9 chương 27 bài kèm tiến độ học viên.
  * `GET /api/jlpt-n3/chapter/{c}/lesson/{l}`: Chi tiết từ vựng, hán tự, ngữ pháp bài học.
  * `GET /api/jlpt-n3/chapter/{c}/lesson/{l}/reading`: Lấy bài đọc hiểu trường văn N3 (~1500-2000 ký tự) và 10 câu trắc nghiệm.
  * `POST /api/jlpt-n3/chapter/{c}/lesson/{l}/reading/generate`: (Admin) Gọi DeepSeek AI sinh bài đọc hiểu và 10 câu trắc nghiệm.
  * `GET /api/jlpt-n3/grammar-review`: Lấy danh sách nhóm ngữ pháp + tiến độ.
  * `GET /api/jlpt-n3/grammar-review/group/{code}`: Chi tiết nhóm ngữ pháp + 30 câu hỏi.
  * `POST /api/jlpt-n3/grammar-review/generate`: (Admin) AI phân loại ~244 mẫu ngữ pháp thành ~25-35 nhóm.
  * `POST /api/jlpt-n3/grammar-review/import`: (Admin) Nhập dữ liệu nhóm ngữ pháp từ JSON.
  * `PUT /api/jlpt-n3/grammar-review/group/{code}`: (Admin) Cập nhật chi tiết nhóm.
  * `POST /api/jlpt-n3/grammar-review/submit`: Nộp bài quiz nhóm (pass nếu score >= 80%).
  * `PUT /api/jlpt-n3/chapter/{c}/lesson/{l}/reading`: (Admin) Chỉnh sửa thủ công nội dung bài đọc, bản dịch và câu hỏi.
  * `POST /api/jlpt-n3/chapter/{c}/lesson/{l}/reading/submit`: Nộp bài kiểm tra đọc hiểu 10 câu (Đạt khi đúng >= 8 câu).
* **Thi thử JLPT N3 Đề Thật (`/api/mock-exams/*`)**:
  * `GET /api/mock-exams`: Lấy danh sách 30 bộ đề thi thật từ năm 2010 - 2025 kèm trạng thái, số câu, thời gian và điểm cao nhất (tích hợp HTTP Cache-Control & Client SWR Caching 30s).
  * `GET /api/mock-exams/{examId}`: Chi tiết cấu trúc bộ đề gồm 3 phần thi (Văn tự - Từ vựng, Ngữ pháp - Đọc hiểu, Nghe hiểu). Đáp án đúng được ẩn để bảo mật đề thi (HTTP Cache 3600s, Client Cache 5 phút).
  * `POST /api/mock-exams/{examId}/start`: Bắt đầu phiên làm bài mới hoặc khôi phục phiên đang làm dở (resume attempt, tự động vô hiệu hóa cache danh sách/lịch sử).
  * `POST /api/mock-exams/attempts/{attemptId}/save`: Auto-save tiến độ làm bài thi định kỳ 30s một lần và khi chuyển câu/phần thi.
  * `POST /api/mock-exams/attempts/{attemptId}/submit-section`: Nộp và chấm điểm tức thì theo từng phần thi (`SubmitSectionRequest`), trả về đáp án đúng và lời giải chi tiết cho phần thi vừa nộp (`SectionResultDto`), cho phép người học xem ngay đáp án mà không cần đợi nộp toàn bộ bài thi. Tự động chuyển trạng thái bài thi thành `COMPLETED` khi tất cả các phần thi đã nộp xong.
  * `POST /api/mock-exams/attempts/{attemptId}/submit`: Nộp bài thi, tính điểm chuẩn JLPT N3 (tổng >= 95/180, mỗi phần >= 19/60 để Đạt) và khóa bài thi (tự động xóa cache lịch sử).
  * `GET /api/mock-exams/attempts/{attemptId}/result`: Trả về bảng kết quả chi tiết từng phần, kèm đối chiếu từng câu hỏi với đáp án đúng và giải thích.
  * `GET /api/mock-exams/user/history`: Lấy toàn bộ lịch sử các lần thi thử của tài khoản hiện tại (Client Cache 15s).
* **Ngữ Pháp Tần Suất Cao N3 Đề Thật 2010-2025 (`/api/grammar-frequency/*`)**:
  * `GET /api/grammar-frequency`: Lấy danh sách 79 mẫu ngữ pháp tần suất cao kèm tiến độ SRS cá nhân hóa của người dùng (hỗ trợ lọc: `all`, `critical`, `n3`, `n4`, `due`).
  * `GET /api/grammar-frequency/{id}`: Lấy chi tiết mẫu ngữ pháp kèm trích dẫn câu hỏi đề thi thật có Furigana.
  * `POST /api/grammar-frequency/{id}/review?quality={1-4}`: Chấm điểm SRS theo thuật toán SM-2 (bảo toàn trạng thái đã học).
  * `GET /api/grammar-frequency/due`: Lấy danh sách ngữ pháp đến hạn ôn tập.
  * `GET /api/grammar-frequency/stats`: Thống kê tiến độ ôn tập (tổng, đã học, đã ôn, đến hạn).
  * `POST /api/grammar-frequency/sync-mongo`: Đồng bộ 79 mẫu ngữ pháp tần suất cao lên collection `jlpt_n3_high_frequency_grammar` trong MongoDB.
  * *Tự động Seed*: `HighFrequencyGrammarDataLoader` tự động kiểm tra và seed 79 mẫu từ classpath JSON vào cả JPA và MongoDB khi khởi động nếu số lượng < 79.
  * **Chỉ mục CSDL & Deep URL Routing**: Hỗ trợ Compound Indexes trên cả MongoDB Atlas (`level, year, month`, `userId, startedAt`, `userId, examId`, `jlpt_n3_high_frequency_grammar: rankNumber`) và MySQL/H2 (`V35__add_mock_exam_compound_indexes.sql`). Định tuyến URL hỗ trợ deep-linking `/jlptn3/chuong-:c/bai-:l?tab=...` và đồng bộ state bộ lọc thi thử vào search params giúp Back/Forward không mất dữ liệu.
* **Flashcard Xanh – Vàng – Đỏ & Kho Ôn Tập Thông Minh (`/api/flashcard-progress/*`)**:
  * `POST /api/flashcard-progress/rate`: Lưu đánh giá `green | yellow | red` cho flashcard (`VOCAB:<id>`, `KANJI:<id>`, `GRAMMAR:<id>`) theo `Asia/Ho_Chi_Minh`.
  * `POST /api/flashcard-progress/defer-red`: Chuyển các thẻ Đỏ chưa ôn xong trong phiên sang ngày hôm sau khi kết thúc phiên.
  * `GET /api/flashcard-progress/map`: Lấy map trạng thái theo bài học hoặc danh sách thẻ.
  * `GET /api/flashcard-progress/cards`: Truy vấn danh sách thẻ trong Kho ôn tập (`/review-vault`) theo bucket (`due`, `red`, `yellow`, `green`, `red_yellow`, `all`), bài học, trạng thái và loại thẻ.
  * `GET /api/flashcard-progress/stats`: Thống kê tổng số thẻ đã học, số thẻ Xanh/Vàng/Đỏ, số thẻ đến hạn và tiến độ từng bài học.

---

## 9. Đánh Giá Ưu Điểm & Nhược Điểm

### Ưu Điểm (Pros)
* **Bảo mật và Hiệu Năng**: Hệ thống Stateless sử dụng JWT không lưu session trên RAM. Giới hạn yêu cầu bằng Bucket4j chặn Brute-force hiệu quả. HTTPS/SSL được chứng thực hoàn thiện, CORS cấu hình chặt chẽ.
* **Tốc độ Triển Khai**: Quá trình CI/CD hoàn toàn tự động hóa. Đẩy code lên nhánh `main` sẽ cập nhật trực tiếp lên AWS chỉ sau chưa đầy 1 phút.
* **Tách biệt Dữ liệu**: Ứng dụng chạy trên container EC2 tách rời khỏi AWS RDS MySQL, đảm bảo nâng cấp hoặc xóa container ứng dụng không bao giờ làm mất dữ liệu người dùng.

### Nhược Điểm & Hướng Khắc Phục (Cons & Roadmap)
* **Từ đồng nghĩa tĩnh (Static Thesaurus)**: Hiện tại, danh sách từ đồng nghĩa tiếng Việt đang lưu ở mảng tĩnh frontend. Cần chuyển về lưu trong database (bảng `synonyms`) để admin quản lý trực tiếp qua giao diện admin.
* **Tính năng Thu Phí (SaaS Billing)**: Hệ thống chưa phân quyền gói dịch vụ. Hướng đi tiếp theo là tích hợp các cổng thanh toán trực tuyến (PayOS, Momo, Stripe) để giới hạn số từ học mỗi ngày đối với gói Free.

