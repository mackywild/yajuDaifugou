package com.example.daifugo.game.rule;

import static org.junit.jupiter.api.Assertions.*;

import java.util.List;

import org.junit.jupiter.api.Test;

import com.example.daifugo.game.domain.Card;
import com.example.daifugo.game.domain.CardCombination;
import com.example.daifugo.game.domain.GameState;
import com.example.daifugo.game.domain.Mark;
import com.example.daifugo.game.domain.Player;
import com.example.daifugo.game.domain.Rank;

public class RuleEngineTest {
    @Test
    void 一致したルールを適用する() {
        RuleEngine engine = new RuleEngine(
            List.of(
                new RevolutionRule(),
                new EightCutRule()
            )
        );

        GameState state = createState();
        Player player = state.getPlayers().get(0);

        CardCombination combination =
            CardCombination.of(List.of(
                new Card(Mark.SPADE, Rank.EIGHT),
                new Card(Mark.HEART, Rank.EIGHT),
                new Card(Mark.DIAMOND, Rank.EIGHT),
                new Card(Mark.CLUB, Rank.EIGHT)
            ));

        RuleResult result = engine.applyRules(
            state,
            player,
            null,
            combination
        );

        assertTrue(state.isRevolution());
        assertTrue(result.isRevolutionOccurred());
        assertTrue(result.shouldClearField());
    }

    @Test
    void 一致しないルールは適用されない() {
        RuleEngine engine = new RuleEngine(
            List.of(
                new RevolutionRule(),
                new EightCutRule()
            )
        );

        GameState state = createState();
        Player player = state.getPlayers().get(0);

        CardCombination combination =
            CardCombination.of(List.of(
                new Card(Mark.SPADE, Rank.NINE)
            ));

        RuleResult result = engine.applyRules(
            state,
            player,
            null,
            combination
        );

        assertFalse(state.isRevolution());
        assertFalse(result.isRevolutionOccurred());
        assertFalse(result.shouldClearField());
    }

    @Test
    void 革命中のJバックでもイベントは必ず発行される() {
        RuleEngine engine = new RuleEngine(List.of(new JackBackRule()));
        GameState state = createState();
        Player player = state.getPlayers().get(0);
        state.toggleRevolution();
        assertTrue(state.isRevolution());

        CardCombination jack = CardCombination.of(List.of(new Card(Mark.SPADE, Rank.JACK)));
        engine.applyRules(state, player, null, jack);

        assertTrue(state.isJackBack(), "革命中でもJバック状態は成立する");
        assertFalse(state.isStrengthReversed(), "革命とJバックの強弱反転は相殺する");
        assertEquals(1, state.getEvents().stream()
            .filter(e -> e.type() == com.example.daifugo.game.domain.GameEventType.JACK_BACK)
            .count(), "相殺されても演出用イベントを必ず発行する");
        assertFalse(state.isEarlyShotArmPending(), "相殺中の早漏判定は予約しない");
    }

    @Test
    void 通常時のJバックもイベントを発行する() {
        RuleEngine engine = new RuleEngine(List.of(new JackBackRule()));
        GameState state = createState();
        Player player = state.getPlayers().get(0);
        CardCombination jack = CardCombination.of(List.of(new Card(Mark.SPADE, Rank.JACK)));
        engine.applyRules(state, player, null, jack);

        assertTrue(state.isJackBack());
        assertTrue(state.isStrengthReversed());
        assertTrue(state.isEarlyShotArmPending());
        assertEquals(com.example.daifugo.game.domain.GameEventType.JACK_BACK,
            state.getEvents().get(0).type());
    }

    private GameState createState() {
        return new GameState(List.of(
            new Player("p1", "A"),
            new Player("p2", "B")
        ));
    }
}
