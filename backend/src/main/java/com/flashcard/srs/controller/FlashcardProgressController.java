package com.flashcard.srs.controller;

import com.flashcard.srs.dto.FlashcardDeferRedRequest;
import com.flashcard.srs.dto.FlashcardProgressResponse;
import com.flashcard.srs.dto.FlashcardRateRequest;
import com.flashcard.srs.dto.FlashcardStatsResponse;
import com.flashcard.srs.dto.FlashcardVaultPageResponse;
import com.flashcard.srs.service.FlashcardProgressService;
import com.flashcard.user.model.User;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Collections;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/flashcard-progress")
public class FlashcardProgressController {

    private final FlashcardProgressService flashcardProgressService;

    @Autowired
    public FlashcardProgressController(FlashcardProgressService flashcardProgressService) {
        this.flashcardProgressService = flashcardProgressService;
    }

    @PostMapping("/rate")
    public ResponseEntity<?> rateFlashcard(@AuthenticationPrincipal User user,
                                           @RequestBody FlashcardRateRequest request) {
        if (user == null) {
            return ResponseEntity.status(401).body(Map.of("error", "Unauthorized"));
        }
        try {
            FlashcardProgressResponse response = flashcardProgressService.rateFlashcard(user.getId(), request);
            return ResponseEntity.ok(response);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    @PostMapping("/defer-red")
    public ResponseEntity<?> deferRedCards(@AuthenticationPrincipal User user,
                                           @RequestBody(required = false) FlashcardDeferRedRequest request) {
        if (user == null) {
            return ResponseEntity.status(401).body(Map.of("error", "Unauthorized"));
        }
        List<String> flashcardIds = request != null && request.getFlashcardIds() != null
                ? request.getFlashcardIds()
                : Collections.emptyList();
        int deferredCount = flashcardProgressService.deferRedCardsToTomorrow(user.getId(), flashcardIds);
        return ResponseEntity.ok(Map.of(
                "deferredCount", deferredCount,
                "message", "Deferred red cards to tomorrow"
        ));
    }

    @GetMapping("/map")
    public ResponseEntity<?> getProgressMap(@AuthenticationPrincipal User user,
                                            @RequestParam(required = false) Integer chapterId,
                                            @RequestParam(required = false) Integer lessonId,
                                            @RequestParam(required = false) List<String> flashcardIds) {
        if (user == null) {
            return ResponseEntity.status(401).body(Map.of("error", "Unauthorized"));
        }
        Map<String, FlashcardProgressResponse> map = flashcardProgressService.getProgressMap(
                user.getId(), chapterId, lessonId, flashcardIds
        );
        return ResponseEntity.ok(map);
    }

    @GetMapping("/cards")
    public ResponseEntity<?> getVaultCards(@AuthenticationPrincipal User user,
                                           @RequestParam(defaultValue = "all") String bucket,
                                           @RequestParam(required = false) String status,
                                           @RequestParam(required = false) Integer chapterId,
                                           @RequestParam(required = false) Integer lessonId,
                                           @RequestParam(required = false) String cardType,
                                           @RequestParam(defaultValue = "0") int page,
                                           @RequestParam(defaultValue = "30") int size) {
        if (user == null) {
            return ResponseEntity.status(401).body(Map.of("error", "Unauthorized"));
        }
        try {
            FlashcardVaultPageResponse response = flashcardProgressService.getVaultCards(
                    user.getId(), bucket, status, chapterId, lessonId, cardType, page, size
            );
            return ResponseEntity.ok(response);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    @GetMapping("/stats")
    public ResponseEntity<?> getStats(@AuthenticationPrincipal User user,
                                      @RequestParam(required = false) Integer chapterId,
                                      @RequestParam(required = false) Integer lessonId) {
        if (user == null) {
            return ResponseEntity.status(401).body(Map.of("error", "Unauthorized"));
        }
        FlashcardStatsResponse stats = flashcardProgressService.getStats(user.getId(), chapterId, lessonId);
        return ResponseEntity.ok(stats);
    }
}
