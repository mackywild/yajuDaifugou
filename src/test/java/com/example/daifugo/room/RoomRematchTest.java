package com.example.daifugo.room;

import static org.junit.jupiter.api.Assertions.*;

import java.util.List;

import org.junit.jupiter.api.Test;

import com.example.daifugo.game.domain.Player;
import com.example.daifugo.game.mode.GameMode;
import com.example.daifugo.response.GameStateResponse;
import com.example.daifugo.response.GameStateResponseMapper;

/** 再戦時のホスト権限、ルーム維持、試合IDと戦績安全性を検証する。 */
class RoomRematchTest {
    private static GameRoom setup(GameRoomService rooms) {
        GameRoom room = rooms.createRoom();
        rooms.joinRoom(room.getRoomId(), new Player("host", "HOST"));
        rooms.joinRoom(room.getRoomId(), new Player("guest", "GUEST"));
        rooms.joinRoom(room.getRoomId(), new Player("third", "THIRD"));
        return room;
    }

    private static void finishByAssigningRank(GameRoom room) {
        int rank = 1;
        for (Player player : room.getGameState().getPlayers()) {
            player.assignRank(rank++);
        }
        room.getGameState().finish();
    }

    @Test
    void retainsRoomIdHostMembershipAndResetsGameForNextRound() {
        GameRoomService rooms = new GameRoomService();
        GameRoom room = setup(rooms);
        rooms.startGame(room.getRoomId());
        String firstMatchId = room.getMatchId();
        assertNotNull(firstMatchId);
        assertThrows(IllegalStateException.class,
                () -> rooms.prepareRematch(room.getRoomId(), "host"));
        finishByAssigningRank(room);
        assertThrows(IllegalStateException.class,
                () -> rooms.prepareRematch(room.getRoomId(), "guest"));
        assertThrows(IllegalStateException.class,
                () -> rooms.prepareRematch(room.getRoomId(), "outsider"));
        List<String> participantIds = room.getPlayers().stream().map(Player::getId).toList();

        rooms.prepareRematch(room.getRoomId(), "host");
        assertFalse(room.isStarted());
        assertNull(room.getMatchId());
        assertNull(room.getGameState());
        assertEquals(participantIds, room.getPlayers().stream().map(Player::getId).toList());
        assertTrue(room.isHost("host"));
        assertEquals("HOST", room.getPlayers().get(0).getName());
        assertTrue(room.getPlayers().stream().allMatch(p -> p.getRank() == null && p.getHand().isEmpty()));
        assertSame(room, rooms.getRoom(room.getRoomId()));
        assertEquals(firstMatchId, room.getCompletedMatchesFor("guest").get(0).matchId());
        assertEquals(1, room.getCompletedMatchesFor("host").size());

        rooms.shufflePlayerOrder(room.getRoomId(), "host");
        rooms.startGame(room.getRoomId());
        assertTrue(room.isStarted());
        assertNotEquals(firstMatchId, room.getMatchId());
        assertEquals(1, room.getCompletedMatchesFor("host").size());
        assertThrows(IllegalArgumentException.class,
                () -> room.getCompletedMatchResult(room.getMatchId(), "host"));
        assertEquals(1, room.getCompletedMatchResult(firstMatchId, "host").rank());

        finishByAssigningRank(room);
        rooms.prepareRematch(room.getRoomId(), "host");
        assertEquals(2, room.getCompletedMatchesFor("host").size());
        assertNotEquals(room.getCompletedMatchesFor("host").get(0).matchId(),
                room.getCompletedMatchesFor("host").get(1).matchId());
    }

    @Test
    void archivedResultsAreOnlyReturnedForOwnerAndNeverExposeOtherPlayers() {
        GameRoomService rooms = new GameRoomService();
        GameRoom room = setup(rooms);
        rooms.startGame(room.getRoomId());
        finishByAssigningRank(room);
        rooms.prepareRematch(room.getRoomId(), "host");
        GameStateResponse hostView = new GameStateResponseMapper().map(room, "host");
        GameStateResponse guestView = new GameStateResponseMapper().map(room, "guest");
        assertEquals(1, hostView.getCompletedMatches().size());
        assertEquals(1, guestView.getCompletedMatches().size());
        assertNotEquals(hostView.getCompletedMatches().get(0).rank(),
                guestView.getCompletedMatches().get(0).rank());
        assertTrue(new GameStateResponseMapper().map(room, "outsider").getCompletedMatches().isEmpty());
        assertThrows(IllegalArgumentException.class,
                () -> room.getCompletedMatchResult("forged", "host"));
        assertThrows(IllegalArgumentException.class,
                () -> room.getCompletedMatchResult(hostView.getCompletedMatches().get(0).matchId(), "outsider"));
    }

    @Test
    void rematchIsNotAllowedForSinglePlayerMode() {
        GameRoomService rooms = new GameRoomService();
        GameRoom room = rooms.createRoom(GameMode.CPU, com.example.daifugo.game.config.GameRuleSettings.standard());
        rooms.joinRoom(room.getRoomId(), new Player("host", "HOST"));
        rooms.joinRoom(room.getRoomId(), Player.cpu("cpu", "CPU", com.example.daifugo.game.cpu.CpuDifficulty.EASY));
        rooms.startGame(room.getRoomId());
        finishByAssigningRank(room);
        assertThrows(IllegalStateException.class,
                () -> rooms.prepareRematch(room.getRoomId(), "host"));
    }
}
