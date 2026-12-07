package com.example.daifugo.response;

import java.util.List;

/**
 * ゲーム全体の状態をクライアントへ返すレスポンスDTO。
 */
public class GameStateResponse {

    /** この対戦の固有ID（待機中はnull）。 */
    private final String matchId;

    /** 過去の対戦結果のうち、このセッションの本人に属するもの。 */
    private final List<CompletedMatchResponse> completedMatches;

    /** 部屋ID */
    private final String roomId;

    /** MULTIPLAYER / CPU */
    private final String gameMode;

    /** この対戦のルール設定 */
    private final RuleSettingsResponse ruleSettings;

    /** プレイヤー情報一覧 */
    private final List<PlayerResponse> players;

    /** 現在の手番プレイヤーID */
    private final String currentPlayerId;

    /** 場札情報 */
    private final FieldResponse field;

    /** 革命中か */
    private final boolean revolution;

    /** Jバック中か */
    private final boolean jackBack;

    /** 場で固定されているマーク。縛りがない場合はnull */
    private final String lockedMark;

    /** リクエストしたプレイヤーがホストか */
    private final boolean host;

    /** ゲーム開始済みか */
    private final boolean started;

    /** ゲーム終了済みか */
    private final boolean finished;

    /** 7渡し保留状態 */
    private final SevenTransferResponse sevenTransfer;

    /** 全端末共有イベント履歴 */
    private final List<GameEventResponse> events;

    /** リクエスト本人が現在選択できる合法カード組み合わせ */
    private final List<List<CardResponse>> legalMoves;

    /**
     * ゲーム状態レスポンスを生成する。
     *
     * @param roomId 部屋ID
     * @param gameMode ゲームモード
     * @param ruleSettings 対戦ルール設定
     * @param players プレイヤー情報一覧
     * @param currentPlayerId 現在の手番プレイヤーID
     * @param field 場札情報
     * @param revolution 革命中の場合true
     * @param jackBack Jバック中の場合true
     * @param lockedMark 縛り中のマーク
     * @param host リクエストプレイヤーがホストの場合true
     * @param started ゲーム開始済みの場合true
     * @param finished ゲーム終了済みの場合true
     * @param sevenTransfer 7渡し保留情報
     * @param events 全端末共有イベント履歴
     * @param legalMoves リクエスト本人の合法カード組み合わせ
     */
    public GameStateResponse(
            String roomId,
            String gameMode,
            RuleSettingsResponse ruleSettings,
            List<PlayerResponse> players,
            String currentPlayerId,
            FieldResponse field,
            boolean revolution,
            boolean jackBack,
            String lockedMark,
            boolean host,
            boolean started,
            boolean finished,
            SevenTransferResponse sevenTransfer,
            List<GameEventResponse> events,
            List<List<CardResponse>> legalMoves) {
        this(roomId, gameMode, ruleSettings, players, currentPlayerId, field,
                revolution, jackBack, lockedMark, host, started, finished,
                sevenTransfer, events, legalMoves, null, List.of());
    }

    /** 対戦IDと本人用の過去結果を含む新しいレスポンス。 */
    public GameStateResponse(
            String roomId,
            String gameMode,
            RuleSettingsResponse ruleSettings,
            List<PlayerResponse> players,
            String currentPlayerId,
            FieldResponse field,
            boolean revolution,
            boolean jackBack,
            String lockedMark,
            boolean host,
            boolean started,
            boolean finished,
            SevenTransferResponse sevenTransfer,
            List<GameEventResponse> events,
            List<List<CardResponse>> legalMoves,
            String matchId,
            List<CompletedMatchResponse> completedMatches) {

        this.matchId = matchId;
        this.completedMatches = List.copyOf(completedMatches);
        this.roomId = roomId;
        this.gameMode = gameMode;
        this.ruleSettings = ruleSettings;
        this.players = players;
        this.currentPlayerId = currentPlayerId;
        this.field = field;
        this.revolution = revolution;
        this.jackBack = jackBack;
        this.lockedMark = lockedMark;
        this.host = host;
        this.started = started;
        this.finished = finished;
        this.sevenTransfer = sevenTransfer;
        this.events = List.copyOf(events);
        this.legalMoves = legalMoves.stream()
                .map(List::copyOf)
                .toList();
    }

    public String getMatchId() {
        return matchId;
    }

    public List<CompletedMatchResponse> getCompletedMatches() {
        return completedMatches;
    }

    public String getRoomId() {
        return roomId;
    }

    public String getGameMode() {
        return gameMode;
    }

    public RuleSettingsResponse getRuleSettings() {
        return ruleSettings;
    }

    public List<PlayerResponse> getPlayers() {
        return players;
    }

    public String getCurrentPlayerId() {
        return currentPlayerId;
    }

    public FieldResponse getField() {
        return field;
    }

    public boolean isRevolution() {
        return revolution;
    }

    public boolean isJackBack() {
        return jackBack;
    }

    public String getLockedMark() {
        return lockedMark;
    }

    public boolean isHost() {
        return host;
    }

    public boolean isStarted() {
        return started;
    }

    public boolean isFinished() {
        return finished;
    }

    public SevenTransferResponse getSevenTransfer() {
        return sevenTransfer;
    }

    public List<GameEventResponse> getEvents() {
        return events;
    }

    public List<List<CardResponse>> getLegalMoves() {
        return legalMoves;
    }
}