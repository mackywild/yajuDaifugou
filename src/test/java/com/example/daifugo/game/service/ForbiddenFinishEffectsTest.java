package com.example.daifugo.game.service;

import static org.junit.jupiter.api.Assertions.*;

import java.util.List;
import org.junit.jupiter.api.Test;

import com.example.daifugo.game.config.GameRuleSettings;
import com.example.daifugo.game.domain.Card;
import com.example.daifugo.game.domain.GameState;
import com.example.daifugo.game.domain.Mark;
import com.example.daifugo.game.domain.Player;
import com.example.daifugo.game.domain.Rank;

/** 7渡しとスペード3の「効果による上がり」禁止を検証する。 */
class ForbiddenFinishEffectsTest {

    private GameEngine engine(boolean forbidden, boolean sevenTransfer) {
        return new GameEngineFactory().create(new GameRuleSettings(
            1, true, true, false, sevenTransfer, false, true, forbidden
        ));
    }

    private static Player player(String id, Card... cards) {
        Player result = new Player(id, id);
        result.addCards(List.of(cards));
        return result;
    }

    private static Card card(Mark suit, Rank rank) {
        return new Card(suit, rank);
    }

    private static GameState started(Player... players) {
        GameState state = new GameState(List.of(players));
        state.start();
        return state;
    }

    @Test
    void sevenTransferEmptyHandIsPenaltyFinishWhenForbiddenEnabled() {
        Card seven = card(Mark.SPADE, Rank.SEVEN);
        Card five = card(Mark.CLUB, Rank.FIVE);
        Player giver = player("giver", seven, five);
        Player receiver = player("receiver", card(Mark.HEART, Rank.NINE));
        GameState state = started(giver, receiver);
        GameEngine engine = engine(true, true);

        engine.play(state, "giver", List.of(seven));
        assertTrue(state.hasPendingSevenTransfer());
        engine.transferSeven(state, "giver", List.of(five));

        assertTrue(giver.hasNoCards());
        assertEquals(2, giver.getRank(), "7渡しで手札を渡し切っても通常勝利にはならない");
        assertEquals(1, receiver.getRank());
    }

    @Test
    void sevenFinalCardIsPenaltyOnlyWhenSevenTransferAndForbiddenEnabled() {
        Card seven = card(Mark.SPADE, Rank.SEVEN);
        Player giver = player("giver", seven);
        Player receiver = player("receiver", card(Mark.CLUB, Rank.NINE));
        GameState state = started(giver, receiver);

        engine(true, true).play(state, "giver", List.of(seven));
        assertEquals(2, giver.getRank());
        assertFalse(state.hasPendingSevenTransfer());

        Player ordinaryGiver = player("giver2", seven);
        Player ordinaryReceiver = player("receiver2", card(Mark.CLUB, Rank.NINE));
        GameState ordinary = started(ordinaryGiver, ordinaryReceiver);
        engine(true, false).play(ordinary, "giver2", List.of(seven));
        assertEquals(1, ordinaryGiver.getRank(), "7渡しOFFなら7による上がりは禁止しない");
    }

    @Test
    void spadeThreeOrdinaryFinishIsAllowed() {
        Card spadeThree = card(Mark.SPADE, Rank.THREE);
        Player first = player("first", spadeThree);
        Player second = player("second", card(Mark.HEART, Rank.FOUR));
        GameState state = started(first, second);

        engine(true, true).play(state, "first", List.of(spadeThree));
        assertEquals(1, first.getRank(), "特殊効果でないスペード3は正常上がり");
    }

    @Test
    void spadeThreeJokerCounterFinishIsPenalty() {
        Card joker = card(Mark.JOKER, Rank.JOKER);
        Card spadeThree = card(Mark.SPADE, Rank.THREE);
        Player first = player("first", joker, card(Mark.CLUB, Rank.NINE));
        Player second = player("second", spadeThree);
        GameState state = started(first, second);
        GameEngine engine = engine(true, true);

        engine.play(state, "first", List.of(joker));
        engine.play(state, "second", List.of(spadeThree));

        assertEquals(2, second.getRank(), "ジョーカー返し効果での上がりは反則");
        assertEquals(1, first.getRank());
    }

    @Test
    void disablingForbiddenFinishRestoresPreviousOrdinaryRankBehaviour() {
        Card seven = card(Mark.SPADE, Rank.SEVEN);
        Card five = card(Mark.CLUB, Rank.FIVE);
        Player giver = player("giver", seven, five);
        Player receiver = player("receiver", card(Mark.HEART, Rank.NINE));
        GameState state = started(giver, receiver);
        GameEngine engine = engine(false, true);
        engine.play(state, "giver", List.of(seven));
        engine.transferSeven(state, "giver", List.of(five));
        assertEquals(1, giver.getRank());

        Card joker = card(Mark.JOKER, Rank.JOKER);
        Card spadeThree = card(Mark.SPADE, Rank.THREE);
        Player first = player("a", joker, card(Mark.CLUB, Rank.NINE));
        Player second = player("b", spadeThree);
        GameState jokerState = started(first, second);
        GameEngine jokerEngine = engine(false, true);
        jokerEngine.play(jokerState, "a", List.of(joker));
        jokerEngine.play(jokerState, "b", List.of(spadeThree));
        assertEquals(1, second.getRank());
    }
}
