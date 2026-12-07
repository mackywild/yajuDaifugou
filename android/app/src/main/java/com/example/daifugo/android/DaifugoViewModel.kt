package com.example.daifugo.android

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.example.daifugo.android.data.ApiException
import com.example.daifugo.android.data.CardDto
import com.example.daifugo.android.data.DaifugoApiClient
import com.example.daifugo.android.data.GameStateDto
import com.example.daifugo.android.data.RuleSettingsDto
import com.example.daifugo.android.local.LocalCpuActionType
import com.example.daifugo.android.local.LocalCpuGameManager
import com.example.daifugo.android.progression.DailyMissionRules
import com.example.daifugo.android.progression.PlayerProgress
import com.example.daifugo.android.progression.PlayerProgressRepository
import com.example.daifugo.game.config.GameLimits
import com.example.daifugo.game.save.SoloGameSnapshot
import java.io.File
import java.io.FileOutputStream
import java.io.ObjectInputStream
import java.io.ObjectOutputStream
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/** アプリ内の主要画面。 */
enum class DaifugoScreen {
    TITLE,
    ACCOUNT_SETUP,
    LOGIN,
    MAIN_MENU,
    MULTIPLAYER,
    CPU_SETUP,
    CHALLENGE_SETUP,
    MISSION,
    PROFILE,
    COLLECTION,
    PRESENT_BOX,
    SETTINGS,
    ROOM,
    GAME,
    RESULT,
}

/** 野獣ルールの音声キュー。実音声はres/rawへ後から配置する。 */
enum class GameAudioCue {
    YAJU_AVAILABLE,
    YAJU_SUCCESS,
}

/** CPU手番演出の種類。 */
enum class CpuAnimationType {
    THINKING,
    PLAY,
    PASS,
    SEVEN_TRANSFER,
}

/** 野獣対象確定時の全画面カットイン情報。 */
data class YajuCutIn(
    val id: Long,
    val playerIds: List<String>,
    val playerNames: List<String>,
    val fromSevenTransfer: Boolean = false,
)

enum class RuleCutInType {
    PASS,
    EIGHT_CUT,
    JACK_BACK,
    EARLY_SHOT,
}

data class RuleCutIn(
    val id: Long,
    val type: RuleCutInType,
    val playerId: String,
    val playerName: String,
)

/** CPUが現在行っているアクションを画面へ伝える。 */
data class CpuTurnAnimation(
    val id: Long,
    val playerId: String,
    val playerName: String,
    val type: CpuAnimationType,
    val cards: List<CardDto> = emptyList(),
    val cardCount: Int = cards.size,
    val targetPlayerName: String? = null,
)

data class DaifugoUiState(
    val screen: DaifugoScreen = DaifugoScreen.TITLE,
    val serverUrl: String = DaifugoViewModel.DEFAULT_PUBLIC_SERVER_URL,
    val password: String = "",
    val playerName: String = "",
    val roomIdInput: String = "",
    val cpuCount: Int = 3,
    val cpuDifficulty: String = "HARD",
    val cpuJokerCount: Int = 1,
    val ruleRevolution: Boolean = true,
    val ruleEightCut: Boolean = true,
    val ruleMarkLock: Boolean = true,
    val ruleSevenTransfer: Boolean = true,
    val ruleYaju: Boolean = true,
    val ruleJackBack: Boolean = true,
    val ruleForbiddenFinish: Boolean = true,
    val playGamesConfigured: Boolean = false,
    val playGamesSignedIn: Boolean = false,
    val playGamesDisplayName: String? = null,
    val progress: PlayerProgress = PlayerProgress(),
    val lastEarnedExp: Int = 0,
    val bgmEnabled: Boolean = true,
    val bgmVolume: Int = 55,
    val roomId: String? = null,
    val gameState: GameStateDto? = null,
    val hasSavedSolo: Boolean = false,
    val selectedCardIndices: Set<Int> = emptySet(),
    val loading: Boolean = false,
    val socketConnected: Boolean = false,
    val cpuTurnInProgress: Boolean = false,
    val cpuTurnAnimation: CpuTurnAnimation? = null,
    val cpuActionHistory: List<String> = emptyList(),
    val multiplayerEventHistory: List<String> = emptyList(),
    val yajuCutIn: YajuCutIn? = null,
    val ruleCutIns: List<RuleCutIn> = emptyList(),
    val errorMessage: String? = null,
    val infoMessage: String? = null,
)

/**
 * Daifugo v0.4.4 の画面状態と通信を管理するViewModel。
 * CPU戦では1手ずつ約3秒の演出を挟み、CPUが何を出したか追えるようにする。
 */
class DaifugoViewModel(application: Application) : AndroidViewModel(application) {
    private val api = DaifugoApiClient()
    private val localCpu = LocalCpuGameManager()
    private val preferences = application.getSharedPreferences("daifugo", 0)
    private val progressRepository = PlayerProgressRepository(application)
    private val initialProgress = progressRepository.load()
    private val localSaveFile = File(application.filesDir, "solo-game.save")

