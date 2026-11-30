package com.flashcard.srs.dto;

public class FlashcardVaultItemResponse {

    private FlashcardProgressResponse progress;
    private FlashcardVaultCardDto card;

    public FlashcardVaultItemResponse() {
    }

    public FlashcardVaultItemResponse(FlashcardProgressResponse progress, FlashcardVaultCardDto card) {
        this.progress = progress;
        this.card = card;
    }

    public FlashcardProgressResponse getProgress() {
        return progress;
    }

    public void setProgress(FlashcardProgressResponse progress) {
        this.progress = progress;
    }

    public FlashcardVaultCardDto getCard() {
        return card;
    }

    public void setCard(FlashcardVaultCardDto card) {
        this.card = card;
    }
}
