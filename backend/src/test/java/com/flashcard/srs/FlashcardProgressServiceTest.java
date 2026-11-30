package com.flashcard.srs;

import com.flashcard.knowledge.model.GrammarCard;
import com.flashcard.knowledge.provider.KnowledgeDataProvider;
import com.flashcard.srs.dto.FlashcardLessonStatDto;
import com.flashcard.srs.dto.FlashcardProgressResponse;
import com.flashcard.srs.dto.FlashcardRateRequest;
import com.flashcard.srs.dto.FlashcardStatsResponse;
import com.flashcard.srs.dto.FlashcardVaultPageResponse;
import com.flashcard.srs.model.UserFlashcardProgress;
import com.flashcard.srs.provider.FlashcardProgressDataProvider;
import com.flashcard.srs.service.FlashcardProgressService;
import com.flashcard.srs.service.FlashcardScheduleCalculator;
import com.flashcard.vocabulary.model.Vocabulary;
import com.flashcard.vocabulary.provider.VocabularyDataProvider;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicLong;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.when;

class FlashcardProgressServiceTest {

    private static final Long USER_1 = 1L;
    private static final Long USER_2 = 2L;

    private InMemoryFlashcardProgressDataProvider progressDataProvider;
    private FlashcardScheduleCalculator scheduleCalculator;
    private VocabularyDataProvider vocabularyDataProvider;
    private KnowledgeDataProvider knowledgeDataProvider;
    private FlashcardProgressService service;

    @BeforeEach
    void setUp() {
        progressDataProvider = new InMemoryFlashcardProgressDataProvider();
        scheduleCalculator = new FlashcardScheduleCalculator();
        vocabularyDataProvider = Mockito.mock(VocabularyDataProvider.class);
        knowledgeDataProvider = Mockito.mock(KnowledgeDataProvider.class);

        when(vocabularyDataProvider.getByLevel("N3_COURSE")).thenReturn(List.of());
        when(knowledgeDataProvider.findGrammarByJlpt("N3")).thenReturn(List.of());

        service = new FlashcardProgressService(
                progressDataProvider,
                scheduleCalculator,
                vocabularyDataProvider,
                knowledgeDataProvider
        );
    }

    @Test
    void testUpsertSingleRecordPerUserAndFlashcard() {
        FlashcardRateRequest redReq = createRateRequest("VOCAB:10", "VOCAB", 10L, 1, 1, "Chương 1 - Bài 1", "red");
        FlashcardProgressResponse r1 = service.rateFlashcard(USER_1, redReq);
        Long assignedId = r1.getId();
        assertNotNull(assignedId);
        assertEquals("red", r1.getStatus());
        assertEquals(1, progressDataProvider.findByUserId(USER_1).size());

        FlashcardRateRequest yellowReq = createRateRequest("VOCAB:10", "VOCAB", 10L, 1, 1, "Chương 1 - Bài 1", "yellow");
        FlashcardProgressResponse r2 = service.rateFlashcard(USER_1, yellowReq);
        assertEquals(assignedId, r2.getId());
        assertEquals("yellow", r2.getStatus());
        assertEquals(1, progressDataProvider.findByUserId(USER_1).size());

        FlashcardRateRequest greenReq = createRateRequest("VOCAB:10", "VOCAB", 10L, 1, 1, "Chương 1 - Bài 1", "green");
        FlashcardProgressResponse r3 = service.rateFlashcard(USER_1, greenReq);
        assertEquals(assignedId, r3.getId());
        assertEquals("green", r3.getStatus());
        assertEquals(3, r3.getReviewCount());
        assertEquals(1, r3.getWrongCount());
        assertEquals(1, r3.getCorrectCount());
        assertEquals(1, r3.getConsecutiveCorrect());
        assertEquals(1, progressDataProvider.findByUserId(USER_1).size());
    }

