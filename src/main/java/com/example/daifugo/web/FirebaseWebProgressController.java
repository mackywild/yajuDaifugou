package com.example.daifugo.web;

import java.util.Map;

import com.example.daifugo.game.domain.Player;
import com.example.daifugo.game.domain.YajuStatus;
import com.example.daifugo.game.mode.GameMode;
import com.example.daifugo.room.GameRoom;
import com.example.daifugo.room.GameRoomService;

import jakarta.servlet.http.HttpSession;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Firebase UIDに紐付くWebブラウザ版の進行データAPI。 */
@RestController
@RequestMapping("/api/users/me")
public class FirebaseWebProgressController {
    private final FirebaseWebProgressService progressService;
    private final GameRoomService roomService;

    public FirebaseWebProgressController(
            FirebaseWebProgressService progressService,
            GameRoomService roomService) {
        this.progressService = progressService;
        this.roomService = roomService;
    }

    @GetMapping("/progress")
    public Map<String, Object> load(HttpSession session) {
        return progressService.load(requireUid(session));
    }

    @PostMapping("/progress/migrate")
    public Map<String, Object> migrate(
            @RequestBody Map<String, Object> legacy, HttpSession session) {
        return Map.of("progress", progressService.migrate(requireUid(session), legacy));
    }

    @PatchMapping("/profile")
    public Map<String, Object> profile(
            @RequestBody ProfileRequest request, HttpSession session) {
        return Map.of("progress", progressService.saveProfile(requireUid(session), request.displayName()));
    }

    @PatchMapping("/settings")
    public Map<String, Object> settings(
            @RequestBody SettingsRequest request, HttpSession session) {
        return Map.of("progress", progressService.saveBgm(requireUid(session), request.bgm()));
    }

    @PatchMapping("/settings/volume")
    public Map<String, Object> volume(
            @RequestBody BgmVolumeRequest request, HttpSession session) {
        return Map.of("progress", progressService.saveBgmVolume(requireUid(session), request.volume()));
    }

    @PostMapping("/equipment")
    public Map<String, Object> equipment(
            @RequestBody EquipmentRequest request, HttpSession session) {
        return Map.of("progress", progressService.equip(requireUid(session), request.itemId()));
    }

    @PostMapping("/missions/{missionId}/claim")
    public Map<String, Object> claim(
            @PathVariable String missionId, HttpSession session) {
        return Map.of("progress", progressService.claimMission(requireUid(session), missionId));
    }

    @PostMapping("/presents/{presentId}/receive")
    public Map<String, Object> receive(
            @PathVariable String presentId, HttpSession session) {
        return Map.of("progress", progressService.receive(requireUid(session), presentId));
    }

    @PostMapping("/presents/receive-all")
    public Map<String, Object> receiveAll(HttpSession session) {
        return Map.of("progress", progressService.receiveAll(requireUid(session)));
    }

    /**
     * 部屋IDとは別の試合IDをキーとして、再戦後も各試合の戦績を冪等に保存する。
     * 古いWebクライアント向けにはmatchId未指定時に現試合を使用する。
     */
    @PostMapping("/matches/{roomId}/record")
    public Map<String, Object> record(
            @PathVariable String roomId,
            @RequestParam(required = false) String matchId,
            HttpSession session) {
        String uid = requireUid(session);
        Object activeRoomId = session.getAttribute(GameApiController.SESSION_ROOM_ID);
        Object activePlayerId = session.getAttribute(GameApiController.SESSION_PLAYER_ID);
        if (!roomId.equals(activeRoomId) || !(activePlayerId instanceof String playerId)) {
            throw new IllegalArgumentException("この対戦のプレイヤーではありません");
        }
        GameRoom room = roomService.getRoom(roomId);
        GameRoom.CompletedMatchResult result;
        synchronized (room) {
            if (!room.containsPlayer(playerId)) {
                throw new IllegalArgumentException("この部屋に参加していません");
            }
            String resolvedMatchId = matchId == null ? room.getMatchId() : matchId;
            result = room.getCompletedMatchResult(resolvedMatchId, playerId);
        }
        return Map.of("progress", progressService.recordMatch(
                uid, result.matchId(), result.rank(), result.yajuTarget(),
                result.yajuSuccess(), result.challenge()));
    }

    private static String requireUid(HttpSession session) {
        Object uid = session.getAttribute(AuthController.FIREBASE_UID_SESSION_KEY);
        if (!(uid instanceof String firebaseUid) || firebaseUid.isBlank()) {
            throw new IllegalArgumentException("Googleログインが必要です");
        }
        return firebaseUid;
    }

    public record ProfileRequest(String displayName) {}
    public record SettingsRequest(boolean bgm) {}
    public record BgmVolumeRequest(int volume) {}
    public record EquipmentRequest(String itemId) {}
}
