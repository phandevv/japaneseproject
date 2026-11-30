package com.flashcard.srs;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import com.flashcard.srs.controller.FlashcardProgressController;
import com.flashcard.srs.dto.FlashcardDeferRedRequest;
import com.flashcard.srs.dto.FlashcardProgressResponse;
import com.flashcard.srs.dto.FlashcardRateRequest;
import com.flashcard.srs.dto.FlashcardStatsResponse;
import com.flashcard.srs.dto.FlashcardVaultCardDto;
import com.flashcard.srs.dto.FlashcardVaultItemResponse;
import com.flashcard.srs.dto.FlashcardVaultPageResponse;
import com.flashcard.srs.service.FlashcardProgressService;
import com.flashcard.user.model.User;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.MediaType;
import org.springframework.http.converter.json.MappingJackson2HttpMessageConverter;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.method.annotation.AuthenticationPrincipalArgumentResolver;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.time.Instant;
import java.util.List;
import java.util.Map;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@ExtendWith(MockitoExtension.class)
class FlashcardProgressControllerTest {

    @Mock
    private FlashcardProgressService flashcardProgressService;

    private MockMvc mockMvc;
    private ObjectMapper objectMapper;
    private User authUser;

    @BeforeEach
    void setUp() {
        FlashcardProgressController controller = new FlashcardProgressController(flashcardProgressService);
        objectMapper = new ObjectMapper()
                .registerModule(new JavaTimeModule())
                .disable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS);

        mockMvc = MockMvcBuilders.standaloneSetup(controller)
                .setCustomArgumentResolvers(new AuthenticationPrincipalArgumentResolver())
                .setMessageConverters(new MappingJackson2HttpMessageConverter(objectMapper))
                .build();

