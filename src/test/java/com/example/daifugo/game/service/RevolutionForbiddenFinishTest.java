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

/** 禁止上がりの最強札判定は革命・Jバックの実効強弱に追従する。 */
class RevolutionForbiddenFinishTest {
    private static GameEngine engine(boolean forbiddenFinish) {
        return new GameEngineFactory().create(new GameRuleSettings(
                1, true, true, false, false, false, true, forbiddenFinish));
    }

    private static int finishRank(Rank cardRank, boolean revolution,
                                  boolean jackBack, boolean forbiddenFinish) {
        Card lastCard = new Card(Mark.HEART, cardRank);
        Player player = new Player("a", "A");
        player.addCard(lastCard);
        Player opponent = new Player("b", "B");
        opponent.addCard(new Card(Mark.CLUB, Rank.SIX));
        GameState state = new GameState(List.of(player, opponent));
        state.start();
        if (revolution) state.toggleRevolution();
        if (jackBack) state.activateJackBack();
        engine(forbiddenFinish).play(state, player.getId(), List.of(lastCard));
        return player.getRank();
    }

    @Test
    void normalPlayBansTwoButAllowsThree() {
        assertEquals(2, finishRank(Rank.TWO, false, false, true));
        assertEquals(1, finishRank(Rank.THREE, false, false, true));
    }

    @Test
    void revolutionBansThreeButAllowsTwo() {
        assertEquals(2, finishRank(Rank.THREE, true, false, true),
                "革命中の3上がりは反則順位");
        assertEquals(1, finishRank(Rank.TWO, true, false, true),
                "革命中の2上がりは通常順位");
    }

    @Test
    void jackBackUsesSameEffectiveStrengthOrder() {
        assertEquals(2, finishRank(Rank.THREE, false, true, true),
                "Jバックで3が最強なら3上がりは禁止");
        assertEquals(1, finishRank(Rank.TWO, false, true, true),
                "Jバックでは2上がりを許可");
    }

    @Test
    void revolutionAndJackBackCancelEachOther() {
        assertEquals(2, finishRank(Rank.TWO, true, true, true));
        assertEquals(1, finishRank(Rank.THREE, true, true, true));
    }

    @Test
    void settingOffPermitsBothRanksInEveryStrengthMode() {
        for (boolean revolution : List.of(false, true)) {
            for (boolean jackBack : List.of(false, true)) {
                assertEquals(1, finishRank(Rank.TWO, revolution, jackBack, false));
                assertEquals(1, finishRank(Rank.THREE, revolution, jackBack, false));
            }
        }
    }
}