    @Test
    void testUserDataIsolation() {
        Vocabulary vocab10 = createVocab(10L, "本", "ほん", "sách");
        progressDataProvider.putVocab(vocab10);

        service.rateFlashcard(USER_1, createRateRequest("VOCAB:10", "VOCAB", 10L, 1, 1, "Chương 1 - Bài 1", "red"));
        service.rateFlashcard(USER_2, createRateRequest("VOCAB:10", "VOCAB", 10L, 1, 1, "Chương 1 - Bài 1", "green"));

        Map<String, FlashcardProgressResponse> user1Map = service.getProgressMap(USER_1, null, null, null);
        Map<String, FlashcardProgressResponse> user2Map = service.getProgressMap(USER_2, null, null, null);

        assertEquals(1, user1Map.size());
        assertEquals("red", user1Map.get("VOCAB:10").getStatus());
        assertEquals(1, user1Map.get("VOCAB:10").getWrongCount());
        assertEquals(0, user1Map.get("VOCAB:10").getCorrectCount());

        assertEquals(1, user2Map.size());
        assertEquals("green", user2Map.get("VOCAB:10").getStatus());
        assertEquals(0, user2Map.get("VOCAB:10").getWrongCount());
        assertEquals(1, user2Map.get("VOCAB:10").getCorrectCount());
        assertNotEquals(user1Map.get("VOCAB:10").getId(), user2Map.get("VOCAB:10").getId());

        FlashcardVaultPageResponse user1Vault = service.getVaultCards(USER_1, "all", null, null, null, null, 0, 30);
        assertEquals(1, user1Vault.getTotalElements());
        assertEquals("red", user1Vault.getContent().get(0).getProgress().getStatus());

        FlashcardStatsResponse user1Stats = service.getStats(USER_1, null, null);
        assertEquals(1, user1Stats.getTotalLearned());
        assertEquals(1, user1Stats.getRedCount());
        assertEquals(0, user1Stats.getGreenCount());

        FlashcardStatsResponse user2Stats = service.getStats(USER_2, null, null);
        assertEquals(1, user2Stats.getTotalLearned());
        assertEquals(0, user2Stats.getRedCount());
        assertEquals(1, user2Stats.getGreenCount());
    }

    @Test
    void testDeferRedCardsToTomorrowOnlyAffectsRequestingUserRedCards() {
        FlashcardProgressResponse u1Red = service.rateFlashcard(
                USER_1, createRateRequest("VOCAB:10", "VOCAB", 10L, 1, 1, "Chương 1 - Bài 1", "red"));
        FlashcardProgressResponse u1Yellow = service.rateFlashcard(
                USER_1, createRateRequest("VOCAB:11", "VOCAB", 11L, 1, 1, "Chương 1 - Bài 1", "yellow"));
        FlashcardProgressResponse u1Green = service.rateFlashcard(
                USER_1, createRateRequest("VOCAB:12", "VOCAB", 12L, 1, 1, "Chương 1 - Bài 1", "green"));
        FlashcardProgressResponse u2Red = service.rateFlashcard(
                USER_2, createRateRequest("VOCAB:10", "VOCAB", 10L, 1, 1, "Chương 1 - Bài 1", "red"));

        Instant u1YellowBefore = u1Yellow.getNextReviewAt();
        Instant u1GreenBefore = u1Green.getNextReviewAt();
        Instant u2RedBefore = u2Red.getNextReviewAt();

        int deferred = service.deferRedCardsToTomorrow(USER_1, List.of("VOCAB:10", "VOCAB:11", "VOCAB:12"));
        assertEquals(1, deferred);

        UserFlashcardProgress u1RedAfter = progressDataProvider.findByUserIdAndFlashcardId(USER_1, "VOCAB:10").orElseThrow();
        UserFlashcardProgress u1YellowAfter = progressDataProvider.findByUserIdAndFlashcardId(USER_1, "VOCAB:11").orElseThrow();
        UserFlashcardProgress u1GreenAfter = progressDataProvider.findByUserIdAndFlashcardId(USER_1, "VOCAB:12").orElseThrow();
        UserFlashcardProgress u2RedAfter = progressDataProvider.findByUserIdAndFlashcardId(USER_2, "VOCAB:10").orElseThrow();

        Instant expectedTomorrow = scheduleCalculator.nextDayStartVn(Instant.now());
        assertEquals("red", u1RedAfter.getStatus());
        assertEquals(expectedTomorrow, u1RedAfter.getNextReviewAt());
        assertTrue(u1RedAfter.getNextReviewAt().isAfter(u1Red.getNextReviewAt()));

        assertEquals(u1YellowBefore, u1YellowAfter.getNextReviewAt());
        assertEquals(u1GreenBefore, u1GreenAfter.getNextReviewAt());
        assertEquals(u2RedBefore, u2RedAfter.getNextReviewAt());
    }