        authUser = new User("learner", "secret");
        authUser.setId(42L);
        SecurityContextHolder.clearContext();
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    private void authenticateUser() {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(authUser, null, List.of())
        );
    }

    @Test
    void testUnauthenticatedRequestsReturn401() throws Exception {
        FlashcardRateRequest req = new FlashcardRateRequest();
        req.setFlashcardId("VOCAB:10");
        req.setSourceId(10L);
        req.setStatus("green");

        mockMvc.perform(post("/api/flashcard-progress/rate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(req)))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error").value("Unauthorized"));

        mockMvc.perform(post("/api/flashcard-progress/defer-red")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new FlashcardDeferRedRequest(List.of("VOCAB:10")))))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(get("/api/flashcard-progress/map"))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(get("/api/flashcard-progress/cards"))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(get("/api/flashcard-progress/stats"))
                .andExpect(status().isUnauthorized());

        verifyNoInteractions(flashcardProgressService);
    }

    @Test
    void testRateFlashcardWithInvalidStatusReturns400() throws Exception {
        authenticateUser();
        FlashcardRateRequest req = new FlashcardRateRequest();
        req.setFlashcardId("VOCAB:10");
        req.setSourceId(10L);
        req.setStatus("blue");

        when(flashcardProgressService.rateFlashcard(eq(42L), any(FlashcardRateRequest.class)))
                .thenThrow(new IllegalArgumentException("Invalid flashcard status: blue"));

        mockMvc.perform(post("/api/flashcard-progress/rate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(req)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Invalid flashcard status: blue"));
    }

    @Test
    void testRateFlashcardSuccess() throws Exception {
        authenticateUser();
        FlashcardRateRequest req = new FlashcardRateRequest();
        req.setFlashcardId("VOCAB:10");
        req.setCardType("VOCAB");
        req.setSourceId(10L);
        req.setChapterId(1);
        req.setLessonId(2);
        req.setStatus("green");

        FlashcardProgressResponse response = new FlashcardProgressResponse();
        response.setId(100L);
        response.setFlashcardId("VOCAB:10");
        response.setCardType("VOCAB");
        response.setSourceId(10L);
        response.setChapterId(1);
        response.setLessonId(2);
        response.setStatus("green");
        response.setReviewCount(1);
        response.setCorrectCount(1);
        response.setConsecutiveCorrect(1);
        response.setNextIntervalLabel("3 ngày");
        response.setNextReviewAt(Instant.parse("2026-05-13T17:00:00Z"));

        when(flashcardProgressService.rateFlashcard(eq(42L), any(FlashcardRateRequest.class)))
                .thenReturn(response);

        mockMvc.perform(post("/api/flashcard-progress/rate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(req)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(100))
                .andExpect(jsonPath("$.flashcardId").value("VOCAB:10"))
                .andExpect(jsonPath("$.status").value("green"))
                .andExpect(jsonPath("$.nextIntervalLabel").value("3 ngày"));

        verify(flashcardProgressService).rateFlashcard(eq(42L), any(FlashcardRateRequest.class));
    }

    @Test
    void testGetProgressMapSuccess() throws Exception {
        authenticateUser();
        FlashcardProgressResponse item = new FlashcardProgressResponse();
        item.setId(5L);
        item.setFlashcardId("VOCAB:10");
        item.setStatus("yellow");

        when(flashcardProgressService.getProgressMap(42L, 1, 2, List.of("VOCAB:10")))
                .thenReturn(Map.of("VOCAB:10", item));

        mockMvc.perform(get("/api/flashcard-progress/map")
                        .param("chapterId", "1")
                        .param("lessonId", "2")
                        .param("flashcardIds", "VOCAB:10"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.['VOCAB:10'].id").value(5))
                .andExpect(jsonPath("$.['VOCAB:10'].status").value("yellow"));

        verify(flashcardProgressService).getProgressMap(42L, 1, 2, List.of("VOCAB:10"));
    }

    @Test
    void testGetVaultCardsSuccessAndInvalidBucketReturns400() throws Exception {
        authenticateUser();
        FlashcardProgressResponse progressDto = new FlashcardProgressResponse();
        progressDto.setFlashcardId("VOCAB:10");
        progressDto.setStatus("red");

        FlashcardVaultCardDto cardDto = new FlashcardVaultCardDto();
        cardDto.setId(10L);
        cardDto.setFlashcardId("VOCAB:10");
        cardDto.setKanji("本");
        cardDto.setMeaning("sách");

        FlashcardVaultPageResponse pageResponse = new FlashcardVaultPageResponse(
                List.of(new FlashcardVaultItemResponse(progressDto, cardDto)),
                0,
                30,
                1L,
                1
        );

        when(flashcardProgressService.getVaultCards(42L, "due", "red", 1, 2, "VOCAB", 0, 30))
                .thenReturn(pageResponse);

        mockMvc.perform(get("/api/flashcard-progress/cards")
                        .param("bucket", "due")
                        .param("status", "red")
                        .param("chapterId", "1")
                        .param("lessonId", "2")
                        .param("cardType", "VOCAB")
                        .param("page", "0")
                        .param("size", "30"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].progress.status").value("red"))
                .andExpect(jsonPath("$.content[0].card.kanji").value("本"));

        when(flashcardProgressService.getVaultCards(42L, "invalid", null, null, null, null, 0, 30))
                .thenThrow(new IllegalArgumentException("Invalid bucket: invalid"));

        mockMvc.perform(get("/api/flashcard-progress/cards")
                        .param("bucket", "invalid"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Invalid bucket: invalid"));
    }

    @Test
    void testGetStatsSuccess() throws Exception {
        authenticateUser();
        FlashcardStatsResponse stats = new FlashcardStatsResponse();
        stats.setTotalLearned(12);
        stats.setGreenCount(7);
        stats.setYellowCount(3);
        stats.setRedCount(2);
        stats.setRedYellowCount(5);
        stats.setDueTodayCount(4);
        stats.setReviewedTodayCount(6);
        stats.setLessonStats(List.of());

        when(flashcardProgressService.getStats(42L, 1, 3)).thenReturn(stats);

        mockMvc.perform(get("/api/flashcard-progress/stats")
                        .param("chapterId", "1")
                        .param("lessonId", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalLearned").value(12))
                .andExpect(jsonPath("$.greenCount").value(7))
                .andExpect(jsonPath("$.yellowCount").value(3))
                .andExpect(jsonPath("$.redCount").value(2))
                .andExpect(jsonPath("$.dueTodayCount").value(4))
                .andExpect(jsonPath("$.reviewedTodayCount").value(6));

        verify(flashcardProgressService).getStats(42L, 1, 3);
    }

    @Test
    void testDeferRedCardsSuccess() throws Exception {
        authenticateUser();
        when(flashcardProgressService.deferRedCardsToTomorrow(42L, List.of("VOCAB:10", "GRAMMAR:5")))
                .thenReturn(2);

        FlashcardDeferRedRequest req = new FlashcardDeferRedRequest(List.of("VOCAB:10", "GRAMMAR:5"));

        mockMvc.perform(post("/api/flashcard-progress/defer-red")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(req)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.deferredCount").value(2))
                .andExpect(jsonPath("$.message").value("Deferred red cards to tomorrow"));

        verify(flashcardProgressService).deferRedCardsToTomorrow(42L, List.of("VOCAB:10", "GRAMMAR:5"));
    }
}
