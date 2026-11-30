package com.flashcard.srs.repository.mongo;

import com.flashcard.srs.document.UserFlashcardProgressDoc;
import org.springframework.data.mongodb.repository.MongoRepository;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

@Repository
public interface UserFlashcardProgressMongoRepository extends MongoRepository<UserFlashcardProgressDoc, Long> {

    Optional<UserFlashcardProgressDoc> findByUserIdAndFlashcardId(Long userId, String flashcardId);

    List<UserFlashcardProgressDoc> findByUserId(Long userId);

    List<UserFlashcardProgressDoc> findByUserIdAndChapterIdAndLessonId(Long userId, Integer chapterId, Integer lessonId);

    List<UserFlashcardProgressDoc> findByUserIdAndFlashcardIdIn(Long userId, Collection<String> flashcardIds);
}