    @Test
    void testGetVaultCardsFilteringAndPrioritization() {
        Instant now = Instant.now();

        Vocabulary vocab1 = createVocab(1L, "水", "みず", "nước");
        Vocabulary vocab2 = createVocab(2L, "火", "ひ", "lửa");
        GrammarCard grammar3 = createGrammar(3L, "〜てしまう", "lỡ làm gì đó");
        progressDataProvider.putVocab(vocab1);
        progressDataProvider.putVocab(vocab2);
        progressDataProvider.putGrammar(grammar3);

        // Card 1: GREEN due (nextReviewAt in past), Chapter 1 Lesson 1, VOCAB
        saveDirect(USER_1, "VOCAB:1", "VOCAB", 1L, 1, 1, "Chương 1 - Bài 1",
                "green", 1, 1, 0, 1, now.minus(4, ChronoUnit.DAYS), now.minus(1, ChronoUnit.HOURS));
        // Card 2: YELLOW due (nextReviewAt in past), Chapter 1 Lesson 2, VOCAB
        saveDirect(USER_1, "VOCAB:2", "VOCAB", 2L, 1, 2, "Chương 1 - Bài 2",
                "yellow", 1, 0, 0, 0, now.minus(2, ChronoUnit.DAYS), now.minus(30, ChronoUnit.MINUTES));
        // Card 3: RED due (nextReviewAt in past), Chapter 2 Lesson 3, GRAMMAR
        saveDirect(USER_1, "GRAMMAR:3", "GRAMMAR", 3L, 2, 3, "Chương 2 - Bài 3",
                "red", 2, 0, 2, 0, now.minus(1, ChronoUnit.HOURS), now.minus(5, ChronoUnit.MINUTES));
        // Card 4: GREEN NOT due (future), Chapter 1 Lesson 1, VOCAB
        saveDirect(USER_1, "VOCAB:4", "VOCAB", 4L, 1, 1, "Chương 1 - Bài 1",
                "green", 2, 2, 0, 2, now, now.plus(7, ChronoUnit.DAYS));

        // bucket=due -> only nextReviewAt <= now, ordered RED -> YELLOW -> GREEN
        FlashcardVaultPageResponse duePage = service.getVaultCards(USER_1, "due", null, null, null, null, 0, 30);
        assertEquals(3, duePage.getTotalElements());
        assertEquals("GRAMMAR:3", duePage.getContent().get(0).getProgress().getFlashcardId());
        assertEquals("VOCAB:2", duePage.getContent().get(1).getProgress().getFlashcardId());
        assertEquals("VOCAB:1", duePage.getContent().get(2).getProgress().getFlashcardId());
        assertEquals("〜てしまう", duePage.getContent().get(0).getCard().getKanji());

        // bucket=red
        FlashcardVaultPageResponse redPage = service.getVaultCards(USER_1, "red", null, null, null, null, 0, 30);
        assertEquals(1, redPage.getTotalElements());
        assertEquals("GRAMMAR:3", redPage.getContent().get(0).getProgress().getFlashcardId());

        // bucket=yellow
        FlashcardVaultPageResponse yellowPage = service.getVaultCards(USER_1, "yellow", null, null, null, null, 0, 30);
        assertEquals(1, yellowPage.getTotalElements());
        assertEquals("VOCAB:2", yellowPage.getContent().get(0).getProgress().getFlashcardId());

        // bucket=green
        FlashcardVaultPageResponse greenPage = service.getVaultCards(USER_1, "green", null, null, null, null, 0, 30);
        assertEquals(2, greenPage.getTotalElements());

        // bucket=red_yellow -> red first then yellow
        FlashcardVaultPageResponse redYellowPage = service.getVaultCards(USER_1, "red_yellow", null, null, null, null, 0, 30);
        assertEquals(2, redYellowPage.getTotalElements());
        assertEquals("red", redYellowPage.getContent().get(0).getProgress().getStatus());
        assertEquals("yellow", redYellowPage.getContent().get(1).getProgress().getStatus());

        // chapterId + lessonId filter
        FlashcardVaultPageResponse lessonPage = service.getVaultCards(USER_1, "all", null, 1, 1, null, 0, 30);
        assertEquals(2, lessonPage.getTotalElements());
        assertTrue(lessonPage.getContent().stream().allMatch(i ->
                Integer.valueOf(1).equals(i.getProgress().getChapterId())
                        && Integer.valueOf(1).equals(i.getProgress().getLessonId())));

        // cardType filter
        FlashcardVaultPageResponse grammarOnly = service.getVaultCards(USER_1, "all", null, null, null, "GRAMMAR", 0, 30);
        assertEquals(1, grammarOnly.getTotalElements());
        assertEquals("GRAMMAR:3", grammarOnly.getContent().get(0).getProgress().getFlashcardId());

        // invalid bucket throws IllegalArgumentException
        assertThrows(IllegalArgumentException.class,
                () -> service.getVaultCards(USER_1, "purple", null, null, null, null, 0, 30));
    }