    private val _uiState = MutableStateFlow(
        DaifugoUiState(
            // 製品版MULTIPLAYERは公開サーバーへ固定接続する。
            // 旧10.0.2.2 / LAN内URL入力方式は通常導線から外す。
            serverUrl = DEFAULT_PUBLIC_SERVER_URL,
            playerName = if (initialProgress.profileConfigured) initialProgress.displayName else "",
            progress = initialProgress,
            hasSavedSolo = localSaveFile.isFile,
            bgmEnabled = preferences.getBoolean("bgm_enabled", true),
            bgmVolume = preferences.getInt("bgm_volume", 55).coerceIn(0, 100),
        )
    )
    val uiState: StateFlow<DaifugoUiState> = _uiState.asStateFlow()

    private val _audioCues = MutableSharedFlow<GameAudioCue>(extraBufferCapacity = 16)
    val audioCues: SharedFlow<GameAudioCue> = _audioCues

    /** 最後に音声処理したゲームイベントID。ポーリング再取得時の重複再生を防ぐ。 */
    private var lastHandledEventId: Long = 0L

    private var pollingJob: Job? = null
    private var reconnectJob: Job? = null
    private var cpuTurnJob: Job? = null
    private var cpuAnimationSequence: Long = 0L

    /**
     * WebSocket再接続世代。
     * closeRoomSocket()した古い接続のonClosedが遅れて返ってきても、
     * 新しい接続を上書き・二重再接続しないために使用する。
     */
    private var realtimeGeneration: Long = 0L

    fun setServerUrl(value: String) = update { copy(serverUrl = value) }
    fun setPassword(value: String) = update { copy(password = value) }
    fun setPlayerName(value: String) = update { copy(playerName = value) }
    fun setRoomIdInput(value: String) = update { copy(roomIdInput = value) }
    fun setCpuCount(value: Int) = update { copy(cpuCount = value.coerceIn(1, GameLimits.MAX_CPU_COUNT)) }
    fun setCpuDifficulty(value: String) = update { copy(cpuDifficulty = value) }
    fun setCpuJokerCount(value: Int) = update { copy(cpuJokerCount = value.coerceIn(0, 2)) }
    fun setRuleRevolution(value: Boolean) = update { copy(ruleRevolution = value) }
    fun setRuleEightCut(value: Boolean) = update { copy(ruleEightCut = if (ruleYaju) true else value) }
    fun setRuleMarkLock(value: Boolean) = update { copy(ruleMarkLock = value) }
    fun setRuleSevenTransfer(value: Boolean) = update { copy(ruleSevenTransfer = value) }
    fun setRuleYaju(value: Boolean) = update { copy(ruleYaju = value, ruleEightCut = if (value) true else ruleEightCut) }
    fun setRuleJackBack(value: Boolean) = update { copy(ruleJackBack = value) }
    fun setRuleForbiddenFinish(value: Boolean) = update { copy(ruleForbiddenFinish = value) }

    fun clearMessage() = update { copy(errorMessage = null, infoMessage = null) }

    fun updatePlayGamesAccount(
        configured: Boolean,
        authenticated: Boolean,
        playerId: String?,
        displayName: String?,
        errorMessage: String? = null,
    ) {
        val progress = if (authenticated && !playerId.isNullOrBlank()) {
            progressRepository.bindPlayGamesAccount(
                playerId = playerId,
                displayName = displayName.orEmpty(),
            )
        } else {
            progressRepository.load()
        }

        update {
            val signedInProgress = if (authenticated) progress else this.progress
            copy(
                playGamesConfigured = configured,
                playGamesSignedIn = authenticated,
                playGamesDisplayName = displayName,
                progress = signedInProgress,
                playerName = if (signedInProgress.profileConfigured) signedInProgress.displayName else playerName,
                errorMessage = errorMessage,
            )
        }
    }

    /**
     * タイトル画面から、端末プロフィール未設定時だけ初回設定へ進む。
     * Google Play Gamesは任意連携で、PC版とのクロスプレイ条件にはしない。
     */
    fun enterMainMenu() = update {
        val ready = progress.profileConfigured
        copy(
            screen = if (ready) DaifugoScreen.MAIN_MENU else DaifugoScreen.ACCOUNT_SETUP,
            playerName = if (progress.profileConfigured) progress.displayName else playerName,
            errorMessage = null,
            infoMessage = null,
        )
    }

    fun completeAccountSetup() {
        val state = _uiState.value
        runCatching {
            progressRepository.updateDisplayName(state.playerName)
        }
            .onSuccess { progress ->
                update {
                    copy(
                        progress = progress,
                        playerName = progress.displayName,
                        screen = DaifugoScreen.MAIN_MENU,
                        errorMessage = null,
                        infoMessage = "アカウント設定が完了しました",
                    )
                }
            }
            .onFailure(::handleError)
    }

