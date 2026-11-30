package com.flashcard.srs.provider;

import com.flashcard.knowledge.model.GrammarCard;
import com.flashcard.knowledge.repository.GrammarCardRepository;
import com.flashcard.srs.model.UserFlashcardProgress;
import com.flashcard.srs.repository.UserFlashcardProgressRepository;
import com.flashcard.vocabulary.model.Vocabulary;
import com.flashcard.vocabulary.repository.VocabularyRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

import java.util.Collection;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

@Component
@ConditionalOnProperty(name = "app.database.type", havingValue = "mysql", matchIfMissing = true)
public class FlashcardProgressJpaDataProvider implements FlashcardProgressDataProvider {

    private final UserFlashcardProgressRepository progressRepository;
    private final VocabularyRepository vocabularyRepository;
    private final GrammarCardRepository grammarCardRepository;

    @Autowired
    public FlashcardProgressJpaDataProvider(UserFlashcardProgressRepository progressRepository,
                                            VocabularyRepository vocabularyRepository,
                                            GrammarCardRepository grammarCardRepository) {
        this.progressRepository = progressRepository;
        this.vocabularyRepository = vocabularyRepository;
        this.grammarCardRepository = grammarCardRepository;
    }

    @Override
    public Optional<UserFlashcardProgress> findByUserIdAndFlashcardId(Long userId, String flashcardId) {
        if (userId == null || flashcardId == null) {
            return Optional.empty();
        }
        return progressRepository.findByUserIdAndFlashcardId(userId, flashcardId);
    }

    @Override
    public List<UserFlashcardProgress> findByUserId(Long userId) {
        if (userId == null) {
            return Collections.emptyList();
        }
        return progressRepository.findByUserId(userId);
    }

    @Override
    public List<UserFlashcardProgress> findByUserIdAndChapterIdAndLessonId(Long userId, Integer chapterId, Integer lessonId) {
        if (userId == null) {
            return Collections.emptyList();
        }
        return progressRepository.findByUserIdAndChapterIdAndLessonId(userId, chapterId, lessonId);
    }

    @Override
    public List<UserFlashcardProgress> findByUserIdAndFlashcardIdIn(Long userId, Collection<String> flashcardIds) {
        if (userId == null || flashcardIds == null || flashcardIds.isEmpty()) {
            return Collections.emptyList();
        }
        return progressRepository.findByUserIdAndFlashcardIdIn(userId, flashcardIds);
    }

    @Override
    public UserFlashcardProgress save(UserFlashcardProgress progress) {
        return progressRepository.save(progress);
    }

    @Override
    public List<UserFlashcardProgress> saveAll(List<UserFlashcardProgress> items) {
        if (items == null || items.isEmpty()) {
            return Collections.emptyList();
        }
        return progressRepository.saveAll(items);
    }

    @Override
    public Map<Long, Vocabulary> findVocabulariesByIds(Collection<Long> ids) {
        if (ids == null || ids.isEmpty()) {
            return Collections.emptyMap();
        }
        List<Vocabulary> list = vocabularyRepository.findAllById(ids);
        Map<Long, Vocabulary> map = new HashMap<>();
        for (Vocabulary v : list) {
            if (v != null && v.getId() != null) {
                map.put(v.getId(), v);
            }
        }
        return map;
    }

    @Override
    public Map<Long, GrammarCard> findGrammarCardsByIds(Collection<Long> ids) {
        if (ids == null || ids.isEmpty()) {
            return Collections.emptyMap();
        }
        List<GrammarCard> list = grammarCardRepository.findAllById(ids);
        Map<Long, GrammarCard> map = new HashMap<>();
        for (GrammarCard g : list) {
            if (g != null && g.getId() != null) {
                map.put(g.getId(), g);
            }
        }
        return map;
    }
}
