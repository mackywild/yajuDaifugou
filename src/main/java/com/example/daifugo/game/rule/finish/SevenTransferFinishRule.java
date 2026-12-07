package com.example.daifugo.game.rule.finish;

import com.example.daifugo.game.domain.CardCombination;
import com.example.daifugo.game.domain.GameState;
import com.example.daifugo.game.domain.Player;
import com.example.daifugo.game.domain.Rank;
import com.example.daifugo.game.rule.FinishRule;

/**
 * 7渡し有効時、7を最後に提出して上がることを禁じる。
 * 7提出後に残り手札を全て渡すケースはGameEngine#transferSevenで別途判定する。
 */
public class SevenTransferFinishRule implements FinishRule {

    @Override
    public boolean isForbidden(GameState state, Player player, CardCombination combination) {
        return combination.getCards().stream()
                .anyMatch(card -> card.getRank() == Rank.SEVEN);
    }

    @Override
    public String getMessage() {
        return "7渡しによる上がりは禁止です";
    }
}