    fun saveProfileName() {
        val state = _uiState.value
        runCatching {
            progressRepository.updateDisplayName(state.playerName)
        }
            .onSuccess { progress ->
                update {
                    copy(
                        progress = progress,
                        playerName = progress.displayName,
                        errorMessage = null,
                        infoMessage = "プレイヤー名を更新しました",
                    )
                }
            }
            .onFailure(::handleError)
    }

    /** 表示中の野獣確定カットインを、同一イベントの場合だけ閉じる。 */
    fun clearYajuCutIn(id: Long) = update {
        if (yajuCutIn?.id == id) copy(yajuCutIn = null) else this
    }

    fun clearRuleCutIn(id: Long) = update {
        copy(ruleCutIns = ruleCutIns.filterNot { it.id == id })
    }

    fun login() = launchAction {
        val state = _uiState.value
        val serverUrl = normalizeServerUrl(state.serverUrl)
        require(state.password.isNotBlank()) { "パスワードを入力してください" }

        api.configure(serverUrl)
        val response = api.login(state.password)
        if (!response.authenticated) error("ログインに失敗しました")

        preferences.edit().putString("serverUrl", serverUrl).apply()
        update {
            copy(
                screen = DaifugoScreen.MULTIPLAYER,
                serverUrl = serverUrl,
                password = "",
                errorMessage = null,
                infoMessage = "サーバーへ接続しました",
            )
        }
    }

    /**
     * PCブラウザ版と同じ公開サーバーへ直接接続してMULTIPLAYERを開く。
     * Google Play Gamesや共通パスワードはクロスプレイ条件にしない。
     */
    fun openMultiplayer() = launchAction {
        stopRoomRealtime()

        val serverUrl = DEFAULT_PUBLIC_SERVER_URL
        api.configure(serverUrl)
        val response = api.openPublicSession()
        if (!response.authenticated) {
            error("マルチプレイサーバーへ接続できませんでした")
        }

        preferences.edit().putString("serverUrl", serverUrl).apply()
        update {
            copy(
                screen = DaifugoScreen.MULTIPLAYER,
                serverUrl = serverUrl,
                password = "",
                roomId = null,
                roomIdInput = "",
                gameState = null,
                socketConnected = false,
                errorMessage = null,
                infoMessage = "ONLINE TABLEへ接続しました",
            )
        }
    }

    fun openCpuSetup() = update { copy(screen = DaifugoScreen.CPU_SETUP, errorMessage = null, infoMessage = null) }

    fun openChallengeSetup() = update { copy(screen = DaifugoScreen.CHALLENGE_SETUP, errorMessage = null, infoMessage = null) }

    fun openMission() = update { copy(screen = DaifugoScreen.MISSION, errorMessage = null, infoMessage = null) }

    fun openProfile() = update {
        copy(
            screen = DaifugoScreen.PROFILE,
            playerName = progress.displayName,
            errorMessage = null,
            infoMessage = null,
        )
    }

    fun openCollection() = update { copy(screen = DaifugoScreen.COLLECTION, errorMessage = null, infoMessage = null) }

    fun openPresentBox() = update { copy(screen = DaifugoScreen.PRESENT_BOX, errorMessage = null, infoMessage = null) }

    fun openSettings() = update { copy(screen = DaifugoScreen.SETTINGS, errorMessage = null, infoMessage = null) }

    fun setBgmEnabled(enabled: Boolean) {
        preferences.edit().putBoolean("bgm_enabled", enabled).apply()
        update { copy(bgmEnabled = enabled) }
    }

    fun setBgmVolume(volume: Int) {
        val bounded = volume.coerceIn(0, 100)
        preferences.edit().putInt("bgm_volume", bounded).apply()
        update { copy(bgmVolume = bounded) }
    }

    fun receivePresent(presentId: String) {
        runCatching { progressRepository.receivePresent(presentId) }
            .onSuccess { result ->
                val name = result.received.firstOrNull()?.itemName ?: "アイテム"
                update {
                    copy(
                        progress = result.progress,
                        infoMessage = "$name を受け取りました",
                        errorMessage = null,
                    )
                }
            }
            .onFailure(::handleError)
    }

    fun receiveAllPresents() {
        runCatching { progressRepository.receiveAllPresents() }
            .onSuccess { result ->
                update {
                    copy(
                        progress = result.progress,
                        infoMessage = if (result.received.isEmpty()) {
                            "受け取れるプレゼントはありません"
                        } else {
                            "${result.received.size}件のプレゼントを受け取りました"
                        },
                        errorMessage = null,
                    )
                }
            }
            .onFailure(::handleError)
    }

    fun equipCosmetic(itemId: String) {
        runCatching { progressRepository.equipCosmetic(itemId) }
            .onSuccess { progress ->
                update {
                    copy(
                        progress = progress,
                        infoMessage = "アイテムを装備しました",
                        errorMessage = null,
                    )
                }
            }
            .onFailure(::handleError)
    }

    fun claimDailyMission(missionId: String) {
        runCatching { progressRepository.claimDailyMission(missionId) }
            .onSuccess { progress ->
                update {
                    copy(
                        progress = progress,
                        infoMessage = "デイリーミッション報酬を受け取りました",
                        errorMessage = null,
                    )
                }
            }
            .onFailure(::handleError)
    }

