package com.example.daifugo.room;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Objects;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import java.security.SecureRandom;

import com.example.daifugo.game.config.GameLimits;
import com.example.daifugo.game.domain.GameState;
import com.example.daifugo.game.domain.Player;
import com.example.daifugo.game.config.GameRuleSettings;
import com.example.daifugo.game.mode.GameMode;
import com.example.daifugo.game.service.GameEngine;

/**
 * 大富豪の対戦部屋を表すクラス。
 *
 * 部屋に参加しているプレイヤー、
 * ゲーム状態およびゲーム進行処理を保持する。
 */
public class GameRoom {

    /** 部屋を一意に識別するID */
    private final String roomId;

    /** 部屋に参加しているプレイヤー一覧 */
    private final List<Player> players;

    /** マルチプレイ / CPU戦 */
    private final GameMode gameMode;

    /** この対戦で使用するルール設定 */
    private GameRuleSettings ruleSettings;

    /** ゲームの現在状態 */
    private GameState gameState;

    /** ゲーム進行処理 */
    private GameEngine gameEngine;

    /** 部屋IDと独立した現在の対戦ID。再戦するたびに発行する。 */
    private String matchId;

    /** 同じ部屋で終了した対戦のサーバー確定結果。再戦後の戦績復元に使用。 */
    private final Map<String, List<CompletedMatchResult>> completedMatches = new LinkedHashMap<>();

    /** ゲーム開始済みか */
    private boolean started;

    /** 部屋を作成したホストのプレイヤーID */
    private String hostPlayerId;

    /** 最終アクセス日時（epoch milli） */
    private volatile long lastAccessedAt;

    /**
     * 対戦部屋を生成する。
     *
     * @param roomId 部屋ID
     */
    public GameRoom(String roomId) {
        this(roomId, GameMode.MULTIPLAYER, GameRuleSettings.standard());
    }

    /**
     * 対戦モードとルールを指定して部屋を生成する。
     */
    public GameRoom(
            String roomId,
            GameMode gameMode,
            GameRuleSettings ruleSettings
    ) {
        this.roomId = Objects.requireNonNull(
                roomId,
                "roomId must not be null"
        );
        this.gameMode = Objects.requireNonNull(gameMode, "gameMode must not be null");
        this.ruleSettings = Objects.requireNonNull(ruleSettings, "ruleSettings must not be null");
        this.players = new ArrayList<>();
        this.started = false;
        this.lastAccessedAt = System.currentTimeMillis();
    }

    /**
     * 部屋IDを取得する。
     *
     * @return 部屋ID
     */
    public String getRoomId() {
        return roomId;
    }

    public GameMode getGameMode() {
        return gameMode;
    }

    public GameRuleSettings getRuleSettings() {
        return ruleSettings;
    }

    /**
     * ゲーム開始前のマルチ部屋だけ設定変更可能。
     * 部屋のロックとホスト本人の判定はサービス側で行う。
     */
    public void changeRuleSettings(GameRuleSettings settings) {
        Objects.requireNonNull(settings, "settings must not be null");
        if (gameMode != GameMode.MULTIPLAYER && gameMode != GameMode.MULTI_YAJU_CHALLENGE) {
            throw new IllegalStateException("マルチ部屋のみルール変更できます");
        }
        if (started) {
            throw new IllegalStateException("対戦開始後はルールを変更できません");
        }
        if (gameMode == GameMode.MULTI_YAJU_CHALLENGE
                && (!settings.yajuRule() || !settings.eightCut())) {
            throw new IllegalArgumentException("全員野獣チャレンジは野獣ルールと8切りが必須です");
        }
        this.ruleSettings = settings;
        touch();
    }

    /**
     * 参加プレイヤー一覧を取得する。
     *
     * 外部から直接変更されないよう、
     * 読み取り専用のリストを返す。
     *
     * @return 参加プレイヤー一覧
     */
    public List<Player> getPlayers() {
        return Collections.unmodifiableList(players);
    }

    /**
     * ゲーム状態を取得する。
     *
     * @return ゲーム状態
     */
    public GameState getGameState() {
        return gameState;
    }

    /**
     * ゲームエンジンを取得する。
     *
     * @return ゲームエンジン
     */
    public GameEngine getGameEngine() {
        return gameEngine;
    }