    @Test
    void testGetStatsComputesAllCountsAndLessonStats() {
        Instant now = Instant.now();

        Vocabulary catalogVocab1 = createVocab(101L, "山", "やま", "núi");
        catalogVocab1.setCategory("Chương 1 - Bài 1");
        Vocabulary catalogVocab2 = createVocab(102L, "川", "かわ", "sông");
        catalogVocab2.setCategory("Chương 1 - Bài 1");
        Vocabulary catalogVocab3 = createVocab(103L, "木", "き", "cây");
        catalogVocab3.setCategory("Chương 1 - Bài 1");
        when(vocabularyDataProvider.getByLevel("N3_COURSE")).thenReturn(List.of(catalogVocab1, catalogVocab2, catalogVocab3));

        GrammarCard catalogGrammar = createGrammar(201L, "〜わけだ", "thảo nào");
        catalogGrammar.setWeekName("Chương 1");
        catalogGrammar.setDayName("Bài 1");
        when(knowledgeDataProvider.findGrammarByJlpt("N3")).thenReturn(List.of(catalogGrammar));

        // 2 cards in Chương 1 - Bài 1 (1 reviewed today & future due, 1 reviewed 2 days ago & due)
        saveDirect(USER_1, "VOCAB:101", "VOCAB", 101L, 1, 1, "Chương 1 - Bài 1",
                "green", 1, 1, 0, 1, now, now.plus(3, ChronoUnit.DAYS));
        saveDirect(USER_1, "VOCAB:102", "VOCAB", 102L, 1, 1, "Chương 1 - Bài 1",
                "yellow", 1, 0, 0, 0, now.minus(2, ChronoUnit.DAYS), now.minus(1, ChronoUnit.DAYS));

        // 1 RED card in Chương 2 - Bài 1 reviewed today & due now
        saveDirect(USER_1, "VOCAB:103", "VOCAB", 103L, 2, 1, "Chương 2 - Bài 1",
                "red", 1, 0, 1, 0, now, now.minus(5, ChronoUnit.MINUTES));

        // Noise for USER_2 must not affect USER_1
        saveDirect(USER_2, "VOCAB:101", "VOCAB", 101L, 1, 1, "Chương 1 - Bài 1",
                "green", 1, 1, 0, 1, now, now.minus(1, ChronoUnit.MINUTES));

        FlashcardStatsResponse stats = service.getStats(USER_1, null, null);
        assertEquals(3, stats.getTotalLearned());
        assertEquals(1, stats.getGreenCount());
        assertEquals(1, stats.getYellowCount());
        assertEquals(1, stats.getRedCount());
        assertEquals(2, stats.getRedYellowCount());
        assertEquals(2, stats.getDueTodayCount());
        assertEquals(2, stats.getReviewedTodayCount());

        assertEquals(2, stats.getLessonStats().size());
        FlashcardLessonStatDto lesson1 = stats.getLessonStats().get(0);
        assertEquals(1, lesson1.getChapterId());
        assertEquals(1, lesson1.getLessonId());
        assertEquals(4, lesson1.getTotalCards()); // 3 vocab + 1 grammar from catalog
        assertEquals(2, lesson1.getLearnedCount());
        assertEquals(1, lesson1.getGreenCount());
        assertEquals(1, lesson1.getYellowCount());
        assertEquals(0, lesson1.getRedCount());
        assertEquals(1, lesson1.getDueCount());
        assertEquals(50, lesson1.getCompletionPercent());

        FlashcardLessonStatDto lesson2 = stats.getLessonStats().get(1);
        assertEquals(2, lesson2.getChapterId());
        assertEquals(1, lesson2.getLessonId());
        assertEquals(1, lesson2.getTotalCards());
        assertEquals(1, lesson2.getLearnedCount());
        assertEquals(1, lesson2.getRedCount());
        assertEquals(1, lesson2.getDueCount());
        assertEquals(100, lesson2.getCompletionPercent());
    }

