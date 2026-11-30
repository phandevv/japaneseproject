package com.flashcard.srs.provider;

import com.flashcard.knowledge.model.GrammarCard;
import com.flashcard.srs.model.UserFlashcardProgress;
import com.flashcard.vocabulary.model.Vocabulary;

import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Optional;

public interface FlashcardProgressDataProvider {

    Optional<UserFlashcardProgress> findByUserIdAndFlashcardId(Long userId, String flashcardId);

    List<UserFlashcardProgress> findByUserId(Long userId);

    List<UserFlashcardProgress> findByUserIdAndChapterIdAndLessonId(Long userId, Integer chapterId, Integer lessonId);

    List<UserFlashcardProgress> findByUserIdAndFlashcardIdIn(Long userId, Collection<String> flashcardIds);

    UserFlashcardProgress save(UserFlashcardProgress progress);

    List<UserFlashcardProgress> saveAll(List<UserFlashcardProgress> items);

    Map<Long, Vocabulary> findVocabulariesByIds(Collection<Long> ids);

    Map<Long, GrammarCard> findGrammarCardsByIds(Collection<Long> ids);

    default Map<String, Integer> countN3CatalogByLessonKey() {
        return null;
    }
}
