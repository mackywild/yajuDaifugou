package com.example.daifugo.response;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.Test;

import com.example.daifugo.game.domain.Player;
import com.example.daifugo.room.GameRoom;
import com.example.daifugo.room.GameRoomService;

/** サーバー正本の順位確定前に対戦相手の手札が漏れないことを確認する。 */
class SpectatorHandVisibilityTest {

    @Test
    void onlyRankedPlayerCanSeeRemainingOpponentsHands() {
        GameRoomService service = new GameRoomService();
        GameRoom room = service.createRoom();
        Player winner = new Player("winner", "WINNER");
        Player active = new Player("active", "ACTIVE");
        Player third = new Player("third", "THIRD");
        service.joinRoom(room.getRoomId(), winner);
        service.joinRoom(room.getRoomId(), active);
        service.joinRoom(room.getRoomId(), third);
        service.startGame(room.getRoomId());

        GameStateResponseMapper mapper = new GameStateResponseMapper();

        GameStateResponse before = mapper.map(room, "winner");
        PlayerResponse hidden = find(before, "active");
        assertTrue(hidden.getHandCount() > 0);
        assertTrue(hidden.getHand().isEmpty(), "未上がりの本人に他人の手札を返してはならない");

        winner.assignRank(1);
        GameStateResponse spectator = mapper.map(room, "winner");
        assertEquals(find(spectator, "active").getHandCount(),
                find(spectator, "active").getHand().size());
        assertEquals(find(spectator, "third").getHandCount(),
                find(spectator, "third").getHand().size());

        GameStateResponse nonSpectator = mapper.map(room, "active");
        assertTrue(find(nonSpectator, "third").getHand().isEmpty());
        assertTrue(find(nonSpectator, "winner").getHand().isEmpty(),
                "順位確定済みの他人の手札も未上がりには公開しない");
        assertEquals(find(nonSpectator, "active").getHandCount(),
                find(nonSpectator, "active").getHand().size());
    }

    @Test
    void unboundIdentityNeverGainsSpectatorPrivileges() {
        GameRoomService service = new GameRoomService();
        GameRoom room = service.createRoom();
        service.joinRoom(room.getRoomId(), new Player("a", "A"));
        service.joinRoom(room.getRoomId(), new Player("b", "B"));
        service.startGame(room.getRoomId());
        room.getGameState().getPlayers().get(0).assignRank(1);
        GameStateResponse mapped = new GameStateResponseMapper().map(room, "outsider");
        assertTrue(mapped.getPlayers().stream().allMatch(p -> p.getHand().isEmpty()));
    }

    private static PlayerResponse find(GameStateResponse response, String id) {
        return response.getPlayers().stream()
                .filter(p -> p.getPlayerId().equals(id))
                .findFirst()
                .orElseThrow();
    }
}
