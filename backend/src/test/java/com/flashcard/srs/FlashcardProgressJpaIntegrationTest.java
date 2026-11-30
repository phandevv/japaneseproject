package com.flashcard.srs;

import com.flashcard.knowledge.model.GrammarCard;
import com.flashcard.knowledge.repository.GrammarCardRepository;
import com.flashcard.srs.dto.FlashcardProgressResponse;
import com.flashcard.srs.dto.FlashcardRateRequest;
import com.flashcard.srs.dto.FlashcardStatsResponse;
import com.flashcard.srs.dto.FlashcardVaultPageResponse;
import com.flashcard.srs.provider.FlashcardProgressJpaDataProvider;
import com.flashcard.srs.repository.UserFlashcardProgressRepository;
import com.flashcard.srs.service.FlashcardProgressService;
import com.flashcard.user.model.User;
import com.flashcard.user.repository.UserRepository;
import com.flashcard.vocabulary.model.Vocabulary;
import com.flashcard.vocabulary.repository.VocabularyRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
@Transactional
class FlashcardProgressJpaIntegrationTest {

    @Autowired
    private FlashcardProgressService flashcardProgressService;

    @Autowired
    private FlashcardProgressJpaDataProvider jpaDataProvider;

    @Autowired
    private UserFlashcardProgressRepository progressRepository;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private VocabularyRepository vocabularyRepository;

    @Autowired
    private GrammarCardRepository grammarCardRepository;

    @Test
    void testJpaPersistenceUserIsolationAndBatchHydration() {
        assertNotNull(jpaDataProvider);

        User userA = userRepository.save(new User("qa_user_a_" + System.nanoTime(), "secret"));
        User userB = userRepository.save(new User("qa_user_b_" + System.nanoTime(), "secret"));

        Vocabulary vocab = new Vocabulary("記憶", "きおく", "KÝ ỨC", "Trí nhớ", "N", "N3_COURSE", "Tổng ôn N3 - Chương 2 Bài 1");
        vocab = vocabularyRepository.save(vocab);

        GrammarCard grammar = new GrammarCard("～わけではない", "Không hẳn là...", "Dùng để phủ định một phần", "V/A/N + わけではない", "N3");
        grammar.setWeekName("Chương 2");
        grammar.setDayName("Bài 1");
        grammar = grammarCardRepository.save(grammar);

        // User A rates vocab GREEN
        FlashcardRateRequest rateVocab = new FlashcardRateRequest();
        rateVocab.setFlashcardId("VOCAB:" + vocab.getId());
        rateVocab.setCardType("VOCAB");
        rateVocab.setSourceId(vocab.getId());
        rateVocab.setStatus("green");

        FlashcardProgressResponse resA1 = flashcardProgressService.rateFlashcard(userA.getId(), rateVocab);
        assertEquals("green", resA1.getStatus());
        assertEquals(2, resA1.getChapterId());
        assertEquals(1, resA1.getLessonId());
        assertEquals("Chương 2 - Bài 1", resA1.getLessonLabel());

        // Re-rate same card RED by User A -> single row updated (upsert)
        rateVocab.setStatus("red");
        FlashcardProgressResponse resA2 = flashcardProgressService.rateFlashcard(userA.getId(), rateVocab);
        assertEquals(resA1.getId(), resA2.getId());
        assertEquals("red", resA2.getStatus());
        assertEquals(2, resA2.getReviewCount());
        assertEquals(1, progressRepository.findByUserId(userA.getId()).size());

        // User A rates grammar YELLOW
        FlashcardRateRequest rateGrammar = new FlashcardRateRequest();
        rateGrammar.setFlashcardId("GRAMMAR:" + grammar.getId());
        rateGrammar.setCardType("GRAMMAR");
        rateGrammar.setSourceId(grammar.getId());
        rateGrammar.setStatus("yellow");
        flashcardProgressService.rateFlashcard(userA.getId(), rateGrammar);

        // User B rates same vocab GREEN -> isolated from User A
        rateVocab.setStatus("green");
        flashcardProgressService.rateFlashcard(userB.getId(), rateVocab);

        Map<String, FlashcardProgressResponse> mapA = flashcardProgressService.getProgressMap(userA.getId(), 2, 1, null);
        assertEquals(2, mapA.size());
        assertEquals("red", mapA.get("VOCAB:" + vocab.getId()).getStatus());
        assertEquals("yellow", mapA.get("GRAMMAR:" + grammar.getId()).getStatus());

        Map<String, FlashcardProgressResponse> mapB = flashcardProgressService.getProgressMap(userB.getId(), 2, 1, null);
        assertEquals(1, mapB.size());
        assertEquals("green", mapB.get("VOCAB:" + vocab.getId()).getStatus());

        // Batch hydration in Vault
        FlashcardVaultPageResponse vaultRed = flashcardProgressService.getVaultCards(
                userA.getId(), "red", null, 2, 1, null, 0, 20
        );
        assertEquals(1, vaultRed.getTotalElements());
        assertEquals("記憶", vaultRed.getContent().get(0).getCard().getKanji());

        FlashcardStatsResponse statsA = flashcardProgressService.getStats(userA.getId(), null, null);
        assertEquals(2, statsA.getTotalLearned());
        assertEquals(1, statsA.getRedCount());
        assertEquals(1, statsA.getYellowCount());
        assertEquals(0, statsA.getGreenCount());

        // Defer red cards for User A
        int deferred = flashcardProgressService.deferRedCardsToTomorrow(userA.getId(), List.of("VOCAB:" + vocab.getId()));
        assertEquals(1, deferred);
    }
}
