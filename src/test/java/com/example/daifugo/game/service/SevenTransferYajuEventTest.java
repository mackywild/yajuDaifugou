package com.example.daifugo.game.service;

import static org.junit.jupiter.api.Assertions.*;

import java.util.List;
import org.junit.jupiter.api.Test;

import com.example.daifugo.game.config.GameRuleSettings;
import com.example.daifugo.game.domain.Card;
import com.example.daifugo.game.domain.GameEventType;
import com.example.daifugo.game.domain.GameState;
import com.example.daifugo.game.domain.Mark;
import com.example.daifugo.game.domain.Player;
import com.example.daifugo.game.domain.Rank;

class SevenTransferYajuEventTest {
    private static Card card(Mark mark, Rank rank) {
        return new Card(mark, rank);
    }

    private static Player player(String id, Card... cards) {
        Player player = new Player(id, id);
        player.addCards(List.of(cards));
        return player;
    }

    @Test
    void recipientNewlyBecomesYajuAfterSevenTransferAndEventIsEmittedOnce() {
        Card seven = card(Mark.SPADE, Rank.SEVEN);
        Card eight = card(Mark.CLUB, Rank.EIGHT);
        Player giver = player("giver", seven, eight, card(Mark.SPADE, Rank.SIX));
        Player receiver = player("receiver", card(Mark.HEART, Rank.TEN), card(Mark.DIAMOND, Rank.FOUR));
        GameState state = new GameState(List.of(giver, receiver));
        state.start();
        GameEngine engine = new GameEngineFactory().create(
            new GameRuleSettings(1, true, true, false, true, true, true, true)
        );

        engine.play(state, giver.getId(), List.of(seven));
        assertTrue(state.hasPendingSevenTransfer());
        engine.transferSeven(state, giver.getId(), List.of(eight));

        assertTrue(receiver.isYajuTarget());
        assertEquals(1, state.getEvents().stream()
            .filter(e -> e.type() == GameEventType.YAJU_SEVEN_TRANSFER)
            .count());
        assertEquals("receiver", state.getEvents().stream()
            .filter(e -> e.type() == GameEventType.YAJU_SEVEN_TRANSFER)
            .findFirst().orElseThrow().playerId());
        assertEquals(0, state.getEvents().stream()
            .filter(e -> e.type() == GameEventType.YAJU_AVAILABLE)
            .count(), "7渡しの対象化は配牌時のイベントと区別する");

        assertFalse(new YajuRuleService().activateIfEligible(state, receiver, true));
        assertEquals(1, state.getEvents().stream()
            .filter(e -> e.type() == GameEventType.YAJU_SEVEN_TRANSFER)
            .count(), "同じ野獣確定を二度通知しない");
    }

    @Test
    void noActivationWhenRecipientDoesNotHaveBothEightAndTen() {
        GameState state = new GameState(List.of(
            player("giver", card(Mark.SPADE, Rank.SEVEN)),
            player("receiver", card(Mark.HEART, Rank.NINE))
        ));
        state.start();
        Player receiver = state.getPlayers().get(1);
        assertFalse(new YajuRuleService().activateIfEligible(state, receiver, true));
        assertTrue(state.getEvents().isEmpty());
    }

    @Test
    void initialDealStillUsesExistingEventType() {
        GameState state = new GameState(List.of(
            player("target", card(Mark.CLUB, Rank.EIGHT), card(Mark.HEART, Rank.TEN)),
            player("other", card(Mark.SPADE, Rank.FOUR))
        ));
        state.start();
        new YajuRuleService().initializeTargets(state);
        assertEquals(GameEventType.YAJU_AVAILABLE, state.getEvents().get(0).type());
    }
}
