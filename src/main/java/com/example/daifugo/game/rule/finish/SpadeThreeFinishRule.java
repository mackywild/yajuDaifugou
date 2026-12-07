package com.example.daifugo.game.rule.finish;

import com.example.daifugo.game.domain.CardCombination;
import com.example.daifugo.game.domain.GameState;
import com.example.daifugo.game.domain.Player;
import com.example.daifugo.game.rule.FinishRule;

/**
 * スペード3のジョーカー返し効果を使った上がりは禁止。
 * 普通に場へ出すスペード3の上がりは許可する。
 */
public class SpadeThreeFinishRule implements FinishRule {

    @Override
    public boolean isForbidden(GameState state, Player player, CardCombination combination) {
        CardCombination previousField = state.getFieldCombination();
        return previousField != null
                && previousField.isSingleJoker()
                && combination.isSingleSpadeThree();
    }

    @Override
    public String getMessage() {
        return "ジョーカー返しのスペード3では上がれません";
    }
}
