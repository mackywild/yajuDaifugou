package com.example.daifugo.game.rule.finish;

import com.example.daifugo.game.domain.CardCombination;
import com.example.daifugo.game.domain.GameState;
import com.example.daifugo.game.domain.Player;
import com.example.daifugo.game.domain.Rank;
import com.example.daifugo.game.rule.FinishRule;

/**
 * 禁止上がりはその時点の最強ランクで判定する。
 * 通常時は2、革命またはJバックによる強弱反転時は3が対象。
 * 革命とJバックが重なる場合は反転を相殺する。
 */
public class TwoFinishRule implements FinishRule {
    @Override
    public boolean isForbidden(
            GameState state,
            Player player,
            CardCombination combination
    ) {
        Rank forbiddenRank = state.isStrengthReversed() ? Rank.THREE : Rank.TWO;
        return combination.getCards().stream()
                .anyMatch(card -> card.getRank() == forbiddenRank);
    }

    @Override
    public String getMessage() {
        return "現在の強さで最強のカードを含む上がりは禁止です";
    }
}
