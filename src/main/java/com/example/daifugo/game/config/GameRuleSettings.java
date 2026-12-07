package com.example.daifugo.game.config;

/**
 * 対戦ごとの特殊ルール設定。
 *
 * CPU戦では開始前の設定画面から、マルチプレイではホストが待機中に変更できる。
 */
public record GameRuleSettings(
        int jokerCount,
        boolean revolution,
        boolean eightCut,
        boolean markLock,
        boolean sevenTransfer,
        boolean yajuRule,
        boolean jackBack,
        boolean forbiddenFinish
) implements java.io.Serializable {
    public GameRuleSettings {
        if (jokerCount < 0 || jokerCount > 2) {
            throw new IllegalArgumentException("ジョーカー枚数は0～2枚で指定してください");
        }
        if (yajuRule && !eightCut) {
            throw new IllegalArgumentException("野獣ルールを有効にする場合は8切りも有効にしてください");
        }
    }

    /** 新しい部屋を作る際の初期ルール。 */
    public static GameRuleSettings standard() {
        return new GameRuleSettings(
                1,
                true,
                true,
                true,
                true,
                true,
                true,
                true
        );
    }
}
