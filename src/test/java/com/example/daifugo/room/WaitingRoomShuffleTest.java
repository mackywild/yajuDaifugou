package com.example.daifugo.room;

import static org.junit.jupiter.api.Assertions.*;

import java.util.List;

import org.junit.jupiter.api.Test;

import com.example.daifugo.game.config.GameRuleSettings;
import com.example.daifugo.game.cpu.CpuDifficulty;
import com.example.daifugo.game.cpu.CpuGameService;
import com.example.daifugo.game.domain.Player;

/** 待機中の順番シャッフルと既存CPU即時開始の互換性を検証する。 */
class WaitingRoomShuffleTest {

    @Test
    void onlyHostCanShuffleAndPlayerSetIsPreserved() {
        GameRoomService service = new GameRoomService();
        GameRoom room = service.createRoom();
        Player host = new Player("host", "HOST");
        Player guest = new Player("guest", "GUEST");
        Player third = new Player("third", "THIRD");
        service.joinRoom(room.getRoomId(), host);
        service.joinRoom(room.getRoomId(), guest);
        service.joinRoom(room.getRoomId(), third);

        List<String> original = room.getPlayers().stream().map(Player::getId).toList();
        assertThrows(IllegalStateException.class,
                () -> service.shufflePlayerOrder(room.getRoomId(), guest.getId()));
        assertThrows(IllegalStateException.class,
                () -> service.shufflePlayerOrder(room.getRoomId(), "outsider"));
        assertEquals(original, room.getPlayers().stream().map(Player::getId).toList());

        service.shufflePlayerOrder(room.getRoomId(), host.getId());
        List<String> shuffled = room.getPlayers().stream().map(Player::getId).toList();
        assertNotEquals(original, shuffled, "シャッフル後は進行順を更新する");
        assertEquals(original.stream().sorted().toList(), shuffled.stream().sorted().toList());
        assertEquals("host", room.getHostPlayerId(), "順番変更でホスト権限を移譲しない");
    }

    @Test
    void shuffleIsRejectedAfterGameStart() {
        GameRoomService service = new GameRoomService();
        GameRoom room = service.createRoom();
        service.joinRoom(room.getRoomId(), new Player("host", "HOST"));
        service.joinRoom(room.getRoomId(), new Player("guest", "GUEST"));
        service.shufflePlayerOrder(room.getRoomId(), "host");
        List<String> order = room.getPlayers().stream().map(Player::getId).toList();

        service.startGame(room.getRoomId());
        assertEquals(order, room.getGameState().getPlayers().stream().map(Player::getId).toList());
        assertEquals(order.get(0), room.getGameState().getCurrentPlayer().getId(),
                "待機画面の先頭プレイヤーが初手になる");
        assertThrows(IllegalStateException.class,
                () -> service.shufflePlayerOrder(room.getRoomId(), "host"));
        assertEquals(order, room.getPlayers().stream().map(Player::getId).toList());
    }

    @Test
    void soloWaitingRoomCanShuffleAndStartWhenPlayerRequestsIt() {
        GameRoomService service = new GameRoomService();
        CpuGameService cpu = new CpuGameService(service);
        CpuGameService.CpuGameCreation creation = cpu.createWaitingGameForAnimatedClient(
                "SOLO", 3, CpuDifficulty.EASY, GameRuleSettings.standard(), false);
        GameRoom room = creation.room();
        assertFalse(room.isStarted());
        assertEquals(4, room.getPlayerCount());
        assertTrue(room.isHost(creation.humanPlayer().getId()));

        service.shufflePlayerOrder(room.getRoomId(), creation.humanPlayer().getId());
        List<String> order = room.getPlayers().stream().map(Player::getId).toList();
        service.startGame(room.getRoomId());
        assertTrue(room.isStarted());
        assertEquals(order, room.getGameState().getPlayers().stream().map(Player::getId).toList());
        assertEquals(order.get(0), room.getGameState().getCurrentPlayer().getId(),
                "待機画面の先頭プレイヤーが初手になる");
    }

    @Test
    void waitingChallengeAndLegacyImmediateStartRemainCompatible() {
        GameRoomService service = new GameRoomService();
        CpuGameService cpu = new CpuGameService(service);
        CpuGameService.CpuGameCreation challenge = cpu.createWaitingGameForAnimatedClient(
                "CHALLENGE", 3, CpuDifficulty.EASY, GameRuleSettings.standard(), true);
        assertFalse(challenge.room().isStarted());
        service.shufflePlayerOrder(challenge.room().getRoomId(), challenge.humanPlayer().getId());
        service.startYajuChallenge(challenge.room().getRoomId(), challenge.humanPlayer().getId());
        assertTrue(challenge.room().isStarted());
        assertEquals(challenge.room().getPlayers().get(0).getId(),
                challenge.room().getGameState().getCurrentPlayer().getId(),
                "野獣チャレンジでも待機順先頭から開始する");

        assertTrue(cpu.createGameForAnimatedClient(
                "LEGACY", 2, CpuDifficulty.EASY, GameRuleSettings.standard()).room().isStarted());
    }

    @Test
    void emptyOrSoloWaitingRoomCannotShuffle() {
        GameRoomService service = new GameRoomService();
        GameRoom room = service.createRoom();
        service.joinRoom(room.getRoomId(), new Player("host", "HOST"));
        assertThrows(IllegalStateException.class,
                () -> service.shufflePlayerOrder(room.getRoomId(), "host"));
    }
}