    fun backToMenu() = update { copy(screen = DaifugoScreen.MAIN_MENU, errorMessage = null, infoMessage = null) }

    fun logout() = launchAction {
        runCatching { api.logout() }
        localCpu.close()
        stopRoomRealtime()
        lastHandledEventId = 0L
        update {
            copy(
                screen = DaifugoScreen.MAIN_MENU,
                roomId = null,
                gameState = null,
                selectedCardIndices = emptySet(),
                socketConnected = false,
                yajuCutIn = null,
                ruleCutIns = emptyList(),
                infoMessage = "ログアウトしました",
            )
        }
    }

    fun startCpuGame() = launchAction {
        require(!localSaveFile.exists()) { "中断中のCPU戦があります。再開するか削除してください" }
        val state = _uiState.value
        val playerName = validatedPlayerName()
        val rules = RuleSettingsDto(
            jokerCount = state.cpuJokerCount,
            revolution = state.ruleRevolution,
            eightCut = if (state.ruleYaju) true else state.ruleEightCut,
            markLock = state.ruleMarkLock,
            sevenTransfer = state.ruleSevenTransfer,
            yajuRule = state.ruleYaju,
            jackBack = state.ruleJackBack,
            forbiddenFinish = state.ruleForbiddenFinish,
        )
        /*
         * CPU戦は完全ローカル実行。
         * Spring Bootへのログイン・REST・WebSocket接続は一切不要。
         */
        val game = localCpu.start(
            humanName = playerName,
            cpuCount = state.cpuCount,
            difficulty = state.cpuDifficulty,
            rules = rules,
        )
        lastHandledEventId = 0L
        stopRoomRealtime()
        update { copy(cpuActionHistory = emptyList(), cpuTurnAnimation = null, cpuTurnInProgress = false, yajuCutIn = null, ruleCutIns = emptyList()) }
        applyGameState(game)
        startCpuTurnSequence()
    }

    fun startYajuChallenge() = launchAction {
        require(!localSaveFile.exists()) { "中断中のCPU戦があります。再開するか削除してください" }
        val state = _uiState.value
        val playerName = validatedPlayerName()
        val rules = RuleSettingsDto(
            jokerCount = state.cpuJokerCount,
            revolution = state.ruleRevolution,
            eightCut = true,
            markLock = state.ruleMarkLock,
            sevenTransfer = state.ruleSevenTransfer,
            yajuRule = true,
            jackBack = state.ruleJackBack,
            forbiddenFinish = state.ruleForbiddenFinish,
        )
        val game = localCpu.start(
            humanName = playerName,
            cpuCount = state.cpuCount,
            difficulty = state.cpuDifficulty,
            rules = rules,
            yajuChallenge = true,
        )
        lastHandledEventId = 0L
        stopRoomRealtime()
        update {
            copy(
                cpuActionHistory = emptyList(),
                cpuTurnAnimation = null,
                cpuTurnInProgress = false,
                yajuCutIn = null,
                ruleCutIns = emptyList(),
            )
        }
        applyGameState(game)
        startCpuTurnSequence()
    }

    fun createRoom() = launchAction {
        val playerName = validatedPlayerName()
        val response = api.createRoom(playerName)
        enterRoom(response.roomId)
    }

    fun createAllYajuRoom() = launchAction {
        val playerName = validatedPlayerName()
        val response = api.createAllYajuRoom(playerName)
        enterRoom(response.roomId)
    }

    fun joinRoom() = launchAction {
        val state = _uiState.value
        val playerName = validatedPlayerName()
        val roomId = state.roomIdInput.trim().lowercase()
        require(roomId.isNotBlank()) { "ルームIDを入力してください" }
        require(roomId.length == 8) { "ルームIDは8文字です" }

        val response = api.joinRoom(roomId, playerName)
        enterRoom(response.roomId)
    }

    fun refreshState(silent: Boolean = true) {
        if (_uiState.value.gameState?.isLocalCpuGame == true) return
        val roomId = _uiState.value.roomId ?: return
        viewModelScope.launch {
            if (!silent) update { copy(loading = true) }
            runCatching { api.state(roomId) }
                .onSuccess(::applyGameState)
                .onFailure(::handleError)
            if (!silent) update { copy(loading = false) }
        }
    }

    fun updateRoomRules(settings: RuleSettingsDto) = launchAction {
        val room = _uiState.value.gameState ?: error("部屋情報がありません")
        require(room.host && !room.started
            && (room.gameMode == "MULTIPLAYER" || room.gameMode == "MULTI_YAJU_CHALLENGE")) {
            "ルール変更は待機中の部屋のホストだけが行えます"
        }
        require(!settings.yajuRule || settings.eightCut) {
            "野獣ルール使用時は8切りが必須です"
        }
        applyGameState(api.changeRoomRules(requireRoomId(), settings))
        update { copy(infoMessage = "対戦ルールを変更しました") }
    }

