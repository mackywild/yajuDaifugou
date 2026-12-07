package com.example.daifugo.game.domain;

/**
 * 全プレイヤーへ共有するゲームイベント種別。
 * Android側ではこの種別を音声キューへ変換する。
 */
public enum GameEventType {
    /** プレイヤーがパスした（共有イベントIDで重複演出を防止）。 */
    PASS,

    /** 8切りが発動して場が流れた。 */
    EIGHT_CUT,

    /** 新たに野獣ルール対象者が発生した。 */
    YAJU_AVAILABLE,

    /** 7渡しで8と10がそろい、新たに野獣対象者になった。 */
    YAJU_SEVEN_TRANSFER,

    /** 野獣上がりに成功した。 */
    YAJU_SUCCESS,

    /** Jバックが発動した。 */
    JACK_BACK,

    /** 通常状態のJバック直後、次プレイヤーが単体3を出した（早漏）。 */
    EARLY_SHOT
}
