package com.example.daifugo.room;

import static org.junit.jupiter.api.Assertions.*;

import java.nio.file.Path;
import java.util.List;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import com.example.daifugo.game.config.GameRuleSettings;
import com.example.daifugo.game.domain.Card;
import com.example.daifugo.game.domain.GameEventType;
import com.example.daifugo.game.domain.GameState;
import com.example.daifugo.game.domain.Mark;
import com.example.daifugo.game.domain.PendingSevenTransfer;
import com.example.daifugo.game.domain.Player;
import com.example.daifugo.game.domain.Rank;
import com.example.daifugo.game.mode.GameMode;
import com.example.daifugo.game.service.GameEngineFactory;
import com.example.daifugo.game.save.SoloGameSnapshot;

/** 永続チェックポイントはルームのTTL・アプリ再起動に依存しない。 */
class SoloCheckpointServiceTest {
    @TempDir Path directory;

    private GameRoom startedCpuRoom() {
        GameRuleSettings rules = GameRuleSettings.standard();
        GameRoom room = new GameRoom("abcdef12", GameMode.CPU, rules);
        Player human = new Player("human-1", "HUMAN");
        Player cpu = Player.cpu("cpu-1", "CPU-1",
                com.example.daifugo.game.cpu.CpuDifficulty.NORMAL);
        human.addCards(List.of(new Card(Mark.SPADE, Rank.SEVEN),
                new Card(Mark.CLUB, Rank.TEN)));
        cpu.addCards(List.of(new Card(Mark.HEART, Rank.EIGHT),
                new Card(Mark.DIAMOND, Rank.THREE)));
        room.addPlayer(human);
        room.addPlayer(cpu);
        GameState state = new GameState(room.getPlayers());
        state.start();
        state.toggleRevolution();
        state.activateJackBack();
        state.lockMark(Mark.CLUB);
        state.updateField(com.example.daifugo.game.domain.CardCombination.of(
                List.of(new Card(Mark.SPADE, Rank.SEVEN))), 0);
        state.beginSevenTransfer(new PendingSevenTransfer(
                human.getId(), cpu.getId(), 1, false));
        state.emitEvent(GameEventType.PASS, cpu);
        room.start(state, new GameEngineFactory().create(rules));
        return room;
    }

    @Test
    void checkpointRoundTripRestoresAllGameDetailsWithoutNewMatchId() {
        GameRoom original = startedCpuRoom();
        SoloCheckpointService service = new SoloCheckpointService(directory.toString());
        String token = service.save(original, "human-1");

        assertEquals(64, token.length());
        assertEquals(token, service.save(original, "human-1"),
                "同一試合のセーブキーを維持する");

        // 別プロセス相当: 保存サービスの新しいインスタンスからディスク復元
        SoloGameSnapshot saved = new SoloCheckpointService(directory.toString()).load(token);
        GameRoom restored = new GameRoom(saved.roomId(), saved.mode(), saved.rules());
        saved.state().getPlayers().forEach(restored::addPlayer);
        restored.restoreCpuGame(saved, new GameEngineFactory().create(saved.rules()));

        assertEquals(original.getMatchId(), restored.getMatchId());
        assertEquals(original.getRoomId(), restored.getRoomId());
        assertEquals("human-1", saved.humanPlayerId());
        GameState state = restored.getGameState();
        assertTrue(state.isRevolution());
        assertTrue(state.isJackBack());
        assertFalse(state.isStrengthReversed(), "革命とJバックの相殺を保持");
        assertEquals(Mark.CLUB, state.getLockedMark());
        assertTrue(state.hasPendingSevenTransfer());
        assertEquals(1, state.getPendingSevenTransfer().cardCount());
        assertEquals(1, state.getEvents().size());
        assertEquals(GameEventType.PASS, state.getEvents().get(0).type());
        assertEquals(original.getPlayers().get(0).getHand(),
                restored.getPlayers().get(0).getHand());
        assertEquals(original.getPlayers().get(1).getHand(),
                restored.getPlayers().get(1).getHand());
        assertSame(state.getPlayers().get(0), restored.getPlayers().get(0));
    }

    @Test
    void checkpointCannotSaveMultiplayerOrReadInvalidTokens() {
        SoloCheckpointService service = new SoloCheckpointService(directory.toString());
        assertThrows(IllegalArgumentException.class, () -> service.load("../../etc/passwd"));
        assertThrows(IllegalArgumentException.class, () -> service.load("wrong"));
        GameRoom multi = new GameRoom("abcdefgh", GameMode.MULTIPLAYER, GameRuleSettings.standard());
        assertThrows(IllegalStateException.class, () -> service.save(multi, "human"));
    }

    @Test
    void deletionRemovesSnapshot() {
        SoloCheckpointService service = new SoloCheckpointService(directory.toString());
        String token = service.save(startedCpuRoom(), "human-1");
        service.delete(token);
        assertThrows(IllegalArgumentException.class, () -> service.load(token));
    }
}