    fun prepareRematch() = launchAction {
        val current = _uiState.value.gameState ?: error("ゲーム状態がありません")
        require(current.finished && current.host
                && (current.gameMode == "MULTIPLAYER" || current.gameMode == "MULTI_YAJU_CHALLENGE")) {
            "再戦の準備は対戦終了後にホストのみ操作できます"
        }
        applyGameState(api.rematch(requireRoomId()))
    }

    fun startGame() = launchAction {
        val roomId = requireRoomId()
        applyGameState(api.start(roomId))
    }

    fun toggleCard(index: Int) {
        val state = _uiState.value
        val game = state.gameState ?: return
        val handSize = game.selfPlayer?.hand?.size ?: return
        if (state.cpuTurnInProgress || !game.isMyTurn || index !in 0 until handSize) return

        val selected = state.selectedCardIndices.toMutableSet()
        if (!selected.add(index)) selected.remove(index)
        update { copy(selectedCardIndices = selected) }
    }

    fun playSelected() = launchAction {
        val roomId = requireRoomId()
        val state = _uiState.value
        val game = state.gameState ?: error("ゲーム状態を取得できません")
        val self = game.selfPlayer ?: error("自分の手札を取得できません")
        val selectedCards = state.selectedCardIndices
            .sorted()
            .mapNotNull { self.hand.getOrNull(it) }
        require(selectedCards.isNotEmpty()) { "カードを選択してください" }

        val nextState = if (game.isLocalCpuGame) {
            if (game.isMySevenTransfer) {
                require(selectedCards.size == game.sevenTransfer.cardCount) {
                    "7渡しでは${game.sevenTransfer.cardCount}枚選択してください"
                }
            }
            localCpu.play(selectedCards)
        } else if (game.isMySevenTransfer) {
            require(selectedCards.size == game.sevenTransfer.cardCount) {
                "7渡しでは${game.sevenTransfer.cardCount}枚選択してください"
            }
            api.sevenTransfer(roomId, selectedCards)
        } else {
            api.play(roomId, selectedCards)
        }

        applyGameState(nextState)
        update { copy(selectedCardIndices = emptySet()) }
        if (game.isLocalCpuGame) {
            startCpuTurnSequence()
        }
    }

    fun pass() = launchAction {
        val game = _uiState.value.gameState ?: error("ゲーム状態を取得できません")
        val nextState = if (game.isLocalCpuGame) {
            localCpu.pass()
        } else {
            api.pass(requireRoomId())
        }
        applyGameState(nextState)
        update { copy(selectedCardIndices = emptySet()) }
        if (game.isLocalCpuGame) {
            startCpuTurnSequence()
        }
    }

    fun leaveRoom() = launchAction {
        val game = _uiState.value.gameState
        if (game?.isLocalCpuGame == true) {
            cpuTurnJob?.cancel()
            cpuTurnJob = null
            if (!game.finished) persistLocalCpu()
            else clearSavedSolo()
            localCpu.close()
        } else {
            api.leave(requireRoomId())
        }
        stopRoomRealtime()
        lastHandledEventId = 0L
        update {
            copy(
                screen = DaifugoScreen.MAIN_MENU,
                roomId = null,
                roomIdInput = "",
                gameState = null,
                selectedCardIndices = emptySet(),
                socketConnected = false,
                cpuTurnInProgress = false,
                cpuTurnAnimation = null,
                cpuActionHistory = emptyList(),
                yajuCutIn = null,
                ruleCutIns = emptyList(),
                hasSavedSolo = localSaveFile.isFile,
                infoMessage = if (game?.isLocalCpuGame == true) "CPU戦を中断保存しました" else "部屋から退出しました",
            )
        }
    }

    /** 中断セーブは必ず新しいファイルへ書いてからアトミック置換する。 */
    private fun persistLocalCpu() {
        val save = localCpu.saveCheckpoint()
        val temp = File(localSaveFile.parentFile, "solo-game.save.tmp")
        try {
            FileOutputStream(temp).use { file ->
                ObjectOutputStream(file).use { stream ->
                    stream.writeObject(save)
                    stream.flush()
                    file.fd.sync()
                }
            }
            try {
                Files.move(temp.toPath(), localSaveFile.toPath(),
                    StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING)
            } catch (_: java.nio.file.AtomicMoveNotSupportedException) {
                Files.move(temp.toPath(), localSaveFile.toPath(),
                    StandardCopyOption.REPLACE_EXISTING)
            }
            update { copy(hasSavedSolo = true) }
        } finally { temp.delete() }
    }

    private fun clearSavedSolo() {
        localSaveFile.delete()
        update { copy(hasSavedSolo = false) }
    }

    fun discardSavedSolo() {
        if (_uiState.value.screen == DaifugoScreen.GAME) return
        clearSavedSolo()
    }

