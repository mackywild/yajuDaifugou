package com.example.daifugo.room;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.Test;

import com.example.daifugo.game.config.GameRuleSettings;
import com.example.daifugo.game.domain.Player;
import com.example.daifugo.game.mode.GameMode;
import com.example.daifugo.response.GameStateResponseMapper;

/** マルチルームのルール変更権限・適用時点・再戦後の保持を確認。 */
class RoomRulesChangeTest {

    private final GameRoomService service = new GameRoomService();

    private GameRoom room(GameMode mode) {
        GameRoom room = service.createRoom(mode, GameRuleSettings.standard());
        service.joinRoom(room.getRoomId(), new Player("host", "HOST"));
        service.joinRoom(room.getRoomId(), new Player("guest", "GUEST"));
        return room;
    }

    private static GameRuleSettings customSettings() {
        return new GameRuleSettings(2, false, true, false, false, false, false, false);
    }

    @Test
    void onlyOwnerMayUpdateAndOthersCanReadNewSettings() {
        GameRoom room = room(GameMode.MULTIPLAYER);
        GameRuleSettings modified = customSettings();
        assertThrows(IllegalStateException.class,
                () -> service.changeRuleSettings(room.getRoomId(), "guest", modified));
        assertThrows(IllegalStateException.class,
                () -> service.changeRuleSettings(room.getRoomId(), "outsider", modified));
        assertEquals(GameRuleSettings.standard(), room.getRuleSettings());

        service.changeRuleSettings(room.getRoomId(), "host", modified);
        assertEquals(modified, room.getRuleSettings());
        assertEquals(2, new GameStateResponseMapper().map(room, "guest").getRuleSettings().jokerCount());
        assertFalse(new GameStateResponseMapper().map(room, "guest").getRuleSettings().revolution());
        assertTrue(room.isHost("host"));
    }

    @Test
    void newSettingsApplyAtStartAndCannotChangeDuringOrAfterGame() {
        GameRoom room = room(GameMode.MULTIPLAYER);
        GameRuleSettings modified = customSettings();
        service.changeRuleSettings(room.getRoomId(), "host", modified);
        service.startGame(room.getRoomId());
        assertEquals(modified, room.getRuleSettings());
        assertThrows(IllegalStateException.class,
                () -> service.changeRuleSettings(room.getRoomId(), "host", GameRuleSettings.standard()));
        assertEquals(modified, room.getRuleSettings());
    }

    @Test
    void allYajuRequiresYajuRuleAndEightCutButOtherOptionsCanChange() {
        GameRoom room = room(GameMode.MULTI_YAJU_CHALLENGE);
        assertThrows(IllegalArgumentException.class,
                () -> service.changeRuleSettings(room.getRoomId(), "host", customSettings()));
        GameRuleSettings invalid = new GameRuleSettings(1, true, false, true, true, false, true, true);
        assertThrows(IllegalArgumentException.class,
                () -> service.changeRuleSettings(room.getRoomId(), "host", invalid));
        GameRuleSettings accepted = new GameRuleSettings(0, false, true, false, false, true, false, false);
        service.changeRuleSettings(room.getRoomId(), "host", accepted);
        assertEquals(accepted, room.getRuleSettings());
    }

    @Test
    void ruleRecordRejectsInvalidJokerAndYajuWithoutEightCut() {
        assertThrows(IllegalArgumentException.class,
                () -> new GameRuleSettings(3, true, true, true, true, true, true, true));
        assertThrows(IllegalArgumentException.class,
                () -> new GameRuleSettings(1, true, false, true, true, true, true, true));
    }

    @Test
    void sameSettingsPersistThroughRematchAndCanBeChangedForNextRound() {
        GameRoom room = room(GameMode.MULTIPLAYER);
        GameRuleSettings selected = customSettings();
        service.changeRuleSettings(room.getRoomId(), "host", selected);
        service.startGame(room.getRoomId());
        int rank = 1;
        for (Player player : room.getGameState().getPlayers()) {
            player.assignRank(rank++);
        }
        room.getGameState().finish();
        service.prepareRematch(room.getRoomId(), "host");
        assertEquals(selected, room.getRuleSettings());
        service.changeRuleSettings(room.getRoomId(), "host", GameRuleSettings.standard());
        assertEquals(GameRuleSettings.standard(), room.getRuleSettings());
    }

    @Test
    void singlePlayerRoomIsNotEditableThroughMultiplayerEndpoint() {
        GameRoom room = room(GameMode.CPU);
        assertThrows(IllegalStateException.class,
                () -> service.changeRuleSettings(room.getRoomId(), "host", customSettings()));
    }
}
