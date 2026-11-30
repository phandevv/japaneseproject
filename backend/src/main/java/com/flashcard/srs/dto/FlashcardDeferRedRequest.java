package com.flashcard.srs.dto;

import java.util.List;

public class FlashcardDeferRedRequest {

    private List<String> flashcardIds;

    public FlashcardDeferRedRequest() {
    }

    public FlashcardDeferRedRequest(List<String> flashcardIds) {
        this.flashcardIds = flashcardIds;
    }

    public List<String> getFlashcardIds() {
        return flashcardIds;
    }

    public void setFlashcardIds(List<String> flashcardIds) {
        this.flashcardIds = flashcardIds;
    }
}