    fun resumeSavedSolo() = launchAction {
        require(localSaveFile.isFile) { "保存されたCPU戦がありません" }
        val snapshot = ObjectInputStream(localSaveFile.inputStream()).use { it.readObject() }
        require(snapshot is SoloGameSnapshot) { "保存データが不正です" }
        cpuTurnJob?.cancel()
        cpuTurnJob = null
        lastHandledEventId = 0L
        stopRoomRealtime()
        val restored = localCpu.restoreCheckpoint(snapshot)
        lastHandledEventId = restored.events.maxOfOrNull { it.id } ?: 0L
        update { copy(gameState = restored, cpuActionHistory = emptyList(), cpuTurnAnimation = null,
            cpuTurnInProgress = false, yajuCutIn = null, ruleCutIns = emptyList()) }
        applyGameState(restored)
        startCpuTurnSequence()
    }

    /**
     * CPUの手番を1手ずつ進め、各アクションを人間が確認できる速度で演出する。
     * PLAYは約3秒、PASSと7渡しは少し短く表示する。
     */
    private fun startCpuTurnSequence() {
        cpuTurnJob?.cancel()
        cpuTurnJob = viewModelScope.launch {
            try {
                while (localCpu.hasCpuTurn()) {
                    // 野獣確定カットイン中はCPU演出を進めず、見せ場を潰さない。
                    while (_uiState.value.yajuCutIn != null || _uiState.value.ruleCutIns.isNotEmpty()) {
                        delay(100)
                    }

                    val visibleState = _uiState.value.gameState ?: break
                    val cpu = visibleState.currentPlayer ?: break

                    update {
                        copy(
                            cpuTurnInProgress = true,
                            cpuTurnAnimation = CpuTurnAnimation(
                                id = nextCpuAnimationId(),
                                playerId = cpu.playerId,
                                playerName = cpu.playerName,
                                type = CpuAnimationType.THINKING,
                            ),
                            selectedCardIndices = emptySet(),
                        )
                    }

                    // 一瞬の思考表示を入れて、手番が切り替わったことを認識しやすくする。
                    delay(450)

                    val result = localCpu.executeNextCpuTurn()
                    // CPU演出の途中でアプリが終了しても、実行済みの手を復元できる。
                    if (result.stateAfter.finished) clearSavedSolo() else persistLocalCpu()
                    val animationType = when (result.type) {
                        LocalCpuActionType.PLAY -> CpuAnimationType.PLAY
                        LocalCpuActionType.PASS -> CpuAnimationType.PASS
                        LocalCpuActionType.SEVEN_TRANSFER -> CpuAnimationType.SEVEN_TRANSFER
                    }
                    val history = cpuActionText(
                        playerName = result.playerName,
                        type = animationType,
                        cards = result.cards,
                        targetPlayerName = result.targetPlayerName,
                    )

                    update {
                        copy(
                            cpuTurnAnimation = CpuTurnAnimation(
                                id = nextCpuAnimationId(),
                                playerId = result.playerId,
                                playerName = result.playerName,
                                type = animationType,
                                // 7渡しはUI状態へカード内容を渡さず、枚数だけ保持する。
                                cards = if (animationType == CpuAnimationType.SEVEN_TRANSFER) emptyList() else result.cards,
                                cardCount = result.cards.size,
                                targetPlayerName = result.targetPlayerName,
                            ),
                            cpuActionHistory = (listOf(history) + cpuActionHistory).take(6),
                        )
                    }

                    // カードを手元から場へ運ぶモーションを約3秒見せる。
                    delay(
                        when (animationType) {
                            CpuAnimationType.PLAY -> 3_000L
                            CpuAnimationType.PASS -> 1_500L
                            CpuAnimationType.SEVEN_TRANSFER -> 2_000L
                            CpuAnimationType.THINKING -> 450L
                        }
                    )

                    applyGameState(result.stateAfter)
                    update { copy(cpuTurnAnimation = null) }
                    delay(250)
                }
            } catch (_: kotlinx.coroutines.CancellationException) {
                // 画面遷移・退出時のキャンセルは正常系。
            } catch (throwable: Throwable) {
                handleError(throwable)
            } finally {
                update { copy(cpuTurnInProgress = false, cpuTurnAnimation = null) }
            }
        }
    }

    private fun nextCpuAnimationId(): Long {
        cpuAnimationSequence += 1
        return cpuAnimationSequence
    }

    private fun cpuActionText(
        playerName: String,
        type: CpuAnimationType,
        cards: List<CardDto>,
        targetPlayerName: String?,
    ): String {
        return when (type) {
            CpuAnimationType.PLAY ->
                "$playerName：${cards.joinToString(" ") { it.label }} を出した"
            CpuAnimationType.PASS -> "$playerName：PASS"
            CpuAnimationType.SEVEN_TRANSFER ->
                "$playerName：${cards.size}枚を ${targetPlayerName ?: "隣"} へ7渡し"
            CpuAnimationType.THINKING -> "$playerName：思考中…"
        }
    }