    /**
     * プレイヤーを部屋へ追加する。
     *
     * @param player 追加するプレイヤー
     */
    public void addPlayer(Player player) {

        Objects.requireNonNull(
                player,
                "player must not be null"
        );

        if (started) {
            throw new IllegalStateException(
                    "ゲーム開始後は参加できません"
            );
        }

        if (isFull()) {
            throw new IllegalStateException(
                    "部屋は満員です"
            );
        }

        if (containsPlayer(player.getId())) {
            throw new IllegalArgumentException(
                    "同じプレイヤーが既に参加しています"
            );
        }

        players.add(player);

        if (hostPlayerId == null) {
            hostPlayerId = player.getId();
        }

        touch();
    }

    /**
     * 指定されたプレイヤーを退出させる。
     *
     * @param playerId プレイヤーID
     * @return 削除できた場合true
     */
    public boolean removePlayer(String playerId) {

        if (started && !isFinished()) {
            throw new IllegalStateException(
                    "対戦中は退出できません。ゲーム終了後に退出してください"
            );
        }

        boolean removed = players.removeIf(
                player -> player.getId().equals(playerId)
        );

        if (removed && Objects.equals(hostPlayerId, playerId)) {
            hostPlayerId = players.isEmpty()
                    ? null
                    : players.get(0).getId();
        }

        if (removed) {
            touch();
        }

        return removed;
    }

    /**
     * 指定されたプレイヤーが参加済みか判定する。
     *
     * @param playerId プレイヤーID
     * @return 参加済みの場合true
     */
    public boolean containsPlayer(String playerId) {
        return players.stream()
                .anyMatch(player ->
                        player.getId().equals(playerId)
                );
    }

    /**
     * 部屋が満員か判定する。
     *
     * @return 最大人数に達している場合true
     */
    public boolean isFull() {
        int maxPlayers = gameMode == GameMode.MULTI_YAJU_CHALLENGE
                ? 4
                : GameLimits.MAX_PLAYER_COUNT;
        return players.size() >= maxPlayers;
    }

    /**
     * 現在の参加人数を取得する。
     *
     * @return 参加人数
     */
    public int getPlayerCount() {
        return players.size();
    }

    /**
     * ゲームが開始済みか判定する。
     *
     * @return 開始済みの場合true
     */
    public boolean isStarted() {
        return started;
    }

    /**
     * 待機中の進行順を入れ替える。ホスト権限はシャッフル対象外で固定される。
     * ホスト認証と同期処理はGameRoomServiceで実行する。
     */
    public void shufflePlayerOrder(SecureRandom random) {
        Objects.requireNonNull(random, "random must not be null");
        if (started) {
            throw new IllegalStateException("ゲーム開始後は順番をシャッフルできません");
        }
        if (players.size() < 2) {
            throw new IllegalStateException("シャッフルには2人以上必要です");
        }
        List<Player> previous = new ArrayList<>(players);
        Collections.shuffle(players, random);
        if (players.equals(previous)) {
            Collections.rotate(players, 1);
        }
        touch();
    }

    /**
     * ゲームを開始する。
     *
     * ゲーム状態とゲームエンジンを設定し、
     * 部屋を開始済み状態へ変更する。
     *
     * @param gameState 初期化済みゲーム状態
     * @param gameEngine ゲームエンジン
     */
    public void start(
            GameState gameState,
            GameEngine gameEngine
    ) {
        if (started) {
            throw new IllegalStateException(
                    "ゲームは既に開始されています"
            );
        }

        this.gameState = Objects.requireNonNull(
                gameState,
                "gameState must not be null"
        );

        this.gameEngine = Objects.requireNonNull(
                gameEngine,
                "gameEngine must not be null"
        );

        this.matchId = UUID.randomUUID().toString();
        this.started = true;
        touch();
    }


    /** サーバー内の永続チェックポイントからCPU戦を復元する。マルチでは使用しない。 */
    public void restoreCpuGame(
            com.example.daifugo.game.save.SoloGameSnapshot snapshot,
            GameEngine restoredEngine) {
        if (gameMode != com.example.daifugo.game.mode.GameMode.CPU
                && gameMode != com.example.daifugo.game.mode.GameMode.YAJU_CHALLENGE) {
            throw new IllegalStateException("CPU戦のみ復元できます");
        }
        if (started || !snapshot.roomId().equals(roomId) || !snapshot.rules().equals(ruleSettings)) {
            throw new IllegalStateException("保存データと部屋の情報が一致しません");
        }
        if (!snapshot.state().getPlayers().stream()
                .map(Player::getId)
                .toList().equals(players.stream().map(Player::getId).toList())) {
            throw new IllegalStateException("プレイヤー構成が一致しません");
        }
        gameState = snapshot.state();
        gameEngine = Objects.requireNonNull(restoredEngine);
        matchId = snapshot.matchId();
        started = true;
        touch();
    }

