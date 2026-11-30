package com.flashcard.srs.service;

import com.flashcard.knowledge.model.GrammarCard;
import com.flashcard.knowledge.provider.KnowledgeDataProvider;
import com.flashcard.srs.dto.FlashcardLessonStatDto;
import com.flashcard.srs.dto.FlashcardProgressResponse;
import com.flashcard.srs.dto.FlashcardRateRequest;
import com.flashcard.srs.dto.FlashcardStatsResponse;
import com.flashcard.srs.dto.FlashcardVaultCardDto;
import com.flashcard.srs.dto.FlashcardVaultItemResponse;
import com.flashcard.srs.dto.FlashcardVaultPageResponse;
import com.flashcard.srs.model.FlashcardColorStatus;
import com.flashcard.srs.model.UserFlashcardProgress;
import com.flashcard.srs.provider.FlashcardProgressDataProvider;
import com.flashcard.vocabulary.model.Vocabulary;
import com.flashcard.vocabulary.provider.VocabularyDataProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Service
public class FlashcardProgressService {

    private static final Pattern CHAPTER_PATTERN = Pattern.compile("Ch[uư][oơ]ng\\s*(\\d+)", Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
    private static final Pattern LESSON_PATTERN = Pattern.compile("B[aà]i\\s*(\\d+)", Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
    private static final long CATALOG_TOTALS_TTL_MS = 15 * 60 * 1000L;

    private final FlashcardProgressDataProvider progressDataProvider;
    private final FlashcardScheduleCalculator scheduleCalculator;
    private final VocabularyDataProvider vocabularyDataProvider;
    private final KnowledgeDataProvider knowledgeDataProvider;
    private volatile CachedCatalogTotals cachedCatalogTotals;

    @Autowired
    public FlashcardProgressService(FlashcardProgressDataProvider progressDataProvider,
                                    FlashcardScheduleCalculator scheduleCalculator,
                                    VocabularyDataProvider vocabularyDataProvider,
                                    KnowledgeDataProvider knowledgeDataProvider) {
        this.progressDataProvider = progressDataProvider;
        this.scheduleCalculator = scheduleCalculator;
        this.vocabularyDataProvider = vocabularyDataProvider;
        this.knowledgeDataProvider = knowledgeDataProvider;
    }

    @jakarta.annotation.PostConstruct
    public void warmupCatalogTotals() {
        CompletableFuture.runAsync(() -> {
            try {
                computeN3LessonCatalogTotals();
            } catch (Exception ignored) {
                // Warmup best-effort only
            }
        });
    }

    @Transactional
    public FlashcardProgressResponse rateFlashcard(Long userId, FlashcardRateRequest req) {
        if (userId == null) {
            throw new IllegalArgumentException("User must be authenticated");
        }
        if (req == null) {
            throw new IllegalArgumentException("Request body must not be null");
        }
        if (req.getFlashcardId() == null || req.getFlashcardId().isBlank()) {
            throw new IllegalArgumentException("flashcardId is required");
        }
        if (req.getSourceId() == null) {
            throw new IllegalArgumentException("sourceId is required");
        }

        String flashcardId = req.getFlashcardId().trim();
        FlashcardColorStatus status = FlashcardColorStatus.fromString(req.getStatus());
        String cardType = normalizeCardType(req.getCardType());
        Long sourceId = req.getSourceId();

        UserFlashcardProgress progress = progressDataProvider.findByUserIdAndFlashcardId(userId, flashcardId)
                .orElseGet(() -> {
                    UserFlashcardProgress created = new UserFlashcardProgress();
                    created.setUserId(userId);
                    created.setFlashcardId(flashcardId);
                    created.setCardType(cardType);
                    created.setSourceId(sourceId);
                    return created;
                });

        progress.setCardType(cardType);
        progress.setSourceId(sourceId);

        LessonMetadata resolved = resolveLessonMetadata(
                cardType,
                sourceId,
                req.getChapterId() != null ? req.getChapterId() : progress.getChapterId(),
                req.getLessonId() != null ? req.getLessonId() : progress.getLessonId(),
                firstNonBlank(req.getLessonLabel(), progress.getLessonLabel())
        );
        progress.setChapterId(resolved.chapterId());
        progress.setLessonId(resolved.lessonId());
        progress.setLessonLabel(resolved.lessonLabel());

        Instant now = Instant.now();
        scheduleCalculator.applyRating(progress, status, now);

        UserFlashcardProgress saved = progressDataProvider.save(progress);
        return toProgressResponse(saved, now);
    }

    @Transactional
    public int deferRedCardsToTomorrow(Long userId, List<String> flashcardIds) {
        if (userId == null || flashcardIds == null || flashcardIds.isEmpty()) {
            return 0;
        }
        List<String> cleanIds = flashcardIds.stream()
                .filter(Objects::nonNull)
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .distinct()
                .toList();
        if (cleanIds.isEmpty()) {
            return 0;
        }

        List<UserFlashcardProgress> records = progressDataProvider.findByUserIdAndFlashcardIdIn(userId, cleanIds);
        Instant now = Instant.now();
        Instant tomorrowStart = scheduleCalculator.nextDayStartVn(now);
        List<UserFlashcardProgress> toUpdate = new ArrayList<>();

        for (UserFlashcardProgress progress : records) {
            if (FlashcardColorStatus.RED.toCode().equalsIgnoreCase(progress.getStatus())) {
                if (progress.getNextReviewAt() == null || progress.getNextReviewAt().isBefore(tomorrowStart)) {
                    progress.setNextReviewAt(tomorrowStart);
                    progress.setUpdatedAt(now);
                    toUpdate.add(progress);
                }
            }
        }

        if (!toUpdate.isEmpty()) {
            progressDataProvider.saveAll(toUpdate);
        }
        return toUpdate.size();
    }

    @Transactional(readOnly = true)
    public Map<String, FlashcardProgressResponse> getProgressMap(Long userId, Integer chapterId, Integer lessonId, List<String> flashcardIds) {
        if (userId == null) {
            return Collections.emptyMap();
        }
        List<UserFlashcardProgress> records;
        if (flashcardIds != null && !flashcardIds.isEmpty()) {
            List<String> cleanIds = flashcardIds.stream()
                    .filter(Objects::nonNull)
                    .map(String::trim)
                    .filter(s -> !s.isEmpty())
                    .distinct()
                    .toList();
            if (cleanIds.isEmpty()) {
                return Collections.emptyMap();
            }
            records = progressDataProvider.findByUserIdAndFlashcardIdIn(userId, cleanIds);
        } else if (chapterId != null && lessonId != null) {
            records = progressDataProvider.findByUserIdAndChapterIdAndLessonId(userId, chapterId, lessonId);
        } else {
            records = progressDataProvider.findByUserId(userId);
        }

        Instant now = Instant.now();
        Map<String, FlashcardProgressResponse> result = new LinkedHashMap<>();
        for (UserFlashcardProgress p : records) {
            if (chapterId != null && !chapterId.equals(p.getChapterId())) {
                continue;
            }
            if (lessonId != null && !lessonId.equals(p.getLessonId())) {
                continue;
            }
            if (p.getFlashcardId() != null) {
                result.put(p.getFlashcardId(), toProgressResponse(p, now));
            }
        }
        return result;
    }

    @Transactional(readOnly = true)
    public FlashcardVaultPageResponse getVaultCards(Long userId,
                                                    String bucket,
                                                    String status,
                                                    Integer chapterId,
                                                    Integer lessonId,
                                                    String cardType,
                                                    int page,
                                                    int size) {
        if (userId == null) {
            throw new IllegalArgumentException("User must be authenticated");
        }
        String normalizedBucket = (bucket == null || bucket.isBlank())
                ? "all"
                : bucket.trim().toLowerCase(Locale.ROOT);
        validateBucket(normalizedBucket);

        FlashcardColorStatus statusFilter = (status != null && !status.isBlank())
                ? FlashcardColorStatus.fromString(status)
                : null;
        String cardTypeFilter = (cardType != null && !cardType.isBlank())
                ? cardType.trim().toUpperCase(Locale.ROOT)
                : null;

        List<UserFlashcardProgress> rawList = (chapterId != null && lessonId != null)
                ? progressDataProvider.findByUserIdAndChapterIdAndLessonId(userId, chapterId, lessonId)
                : progressDataProvider.findByUserId(userId);

        Instant now = Instant.now();
        List<UserFlashcardProgress> filtered = new ArrayList<>();
        for (UserFlashcardProgress p : rawList) {
            if (!matchesBucket(p, normalizedBucket, now)) {
                continue;
            }
            if (statusFilter != null && !statusFilter.toCode().equalsIgnoreCase(p.getStatus())) {
                continue;
            }
            if (chapterId != null && !chapterId.equals(p.getChapterId())) {
                continue;
            }
            if (lessonId != null && !lessonId.equals(p.getLessonId())) {
                continue;
            }
            if (cardTypeFilter != null && !cardTypeFilter.equalsIgnoreCase(p.getCardType())) {
                continue;
            }
            filtered.add(p);
        }

        boolean prioritizeColor = "due".equals(normalizedBucket) || "red_yellow".equals(normalizedBucket);
        filtered.sort(buildVaultComparator(prioritizeColor));

        int safePage = Math.max(page, 0);
        int safeSize = Math.min(Math.max(size, 1), 200);
        long totalElements = filtered.size();
        int totalPages = totalElements == 0 ? 0 : (int) Math.ceil((double) totalElements / safeSize);

        int fromIndex = safePage * safeSize;
        List<UserFlashcardProgress> slice;
        if (fromIndex >= filtered.size()) {
            slice = Collections.emptyList();
        } else {
            int toIndex = Math.min(fromIndex + safeSize, filtered.size());
            slice = filtered.subList(fromIndex, toIndex);
        }

        List<FlashcardVaultItemResponse> items = hydrateVaultItems(slice, now);
        return new FlashcardVaultPageResponse(items, safePage, safeSize, totalElements, totalPages);
    }

    @Transactional(readOnly = true)
    public FlashcardStatsResponse getStats(Long userId, Integer chapterId, Integer lessonId) {
        if (userId == null) {
            throw new IllegalArgumentException("User must be authenticated");
        }
        Instant now = Instant.now();
        LocalDate todayVn = ZonedDateTime.ofInstant(now, FlashcardScheduleCalculator.VN_ZONE).toLocalDate();
        Instant todayStart = todayVn.atStartOfDay(FlashcardScheduleCalculator.VN_ZONE).toInstant();
        Instant tomorrowStart = todayVn.plusDays(1).atStartOfDay(FlashcardScheduleCalculator.VN_ZONE).toInstant();

        List<UserFlashcardProgress> rawList = (chapterId != null && lessonId != null)
                ? progressDataProvider.findByUserIdAndChapterIdAndLessonId(userId, chapterId, lessonId)
                : progressDataProvider.findByUserId(userId);

        List<UserFlashcardProgress> filtered = new ArrayList<>();
        for (UserFlashcardProgress p : rawList) {
            if (chapterId != null && !chapterId.equals(p.getChapterId())) {
                continue;
            }
            if (lessonId != null && !lessonId.equals(p.getLessonId())) {
                continue;
            }
            filtered.add(p);
        }

        long greenCount = 0;
        long yellowCount = 0;
        long redCount = 0;
        long dueTodayCount = 0;
        long reviewedTodayCount = 0;

        Map<LessonKey, List<UserFlashcardProgress>> byLesson = new HashMap<>();
        for (UserFlashcardProgress p : filtered) {
            if (FlashcardColorStatus.GREEN.toCode().equalsIgnoreCase(p.getStatus())) {
                greenCount++;
            } else if (FlashcardColorStatus.YELLOW.toCode().equalsIgnoreCase(p.getStatus())) {
                yellowCount++;
            } else if (FlashcardColorStatus.RED.toCode().equalsIgnoreCase(p.getStatus())) {
                redCount++;
            }
            if (p.getNextReviewAt() != null && !p.getNextReviewAt().isAfter(now)) {
                dueTodayCount++;
            }
            if (p.getLastReviewedAt() != null
                    && !p.getLastReviewedAt().isBefore(todayStart)
                    && p.getLastReviewedAt().isBefore(tomorrowStart)) {
                reviewedTodayCount++;
            }
            LessonKey key = new LessonKey(p.getChapterId(), p.getLessonId());
            byLesson.computeIfAbsent(key, k -> new ArrayList<>()).add(p);
        }

        Map<LessonKey, Integer> catalogTotals = computeN3LessonCatalogTotals();
        List<FlashcardLessonStatDto> lessonStats = new ArrayList<>();

        for (Map.Entry<LessonKey, List<UserFlashcardProgress>> entry : byLesson.entrySet()) {
            LessonKey key = entry.getKey();
            List<UserFlashcardProgress> group = entry.getValue();

            int lGreen = 0;
            int lYellow = 0;
            int lRed = 0;
            int lDue = 0;
            String label = null;

            for (UserFlashcardProgress p : group) {
                if (label == null && p.getLessonLabel() != null && !p.getLessonLabel().isBlank()) {
                    label = p.getLessonLabel();
                }
                if (FlashcardColorStatus.GREEN.toCode().equalsIgnoreCase(p.getStatus())) {
                    lGreen++;
                } else if (FlashcardColorStatus.YELLOW.toCode().equalsIgnoreCase(p.getStatus())) {
                    lYellow++;
                } else if (FlashcardColorStatus.RED.toCode().equalsIgnoreCase(p.getStatus())) {
                    lRed++;
                }
                if (p.getNextReviewAt() != null && !p.getNextReviewAt().isAfter(now)) {
                    lDue++;
                }
            }

            if (label == null) {
                label = buildFallbackLabel(key.chapterId(), key.lessonId());
            }

            int learnedCount = group.size();
            int catalogCount = catalogTotals.getOrDefault(key, 0);
            int totalCards = Math.max(catalogCount, learnedCount);
            int completionPercent = totalCards > 0
                    ? Math.min(100, (int) Math.round((learnedCount * 100.0) / totalCards))
                    : 0;

            FlashcardLessonStatDto stat = new FlashcardLessonStatDto();
            stat.setChapterId(key.chapterId());
            stat.setLessonId(key.lessonId());
            stat.setLessonLabel(label);
            stat.setTotalCards(totalCards);
            stat.setLearnedCount(learnedCount);
            stat.setGreenCount(lGreen);
            stat.setYellowCount(lYellow);
            stat.setRedCount(lRed);
            stat.setDueCount(lDue);
            stat.setCompletionPercent(completionPercent);
            lessonStats.add(stat);
        }

        lessonStats.sort(Comparator
                .comparing(FlashcardLessonStatDto::getChapterId, Comparator.nullsLast(Integer::compareTo))
                .thenComparing(FlashcardLessonStatDto::getLessonId, Comparator.nullsLast(Integer::compareTo))
                .thenComparing(FlashcardLessonStatDto::getLessonLabel, Comparator.nullsLast(String::compareTo)));

        FlashcardStatsResponse response = new FlashcardStatsResponse();
        response.setTotalLearned(filtered.size());
        response.setGreenCount(greenCount);
        response.setYellowCount(yellowCount);
        response.setRedCount(redCount);
        response.setDueTodayCount(dueTodayCount);
        response.setReviewedTodayCount(reviewedTodayCount);
        response.setRedYellowCount(redCount + yellowCount);
        response.setLessonStats(lessonStats);
        return response;
    }

    private List<FlashcardVaultItemResponse> hydrateVaultItems(List<UserFlashcardProgress> slice, Instant now) {
        if (slice.isEmpty()) {
            return Collections.emptyList();
        }
        Set<Long> vocabIds = new HashSet<>();
        Set<Long> grammarIds = new HashSet<>();

        for (UserFlashcardProgress p : slice) {
            if (p.getSourceId() == null) {
                continue;
            }
            if ("GRAMMAR".equalsIgnoreCase(p.getCardType())) {
                grammarIds.add(p.getSourceId());
            } else {
                vocabIds.add(p.getSourceId());
            }
        }

        Map<Long, Vocabulary> vocabMap = progressDataProvider.findVocabulariesByIds(vocabIds);
        Map<Long, GrammarCard> grammarMap = progressDataProvider.findGrammarCardsByIds(grammarIds);

        List<FlashcardVaultItemResponse> items = new ArrayList<>(slice.size());
        for (UserFlashcardProgress p : slice) {
            FlashcardProgressResponse progressDto = toProgressResponse(p, now);
            FlashcardVaultCardDto cardDto = toVaultCardDto(p, vocabMap, grammarMap);
            items.add(new FlashcardVaultItemResponse(progressDto, cardDto));
        }
        return items;
    }

    private FlashcardVaultCardDto toVaultCardDto(UserFlashcardProgress p,
                                                 Map<Long, Vocabulary> vocabMap,
                                                 Map<Long, GrammarCard> grammarMap) {
        FlashcardVaultCardDto dto = new FlashcardVaultCardDto();
        dto.setId(p.getSourceId());
        dto.setFlashcardId(p.getFlashcardId());
        dto.setCardType(p.getCardType());
        dto.setChapterId(p.getChapterId());
        dto.setLessonId(p.getLessonId());
        dto.setLessonLabel(p.getLessonLabel());

        if ("GRAMMAR".equalsIgnoreCase(p.getCardType())) {
            GrammarCard g = p.getSourceId() != null ? grammarMap.get(p.getSourceId()) : null;
            if (g != null) {
                dto.setKanji(g.getGrammar());
                dto.setHiragana(g.getFormation());
                dto.setMeaning(g.getMeaning());
                dto.setLevel(g.getJlpt());
                dto.setCategory(firstNonBlank(p.getLessonLabel(), joinNonBlank(g.getWeekName(), g.getDayName())));
                dto.setSampleSentence(g.getExamples());
                dto.setExampleSentences(g.getExamples());
                dto.setFormation(g.getFormation());
                dto.setUsageGuide(firstNonBlank(g.getUsageGuide(), g.getUsageDesc()));
                dto.setMnemonic(g.getDifference());
            }
        } else {
            Vocabulary v = p.getSourceId() != null ? vocabMap.get(p.getSourceId()) : null;
            if (v != null) {
                dto.setKanji(v.getKanji());
                dto.setHiragana(v.getHiragana());
                dto.setRomaji(v.getRomaji());
                dto.setMeaning(v.getMeaning());
                dto.setHanViet(v.getHanViet());
                dto.setWordType(v.getWordType());
                dto.setLevel(v.getLevel());
                dto.setCategory(v.getCategory());
                dto.setSampleSentence(v.getSampleSentence());
                dto.setMnemonic(v.getMnemonic());
                dto.setExampleSentences(v.getExampleSentences());
                dto.setUsageGuide(v.getUsageGuide());
            }
        }
        return dto;
    }

    private FlashcardProgressResponse toProgressResponse(UserFlashcardProgress p, Instant now) {
        FlashcardProgressResponse dto = new FlashcardProgressResponse();
        dto.setId(p.getId());
        dto.setFlashcardId(p.getFlashcardId());
        dto.setCardType(p.getCardType());
        dto.setSourceId(p.getSourceId());
        dto.setChapterId(p.getChapterId());
        dto.setLessonId(p.getLessonId());
        dto.setLessonLabel(p.getLessonLabel());
        dto.setStatus(p.getStatus());
        dto.setReviewCount(p.getReviewCount());
        dto.setCorrectCount(p.getCorrectCount());
        dto.setWrongCount(p.getWrongCount());
        dto.setConsecutiveCorrect(p.getConsecutiveCorrect());
        dto.setLastReviewedAt(p.getLastReviewedAt());
        dto.setNextReviewAt(p.getNextReviewAt());
        dto.setNextIntervalLabel(scheduleCalculator.computeIntervalLabel(p, now));
        return dto;
    }

    private LessonMetadata resolveLessonMetadata(String cardType,
                                                 Long sourceId,
                                                 Integer chapterId,
                                                 Integer lessonId,
                                                 String lessonLabel) {
        Integer resolvedChapter = chapterId;
        Integer resolvedLesson = lessonId;
        String resolvedLabel = lessonLabel;

        boolean needResolve = resolvedChapter == null || resolvedLesson == null
                || resolvedLabel == null || resolvedLabel.isBlank();
        if (needResolve && sourceId != null) {
            if ("GRAMMAR".equalsIgnoreCase(cardType)) {
                GrammarCard grammar = knowledgeDataProvider.findGrammarById(sourceId).orElse(null);
                if (grammar != null) {
                    if (resolvedChapter == null) {
                        resolvedChapter = extractNumber(CHAPTER_PATTERN, grammar.getWeekName());
                    }
                    if (resolvedLesson == null) {
                        resolvedLesson = extractNumber(LESSON_PATTERN, grammar.getDayName());
                    }
                    if (resolvedLabel == null || resolvedLabel.isBlank()) {
                        resolvedLabel = firstNonBlank(
                                buildFallbackLabelIfPresent(resolvedChapter, resolvedLesson),
                                joinNonBlank(grammar.getWeekName(), grammar.getDayName()),
                                grammar.getLessonTitle()
                        );
                    }
                }
            } else {
                Vocabulary vocab = vocabularyDataProvider.getById(sourceId).orElse(null);
                if (vocab != null && vocab.getCategory() != null) {
                    if (resolvedChapter == null) {
                        resolvedChapter = extractNumber(CHAPTER_PATTERN, vocab.getCategory());
                    }
                    if (resolvedLesson == null) {
                        resolvedLesson = extractNumber(LESSON_PATTERN, vocab.getCategory());
                    }
                    if (resolvedLabel == null || resolvedLabel.isBlank()) {
                        resolvedLabel = firstNonBlank(
                                buildFallbackLabelIfPresent(resolvedChapter, resolvedLesson),
                                vocab.getCategory()
                        );
                    }
                }
            }
        }

        if (resolvedLabel == null || resolvedLabel.isBlank()) {
            resolvedLabel = buildFallbackLabelIfPresent(resolvedChapter, resolvedLesson);
        }
        return new LessonMetadata(resolvedChapter, resolvedLesson, resolvedLabel);
    }

    private Map<LessonKey, Integer> computeN3LessonCatalogTotals() {
        long nowMs = System.currentTimeMillis();
        CachedCatalogTotals cached = this.cachedCatalogTotals;
        if (cached != null && (nowMs - cached.loadedAtMs() < CATALOG_TOTALS_TTL_MS)) {
            return cached.totals();
        }

        Map<LessonKey, Integer> totals = new HashMap<>();
        Map<String, Integer> fastCounts = progressDataProvider.countN3CatalogByLessonKey();
        if (fastCounts != null) {
            for (Map.Entry<String, Integer> entry : fastCounts.entrySet()) {
                String[] parts = entry.getKey().split(":");
                if (parts.length == 2) {
                    try {
                        totals.put(new LessonKey(Integer.parseInt(parts[0]), Integer.parseInt(parts[1])), entry.getValue());
                    } catch (NumberFormatException ignored) {
                        // ignore malformed key
                    }
                }
            }
            this.cachedCatalogTotals = new CachedCatalogTotals(Collections.unmodifiableMap(totals), nowMs);
            return this.cachedCatalogTotals.totals();
        }

        List<Vocabulary> n3Vocabs = vocabularyDataProvider.getByLevel("N3_COURSE");
        if (n3Vocabs != null) {
            for (Vocabulary v : n3Vocabs) {
                if (v == null || v.getCategory() == null) {
                    continue;
                }
                Integer c = extractNumber(CHAPTER_PATTERN, v.getCategory());
                Integer l = extractNumber(LESSON_PATTERN, v.getCategory());
                if (c != null && l != null) {
                    totals.merge(new LessonKey(c, l), 1, Integer::sum);
                }
            }
        }
        List<GrammarCard> n3Grammars = knowledgeDataProvider.findGrammarByJlpt("N3");
        if (n3Grammars != null) {
            for (GrammarCard g : n3Grammars) {
                if (g == null) {
                    continue;
                }
                Integer c = extractNumber(CHAPTER_PATTERN, g.getWeekName());
                Integer l = extractNumber(LESSON_PATTERN, g.getDayName());
                if (c != null && l != null) {
                    totals.merge(new LessonKey(c, l), 1, Integer::sum);
                }
            }
        }
        this.cachedCatalogTotals = new CachedCatalogTotals(Collections.unmodifiableMap(totals), nowMs);
        return this.cachedCatalogTotals.totals();
    }

    private void validateBucket(String bucket) {
        switch (bucket) {
            case "due", "red", "yellow", "green", "red_yellow", "all" -> { }
            default -> throw new IllegalArgumentException("Invalid bucket: " + bucket
                    + ". Expected due, red, yellow, green, red_yellow, or all.");
        }
    }

    private boolean matchesBucket(UserFlashcardProgress p, String bucket, Instant now) {
        return switch (bucket) {
            case "due" -> p.getNextReviewAt() != null && !p.getNextReviewAt().isAfter(now);
            case "red" -> FlashcardColorStatus.RED.toCode().equalsIgnoreCase(p.getStatus());
            case "yellow" -> FlashcardColorStatus.YELLOW.toCode().equalsIgnoreCase(p.getStatus());
            case "green" -> FlashcardColorStatus.GREEN.toCode().equalsIgnoreCase(p.getStatus());
            case "red_yellow" -> FlashcardColorStatus.RED.toCode().equalsIgnoreCase(p.getStatus())
                    || FlashcardColorStatus.YELLOW.toCode().equalsIgnoreCase(p.getStatus());
            case "all" -> true;
            default -> false;
        };
    }

    private Comparator<UserFlashcardProgress> buildVaultComparator(boolean prioritizeColor) {
        if (prioritizeColor) {
            return Comparator
                    .comparingInt((UserFlashcardProgress p) -> statusPriority(p.getStatus()))
                    .thenComparing(UserFlashcardProgress::getNextReviewAt, Comparator.nullsLast(Instant::compareTo))
                    .thenComparing(UserFlashcardProgress::getId, Comparator.nullsLast(Long::compareTo));
        }
        return Comparator
                .comparing(UserFlashcardProgress::getNextReviewAt, Comparator.nullsLast(Instant::compareTo))
                .thenComparingInt(p -> statusPriority(p.getStatus()))
                .thenComparing(UserFlashcardProgress::getId, Comparator.nullsLast(Long::compareTo));
    }

    private int statusPriority(String status) {
        if (FlashcardColorStatus.RED.toCode().equalsIgnoreCase(status)) {
            return 0;
        }
        if (FlashcardColorStatus.YELLOW.toCode().equalsIgnoreCase(status)) {
            return 1;
        }
        if (FlashcardColorStatus.GREEN.toCode().equalsIgnoreCase(status)) {
            return 2;
        }
        return 3;
    }

    private String normalizeCardType(String cardType) {
        if (cardType == null || cardType.isBlank()) {
            return "VOCAB";
        }
        return cardType.trim().toUpperCase(Locale.ROOT);
    }

    private Integer extractNumber(Pattern pattern, String input) {
        if (input == null || input.isBlank()) {
            return null;
        }
        Matcher matcher = pattern.matcher(input);
        if (matcher.find()) {
            try {
                return Integer.parseInt(matcher.group(1));
            } catch (NumberFormatException ignored) {
                return null;
            }
        }
        return null;
    }

    private String buildFallbackLabel(Integer chapterId, Integer lessonId) {
        String built = buildFallbackLabelIfPresent(chapterId, lessonId);
        return built != null ? built : "Khác";
    }

    private String buildFallbackLabelIfPresent(Integer chapterId, Integer lessonId) {
        if (chapterId != null && lessonId != null) {
            return "Chương " + chapterId + " - Bài " + lessonId;
        }
        if (chapterId != null) {
            return "Chương " + chapterId;
        }
        if (lessonId != null) {
            return "Bài " + lessonId;
        }
        return null;
    }

    private String joinNonBlank(String first, String second) {
        boolean hasFirst = first != null && !first.isBlank();
        boolean hasSecond = second != null && !second.isBlank();
        if (hasFirst && hasSecond) {
            return first.trim() + " - " + second.trim();
        }
        if (hasFirst) {
            return first.trim();
        }
        if (hasSecond) {
            return second.trim();
        }
        return null;
    }

    private String firstNonBlank(String... candidates) {
        if (candidates == null) {
            return null;
        }
        for (String c : candidates) {
            if (c != null && !c.isBlank()) {
                return c.trim();
            }
        }
        return null;
    }

    private record LessonKey(Integer chapterId, Integer lessonId) {
    }

    private record LessonMetadata(Integer chapterId, Integer lessonId, String lessonLabel) {
    }

    private record CachedCatalogTotals(Map<LessonKey, Integer> totals, long loadedAtMs) {
    }
}