    private suspend fun enterRoom(roomId: String) {
        lastHandledEventId = 0L
        update {
            copy(
                roomId = roomId,
                roomIdInput = roomId,
                screen = DaifugoScreen.ROOM,
                selectedCardIndices = emptySet(),
            )
        }
        applyGameState(api.state(roomId))
        startRoomRealtime(roomId)
    }

    private fun startRoomRealtime(roomId: String) {
        stopRoomRealtime()
        val generation = realtimeGeneration
        connectSocket(roomId, generation)

        // WebSocketが一時的に切れてもゲーム状態が止まって見えないよう、保険として5秒ごとに同期する。
        pollingJob = viewModelScope.launch {
            while (
                _uiState.value.roomId == roomId &&
                realtimeGeneration == generation
            ) {
                delay(5_000)
                runCatching { api.state(roomId) }
                    .onSuccess { state ->
                        if (
                            _uiState.value.roomId == roomId &&
                            realtimeGeneration == generation
                        ) {
                            applyGameState(state)
                        }
                    }
            }
        }
    }

    private fun connectSocket(roomId: String, generation: Long) {
        if (realtimeGeneration != generation || _uiState.value.roomId != roomId) return

        api.connectRoomSocket(
            roomId = roomId,
            onStateChanged = {
                viewModelScope.launch {
                    if (realtimeGeneration != generation || _uiState.value.roomId != roomId) {
                        return@launch
                    }
                    runCatching { api.state(roomId) }
                        .onSuccess { state ->
                            if (
                                realtimeGeneration == generation &&
                                _uiState.value.roomId == roomId
                            ) {
                                applyGameState(state)
                            }
                        }
                }
            },
            onConnectionChanged = { connected ->
                viewModelScope.launch {
                    if (realtimeGeneration != generation || _uiState.value.roomId != roomId) {
                        return@launch
                    }

                    update { copy(socketConnected = connected) }

                    if (!connected) {
                        reconnectJob?.cancel()
                        reconnectJob = launch {
                            delay(3_000)
                            if (
                                realtimeGeneration == generation &&
                                _uiState.value.roomId == roomId
                            ) {
                                connectSocket(roomId, generation)
                            }
                        }
                    }
                }
            },
        )
    }

    private fun stopRoomRealtime() {
        // 先に世代を進めることで、closeに伴う旧WebSocketのcallbackを無効化する。
        realtimeGeneration += 1
        pollingJob?.cancel()
        pollingJob = null
        reconnectJob?.cancel()
        reconnectJob = null
        api.closeRoomSocket()
        update { copy(socketConnected = false) }
    }

    private fun applyGameState(newState: GameStateDto) {
        if (newState.isLocalCpuGame) {
            if (newState.finished) clearSavedSolo()
            else persistLocalCpu()
        }
        // 新しい試合では共有イベント採番が1から始まるため旧IDを引き継がない。
        val previousMatchId = _uiState.value.gameState?.matchId
        if (previousMatchId != newState.matchId) {
            lastHandledEventId = 0L
            update { copy(yajuCutIn = null, ruleCutIns = emptyList(), multiplayerEventHistory = emptyList()) }
        }
        processGameEvents(newState)

        // 再戦で前の結果画面を見逃した場合も試合ID別に戦績を回復する。
        newState.completedMatches.forEach { match ->
            progressRepository.recordMatch(
                matchId = match.matchId,
                rank = match.rank,
                playerCount = match.playerCount,
                yajuStatus = if (match.yajuSuccess) "COMPLETED" else if (match.yajuTarget) "ACTIVE" else "NONE",
                challenge = match.challenge,
            )?.let { result ->
                update { copy(progress = result.progress, lastEarnedExp = result.earnedExp) }
            }
        }

        val previous = _uiState.value.gameState

        if (newState.finished && previous?.finished != true) {
            val self = newState.selfPlayer
            val rank = self?.rank
            if (self != null && rank != null) {
                progressRepository.recordMatch(
                    matchId = newState.matchId ?: newState.roomId,
                    rank = rank,
                    playerCount = newState.players.size,
                    yajuStatus = self.yajuStatus,
                    challenge = newState.gameMode == "YAJU_CHALLENGE"
                        || newState.gameMode == "MULTI_YAJU_CHALLENGE",
                )?.let { matchResult ->
                    update {
                        copy(
                            progress = matchResult.progress,
                            lastEarnedExp = matchResult.earnedExp,
                            infoMessage = "+${matchResult.earnedExp} EXP を獲得",
                        )
                    }
                }
            }
        }

        val turnChanged = previous?.currentPlayerId != newState.currentPlayerId
        val handChanged = previous?.selfPlayer?.hand != newState.selfPlayer?.hand

        val screen = when {
            newState.finished -> DaifugoScreen.RESULT
            newState.started -> DaifugoScreen.GAME
            else -> DaifugoScreen.ROOM
        }

        update {
            copy(
                screen = screen,
                roomId = newState.roomId,
                gameState = newState,
                selectedCardIndices = if (turnChanged || handChanged) emptySet() else selectedCardIndices,
                errorMessage = null,
            )
        }
    }