    /** 現在の対戦に固有のID（待機中はnull）。 */
    public String getMatchId() {
        return matchId;
    }

    /** サーバーで確定した本人別の試合結果。 */
    public record CompletedMatchResult(
            String matchId, String playerId, int rank, int playerCount, boolean yajuTarget,
            boolean yajuSuccess, boolean challenge) {}

    /** 試合を終えた本人の過去の結果だけを取り出す。 */
    public List<CompletedMatchResult> getCompletedMatchesFor(String playerId) {
        return completedMatches.values().stream()
                .flatMap(List::stream)
                .filter(result -> result.playerId().equals(playerId))
                .toList();
    }

    /** 戦績保存用に終了済み試合の結果を解決する。 */
    public CompletedMatchResult getCompletedMatchResult(String id, String playerId) {
        if (id == null || id.isBlank()) {
            throw new IllegalArgumentException("試合IDが不正です");
        }
        if (id.equals(matchId) && isFinished()) {
            return resultFor(gameState, id, playerId);
        }
        return completedMatches.getOrDefault(id, List.of()).stream()
                .filter(record -> record.playerId().equals(playerId))
                .findFirst()
                .orElseThrow(() -> new IllegalArgumentException("指定された試合の結果が存在しません"));
    }

    private CompletedMatchResult resultFor(GameState state, String id, String playerId) {
        Player player = state.getPlayers().stream()
                .filter(candidate -> candidate.getId().equals(playerId) && !candidate.isCpu())
                .findFirst()
                .orElseThrow(() -> new IllegalArgumentException("対戦参加者ではありません"));
        if (player.getRank() == null) {
            throw new IllegalStateException("順位が確定していません");
        }
        return new CompletedMatchResult(id, player.getId(), player.getRank(),
                state.getPlayers().size(), player.isYajuTarget(),
                player.getYajuStatus() == com.example.daifugo.game.domain.YajuStatus.COMPLETED,
                gameMode == GameMode.YAJU_CHALLENGE
                        || gameMode == GameMode.MULTI_YAJU_CHALLENGE);
    }

    /**
     * 同じ参加者・部屋・ホストで待機状態に戻す。
     * 終了済み試合の順位を保存し、全員の手札・パス・順位を新しいPlayerへ置き換える。
     */
    public void prepareRematch() {
        if (gameMode != GameMode.MULTIPLAYER && gameMode != GameMode.MULTI_YAJU_CHALLENGE) {
            throw new IllegalStateException("再戦待機はマルチプレイのみ対応しています");
        }
        if (!isFinished()) {
            throw new IllegalStateException("対戦終了後のみ次の試合を準備できます");
        }
        List<CompletedMatchResult> completed = gameState.getPlayers().stream()
                .filter(player -> !player.isCpu())
                .map(player -> resultFor(gameState, matchId, player.getId()))
                .toList();
        completedMatches.put(matchId, completed);

        List<Player> freshPlayers = players.stream().map(player ->
                player.isCpu()
                        ? Player.cpu(player.getId(), player.getName(), player.getCpuDifficulty())
                        : new Player(player.getId(), player.getName())
        ).toList();
        players.clear();
        players.addAll(freshPlayers);
        gameState = null;
        gameEngine = null;
        matchId = null;
        started = false;
        touch();
    }

    /**
     * ゲームが終了済みか判定する。
     *
     * @return 終了済みの場合true
     */
    public boolean isFinished() {
        return started
                && gameState != null
                && gameState.isFinished();
    }

    /**
     * ホストのプレイヤーIDを取得する。
     *
     * @return ホストのプレイヤーID
     */
    public String getHostPlayerId() {
        return hostPlayerId;
    }

    /**
     * 指定プレイヤーがホストか判定する。
     *
     * @param playerId プレイヤーID
     * @return ホストの場合true
     */
    public boolean isHost(String playerId) {
        return Objects.equals(hostPlayerId, playerId);
    }

    /**
     * 部屋の最終アクセス日時を更新する。
     */
    public void touch() {
        lastAccessedAt = System.currentTimeMillis();
    }

    /**
     * 最終アクセス日時を取得する。
     *
     * @return epoch milli
     */
    public long getLastAccessedAt() {
        return lastAccessedAt;
    }
}
