package com.flashcard.srs.provider;

import com.flashcard.common.service.SequenceGeneratorService;
import com.flashcard.knowledge.document.GrammarCardDoc;
import com.flashcard.knowledge.model.GrammarCard;
import com.flashcard.knowledge.repository.mongo.GrammarCardMongoRepository;
import com.flashcard.srs.document.UserFlashcardProgressDoc;
import com.flashcard.srs.model.UserFlashcardProgress;
import com.flashcard.srs.repository.mongo.UserFlashcardProgressMongoRepository;
import com.flashcard.vocabulary.document.VocabularyDoc;
import com.flashcard.vocabulary.model.Vocabulary;
import com.flashcard.vocabulary.provider.VocabularyMongoDataProvider;
import com.flashcard.vocabulary.repository.mongo.VocabularyMongoRepository;
import org.bson.Document;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

@Component
@ConditionalOnProperty(name = "app.database.type", havingValue = "mongodb")
public class FlashcardProgressMongoDataProvider implements FlashcardProgressDataProvider {

    private static final String SEQUENCE_NAME = "user_flashcard_progress_seq";
    private static final Pattern CHAPTER_PATTERN = Pattern.compile("Ch[uư][oơ]ng\\s*(\\d+)", Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
    private static final Pattern LESSON_PATTERN = Pattern.compile("B[aà]i\\s*(\\d+)", Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);

    private final UserFlashcardProgressMongoRepository progressMongoRepository;
    private final VocabularyMongoRepository vocabularyMongoRepository;
    private final GrammarCardMongoRepository grammarCardMongoRepository;
    private final VocabularyMongoDataProvider vocabularyMongoDataProvider;
    private final SequenceGeneratorService sequenceGeneratorService;
    private final MongoTemplate mongoTemplate;

    @Autowired
    public FlashcardProgressMongoDataProvider(UserFlashcardProgressMongoRepository progressMongoRepository,
                                              VocabularyMongoRepository vocabularyMongoRepository,
                                              GrammarCardMongoRepository grammarCardMongoRepository,
                                              VocabularyMongoDataProvider vocabularyMongoDataProvider,
                                              SequenceGeneratorService sequenceGeneratorService,
                                              MongoTemplate mongoTemplate) {
        this.progressMongoRepository = progressMongoRepository;
        this.vocabularyMongoRepository = vocabularyMongoRepository;
        this.grammarCardMongoRepository = grammarCardMongoRepository;
        this.vocabularyMongoDataProvider = vocabularyMongoDataProvider;
        this.sequenceGeneratorService = sequenceGeneratorService;
        this.mongoTemplate = mongoTemplate;
    }

    @Override
    public Optional<UserFlashcardProgress> findByUserIdAndFlashcardId(Long userId, String flashcardId) {
        if (userId == null || flashcardId == null) {
            return Optional.empty();
        }
        return progressMongoRepository.findByUserIdAndFlashcardId(userId, flashcardId).map(this::toEntity);
    }

    @Override
    public List<UserFlashcardProgress> findByUserId(Long userId) {
        if (userId == null) {
            return Collections.emptyList();
        }
        return progressMongoRepository.findByUserId(userId).stream()
                .map(this::toEntity)
                .collect(Collectors.toList());
    }

    @Override
    public List<UserFlashcardProgress> findByUserIdAndChapterIdAndLessonId(Long userId, Integer chapterId, Integer lessonId) {
        if (userId == null) {
            return Collections.emptyList();
        }
        return progressMongoRepository.findByUserIdAndChapterIdAndLessonId(userId, chapterId, lessonId).stream()
                .map(this::toEntity)
                .collect(Collectors.toList());
    }

    @Override
    public List<UserFlashcardProgress> findByUserIdAndFlashcardIdIn(Long userId, Collection<String> flashcardIds) {
        if (userId == null || flashcardIds == null || flashcardIds.isEmpty()) {
            return Collections.emptyList();
        }
        return progressMongoRepository.findByUserIdAndFlashcardIdIn(userId, flashcardIds).stream()
                .map(this::toEntity)
                .collect(Collectors.toList());
    }

    @Override
    public UserFlashcardProgress save(UserFlashcardProgress progress) {
        UserFlashcardProgressDoc doc = prepareDocForSave(progress);
        UserFlashcardProgressDoc saved = progressMongoRepository.save(doc);
        return toEntity(saved);
    }

    @Override
    public List<UserFlashcardProgress> saveAll(List<UserFlashcardProgress> items) {
        if (items == null || items.isEmpty()) {
            return Collections.emptyList();
        }
        List<UserFlashcardProgressDoc> docs = new ArrayList<>(items.size());
        for (UserFlashcardProgress item : items) {
            docs.add(prepareDocForSave(item));
        }
        return progressMongoRepository.saveAll(docs).stream()
                .map(this::toEntity)
                .collect(Collectors.toList());
    }

    @Override
    public Map<Long, Vocabulary> findVocabulariesByIds(Collection<Long> ids) {
        if (ids == null || ids.isEmpty()) {
            return Collections.emptyMap();
        }
        List<VocabularyDoc> docs = vocabularyMongoRepository.findAllById(ids);
        Map<Long, Vocabulary> map = new HashMap<>();
        for (VocabularyDoc doc : docs) {
            Vocabulary entity = vocabularyMongoDataProvider.toEntity(doc);
            if (entity != null && entity.getId() != null) {
                map.put(entity.getId(), entity);
            }
        }
        return map;
    }

    @Override
    public Map<Long, GrammarCard> findGrammarCardsByIds(Collection<Long> ids) {
        if (ids == null || ids.isEmpty()) {
            return Collections.emptyMap();
        }
        List<GrammarCardDoc> docs = grammarCardMongoRepository.findAllById(ids);
        Map<Long, GrammarCard> map = new HashMap<>();
        for (GrammarCardDoc doc : docs) {
            GrammarCard entity = toGrammarCard(doc);
            if (entity != null && entity.getId() != null) {
                map.put(entity.getId(), entity);
            }
        }
        return map;
    }

    @Override
    public Map<String, Integer> countN3CatalogByLessonKey() {
        Map<String, Integer> totals = new HashMap<>();

        Query vocabQuery = new Query(Criteria.where("level").is("N3_COURSE"));
        vocabQuery.fields().include("category");
        List<Document> vocabDocs = mongoTemplate.find(vocabQuery, Document.class, "vocabularies");
        for (Document doc : vocabDocs) {
            String category = doc.getString("category");
            Integer c = extractNumber(CHAPTER_PATTERN, category);
            Integer l = extractNumber(LESSON_PATTERN, category);
            if (c != null && l != null) {
                totals.merge(c + ":" + l, 1, Integer::sum);
            }
        }

        Query grammarQuery = new Query(Criteria.where("jlpt").is("N3"));
        grammarQuery.fields().include("weekName").include("dayName");
        List<Document> grammarDocs = mongoTemplate.find(grammarQuery, Document.class, "grammar_cards");
        for (Document doc : grammarDocs) {
            Integer c = extractNumber(CHAPTER_PATTERN, doc.getString("weekName"));
            Integer l = extractNumber(LESSON_PATTERN, doc.getString("dayName"));
            if (c != null && l != null) {
                totals.merge(c + ":" + l, 1, Integer::sum);
            }
        }

        return totals;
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

    private UserFlashcardProgressDoc prepareDocForSave(UserFlashcardProgress progress) {
        Instant now = Instant.now();
        if (progress.getCreatedAt() == null) {
            progress.setCreatedAt(now);
        }
        if (progress.getUpdatedAt() == null) {
            progress.setUpdatedAt(now);
        }
        if (progress.getNextReviewAt() == null) {
            progress.setNextReviewAt(now);
        }
        if (progress.getCardType() == null || progress.getCardType().isBlank()) {
            progress.setCardType("VOCAB");
        }

        if (progress.getId() == null) {
            progress.setId(sequenceGeneratorService.generateSequence(SEQUENCE_NAME));
        }
        return toDoc(progress);
    }

    private UserFlashcardProgress toEntity(UserFlashcardProgressDoc doc) {
        if (doc == null) {
            return null;
        }
        UserFlashcardProgress entity = new UserFlashcardProgress();
        entity.setId(doc.getId());
        entity.setUserId(doc.getUserId());
        entity.setFlashcardId(doc.getFlashcardId());
        entity.setCardType(doc.getCardType());
        entity.setSourceId(doc.getSourceId());
        entity.setChapterId(doc.getChapterId());
        entity.setLessonId(doc.getLessonId());
        entity.setLessonLabel(doc.getLessonLabel());
        entity.setStatus(doc.getStatus());
        entity.setReviewCount(doc.getReviewCount());
        entity.setCorrectCount(doc.getCorrectCount());
        entity.setWrongCount(doc.getWrongCount());
        entity.setConsecutiveCorrect(doc.getConsecutiveCorrect());
        entity.setLastReviewedAt(doc.getLastReviewedAt());
        entity.setNextReviewAt(doc.getNextReviewAt());
        entity.setCreatedAt(doc.getCreatedAt());
        entity.setUpdatedAt(doc.getUpdatedAt());
        return entity;
    }

    private UserFlashcardProgressDoc toDoc(UserFlashcardProgress entity) {
        UserFlashcardProgressDoc doc = new UserFlashcardProgressDoc();
        doc.setId(entity.getId());
        updateDocFromEntity(doc, entity);
        return doc;
    }

    private void updateDocFromEntity(UserFlashcardProgressDoc doc, UserFlashcardProgress entity) {
        doc.setUserId(entity.getUserId());
        doc.setFlashcardId(entity.getFlashcardId());
        doc.setCardType(entity.getCardType());
        doc.setSourceId(entity.getSourceId());
        doc.setChapterId(entity.getChapterId());
        doc.setLessonId(entity.getLessonId());
        doc.setLessonLabel(entity.getLessonLabel());
        doc.setStatus(entity.getStatus());
        doc.setReviewCount(entity.getReviewCount());
        doc.setCorrectCount(entity.getCorrectCount());
        doc.setWrongCount(entity.getWrongCount());
        doc.setConsecutiveCorrect(entity.getConsecutiveCorrect());
        doc.setLastReviewedAt(entity.getLastReviewedAt());
        doc.setNextReviewAt(entity.getNextReviewAt());
        doc.setCreatedAt(entity.getCreatedAt());
        doc.setUpdatedAt(entity.getUpdatedAt());
    }

    private GrammarCard toGrammarCard(GrammarCardDoc doc) {
        if (doc == null) {
            return null;
        }
        GrammarCard gc = new GrammarCard();
        gc.setId(doc.getId());
        gc.setGrammar(doc.getGrammar());
        gc.setMeaning(doc.getMeaning());
        gc.setUsageDesc(doc.getUsageDesc());
        gc.setUsageGuide(doc.getUsageGuide());
        gc.setFormation(doc.getFormation());
        gc.setJlpt(doc.getJlpt());
        gc.setSimilarGrammar(doc.getSimilarGrammar());
        gc.setDifference(doc.getDifference());
        gc.setCommonMistakes(doc.getCommonMistakes());
        gc.setExamples(doc.getExamples());
        gc.setReadingPassage(doc.getReadingPassage());
        gc.setQuizzes(doc.getQuizzes());
        gc.setWeekName(doc.getWeekName());
        gc.setDayName(doc.getDayName());
        gc.setLessonTitle(doc.getLessonTitle());
        gc.setCreatedAt(doc.getCreatedAt());
        return gc;
    }
}