    /**
     * 未処理の全体共有イベントを音声キューへ変換する。
     * 同じGameStateをポーリングで何度取得してもイベントIDで重複再生しない。
     */
    private fun processGameEvents(state: GameStateDto) {
        val unseen = state.events
            .filter { it.id > lastHandledEventId }
            .sortedBy { it.id }

        if (unseen.isEmpty()) return

        val yajuAvailable = unseen.filter { it.type == "YAJU_AVAILABLE" }
        if (yajuAvailable.isNotEmpty()) {
            /*
             * 初期配牌で複数人が同時に野獣対象になった場合も、
             * 1回のカットインにまとめて全員を表示する。
             */
            update {
                copy(
                    yajuCutIn = YajuCutIn(
                        id = yajuAvailable.maxOf { it.id },
                        playerIds = yajuAvailable.map { it.playerId },
                        playerNames = yajuAvailable.map { it.playerName },
                    )
                )
            }
            _audioCues.tryEmit(GameAudioCue.YAJU_AVAILABLE)
        }

        val fromSevenTransfer = unseen.filter { it.type == "YAJU_SEVEN_TRANSFER" }
        if (fromSevenTransfer.isNotEmpty()) {
            val newest = fromSevenTransfer.last()
            update {
                copy(
                    yajuCutIn = YajuCutIn(
                        id = newest.id,
                        playerIds = listOf(newest.playerId),
                        playerNames = listOf(newest.playerName),
                        fromSevenTransfer = true,
                    ),
                    multiplayerEventHistory = (
                        fromSevenTransfer.asReversed().map {
                            "${it.playerName}：野獣確定"
                        } + multiplayerEventHistory
                    ).take(12),
                )
            }
            _audioCues.tryEmit(GameAudioCue.YAJU_AVAILABLE)
        }

        if (unseen.any { it.type == "YAJU_SUCCESS" }) {
            _audioCues.tryEmit(GameAudioCue.YAJU_SUCCESS)
        }

        val newRuleCutIns = unseen.mapNotNull { event ->
            val type = when (event.type) {
                "PASS" -> if (!state.isLocalCpuGame && state.players.none { it.playerId == event.playerId && it.self }) RuleCutInType.PASS else null
                "EIGHT_CUT" -> RuleCutInType.EIGHT_CUT
                "JACK_BACK" -> RuleCutInType.JACK_BACK
                "EARLY_SHOT" -> RuleCutInType.EARLY_SHOT
                else -> null
            } ?: return@mapNotNull null
            RuleCutIn(event.id, type, event.playerId, event.playerName)
        }
        if (newRuleCutIns.isNotEmpty()) {
            update { copy(ruleCutIns = ruleCutIns + newRuleCutIns) }
        }
        if (!state.isLocalCpuGame) {
            val passes = unseen.filter { it.type == "PASS" }
            if (passes.isNotEmpty()) {
                update { copy(multiplayerEventHistory = (
                    passes.asReversed().map { "${it.playerName}：PASS" } + multiplayerEventHistory
                ).take(12)) }
            }
        }

        lastHandledEventId = maxOf(lastHandledEventId, unseen.maxOf { it.id })
    }

    private fun launchAction(block: suspend () -> Unit) {
        if (_uiState.value.loading) return
        viewModelScope.launch {
            update { copy(loading = true, errorMessage = null, infoMessage = null) }
            runCatching { block() }
                .onFailure(::handleError)
            update { copy(loading = false) }
        }
    }

    private fun handleError(throwable: Throwable) {
        val message = when (throwable) {
            is ApiException -> throwable.message
            is IllegalArgumentException -> throwable.message ?: "入力内容を確認してください"
            else -> throwable.message ?: "通信エラーが発生しました"
        }
        update { copy(errorMessage = message) }
    }

    private fun validatedPlayerName(): String {
        val state = _uiState.value
        require(state.progress.profileConfigured) { "プロフィール設定を完了してください" }
        val playerName = state.progress.displayName.trim()
        require(playerName.isNotBlank()) { "プレイヤー名をプロフィールで設定してください" }
        return playerName
    }

    private fun requireRoomId(): String =
        _uiState.value.roomId ?: error("部屋に参加していません")

    private fun normalizeServerUrl(raw: String): String {
        var result = raw.trim().trimEnd('/')
        require(result.isNotBlank()) { "サーバーURLを入力してください" }
        if (!result.startsWith("http://") && !result.startsWith("https://")) {
            result = "https://$result"
        }
        return result
    }

    private inline fun update(transform: DaifugoUiState.() -> DaifugoUiState) {
        _uiState.value = _uiState.value.transform()
    }

    override fun onCleared() {
        cpuTurnJob?.cancel()
        cpuTurnJob = null
        stopRoomRealtime()
        super.onCleared()
    }

    companion object {
        /**
         * 現在の公開PC/Android共通ゲームサーバー。
         * 公開環境は取得済みドメインへのHTTPS接続を標準とする。
         */
        const val DEFAULT_PUBLIC_SERVER_URL = "https://yaju-daifugou.com"
    }
}