    @Test
    void testRedStatusIsNotAutoConvertedToGreenWhenNextReviewAtIsInPast() {
        Instant now = Instant.now();
        saveDirect(USER_1, "VOCAB:99", "VOCAB", 99L, 1, 1, "Chương 1 - Bài 1",
                "red", 3, 0, 3, 0, now.minus(3, ChronoUnit.DAYS), now.minus(2, ChronoUnit.DAYS));

        Map<String, FlashcardProgressResponse> map = service.getProgressMap(USER_1, null, null, null);
        assertEquals("red", map.get("VOCAB:99").getStatus());

        FlashcardVaultPageResponse dueVault = service.getVaultCards(USER_1, "due", null, null, null, null, 0, 30);
        assertEquals(1, dueVault.getTotalElements());
        assertEquals("red", dueVault.getContent().get(0).getProgress().getStatus());

        FlashcardVaultPageResponse redVault = service.getVaultCards(USER_1, "red", null, null, null, null, 0, 30);
        assertEquals(1, redVault.getTotalElements());

        FlashcardVaultPageResponse greenVault = service.getVaultCards(USER_1, "green", null, null, null, null, 0, 30);
        assertEquals(0, greenVault.getTotalElements());

        FlashcardStatsResponse stats = service.getStats(USER_1, null, null);
        assertEquals(1, stats.getRedCount());
        assertEquals(0, stats.getGreenCount());
        assertEquals(1, stats.getDueTodayCount());
    }

    private FlashcardRateRequest createRateRequest(String flashcardId, String cardType, Long sourceId,
                                                   Integer chapterId, Integer lessonId, String lessonLabel, String status) {
        FlashcardRateRequest req = new FlashcardRateRequest();
        req.setFlashcardId(flashcardId);
        req.setCardType(cardType);
        req.setSourceId(sourceId);
        req.setChapterId(chapterId);
        req.setLessonId(lessonId);
        req.setLessonLabel(lessonLabel);
        req.setStatus(status);
        return req;
    }

    private UserFlashcardProgress saveDirect(Long userId, String flashcardId, String cardType, Long sourceId,
                                             Integer chapterId, Integer lessonId, String lessonLabel,
                                             String status, int reviewCount, int correctCount, int wrongCount,
                                             int consecutiveCorrect, Instant lastReviewedAt, Instant nextReviewAt) {
        UserFlashcardProgress p = new UserFlashcardProgress();
        p.setUserId(userId);
        p.setFlashcardId(flashcardId);
        p.setCardType(cardType);
        p.setSourceId(sourceId);
        p.setChapterId(chapterId);
        p.setLessonId(lessonId);
        p.setLessonLabel(lessonLabel);
        p.setStatus(status);
        p.setReviewCount(reviewCount);
        p.setCorrectCount(correctCount);
        p.setWrongCount(wrongCount);
        p.setConsecutiveCorrect(consecutiveCorrect);
        p.setLastReviewedAt(lastReviewedAt);
        p.setNextReviewAt(nextReviewAt);
        p.setCreatedAt(lastReviewedAt != null ? lastReviewedAt : Instant.now());
        p.setUpdatedAt(lastReviewedAt != null ? lastReviewedAt : Instant.now());
        return progressDataProvider.save(p);
    }

