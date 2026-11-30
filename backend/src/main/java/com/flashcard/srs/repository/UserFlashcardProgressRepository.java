package com.flashcard.srs.repository;

import com.flashcard.srs.model.UserFlashcardProgress;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

@Repository
public interface UserFlashcardProgressRepository extends JpaRepository<UserFlashcardProgress, Long> {

    Optional<UserFlashcardProgress> findByUserIdAndFlashcardId(Long userId, String flashcardId);

    List<UserFlashcardProgress> findByUserId(Long userId);

    List<UserFlashcardProgress> findByUserIdAndChapterIdAndLessonId(Long userId, Integer chapterId, Integer lessonId);

    List<UserFlashcardProgress> findByUserIdAndFlashcardIdIn(Long userId, Collection<String> flashcardIds);
}