    private Vocabulary createVocab(Long id, String kanji, String hiragana, String meaning) {
        Vocabulary v = new Vocabulary();
        v.setId(id);
        v.setKanji(kanji);
        v.setHiragana(hiragana);
        v.setMeaning(meaning);
        return v;
    }

    private GrammarCard createGrammar(Long id, String grammar, String meaning) {
        GrammarCard g = new GrammarCard();
        g.setId(id);
        g.setGrammar(grammar);
        g.setMeaning(meaning);
        g.setJlpt("N3");
        return g;
    }

    private static class InMemoryFlashcardProgressDataProvider implements FlashcardProgressDataProvider {

        private final AtomicLong seq = new AtomicLong(1);
        private final Map<Long, UserFlashcardProgress> store = new LinkedHashMap<>();
        private final Map<Long, Vocabulary> vocabStore = new HashMap<>();
        private final Map<Long, GrammarCard> grammarStore = new HashMap<>();

        void putVocab(Vocabulary v) {
            vocabStore.put(v.getId(), v);
        }

        void putGrammar(GrammarCard g) {
            grammarStore.put(g.getId(), g);
        }

        @Override
        public Optional<UserFlashcardProgress> findByUserIdAndFlashcardId(Long userId, String flashcardId) {
            return store.values().stream()
                    .filter(p -> Objects.equals(p.getUserId(), userId) && Objects.equals(p.getFlashcardId(), flashcardId))
                    .findFirst();
        }

        @Override
        public List<UserFlashcardProgress> findByUserId(Long userId) {
            return store.values().stream()
                    .filter(p -> Objects.equals(p.getUserId(), userId))
                    .toList();
        }

        @Override
        public List<UserFlashcardProgress> findByUserIdAndChapterIdAndLessonId(Long userId, Integer chapterId, Integer lessonId) {
            return store.values().stream()
                    .filter(p -> Objects.equals(p.getUserId(), userId)
                            && Objects.equals(p.getChapterId(), chapterId)
                            && Objects.equals(p.getLessonId(), lessonId))
                    .toList();
        }

        @Override
        public List<UserFlashcardProgress> findByUserIdAndFlashcardIdIn(Long userId, Collection<String> flashcardIds) {
            return store.values().stream()
                    .filter(p -> Objects.equals(p.getUserId(), userId) && flashcardIds.contains(p.getFlashcardId()))
                    .toList();
        }

        @Override
        public UserFlashcardProgress save(UserFlashcardProgress progress) {
            if (progress.getId() == null) {
                Optional<UserFlashcardProgress> existing = findByUserIdAndFlashcardId(progress.getUserId(), progress.getFlashcardId());
                if (existing.isPresent()) {
                    throw new IllegalStateException("Duplicate (userId, flashcardId): " + progress.getUserId() + ", " + progress.getFlashcardId());
                }
                progress.setId(seq.getAndIncrement());
            }
            store.put(progress.getId(), progress);
            return progress;
        }

        @Override
        public List<UserFlashcardProgress> saveAll(List<UserFlashcardProgress> items) {
            List<UserFlashcardProgress> saved = new ArrayList<>();
            for (UserFlashcardProgress item : items) {
                saved.add(save(item));
            }
            return saved;
        }

        @Override
        public Map<Long, Vocabulary> findVocabulariesByIds(Collection<Long> ids) {
            Map<Long, Vocabulary> result = new HashMap<>();
            for (Long id : ids) {
                if (vocabStore.containsKey(id)) {
                    result.put(id, vocabStore.get(id));
                }
            }
            return result;
        }

        @Override
        public Map<Long, GrammarCard> findGrammarCardsByIds(Collection<Long> ids) {
            Map<Long, GrammarCard> result = new HashMap<>();
            for (Long id : ids) {
                if (grammarStore.containsKey(id)) {
                    result.put(id, grammarStore.get(id));
                }
            }
            return result;
        }
    }
}
