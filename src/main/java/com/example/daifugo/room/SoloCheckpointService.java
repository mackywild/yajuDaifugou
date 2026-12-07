package com.example.daifugo.room;

import java.io.IOException;
import java.io.ObjectInputFilter;
import java.io.ObjectInputStream;
import java.io.ObjectOutputStream;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.security.SecureRandom;
import java.util.HexFormat;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import com.example.daifugo.game.mode.GameMode;
import com.example.daifugo.game.save.SoloGameSnapshot;

/** ローカルサーバーディスクへCPU戦を原子的に保存。トークンは再開権限として扱う。 */
@Service
public class SoloCheckpointService {
    private final SecureRandom random = new SecureRandom();
    private final Map<String, String> roomTokens = new ConcurrentHashMap<>();
    private final Path folder;

    public SoloCheckpointService(@Value("${daifugo.solo-save-dir:${user.home}/.daifugo/solo-saves}") String saveDir) {
        folder = Path.of(saveDir).toAbsolutePath().normalize();
    }

    public synchronized String save(GameRoom room, String humanId) {
        synchronized (room) {
            if ((room.getGameMode() != GameMode.CPU && room.getGameMode() != GameMode.YAJU_CHALLENGE)
                    || !room.isStarted() || room.isFinished()
                    || room.getPlayers().stream().noneMatch(p -> p.getId().equals(humanId) && !p.isCpu())) {
                throw new IllegalStateException("進行中の本人のCPU戦のみ保存できます");
            }
            String token = roomTokens.computeIfAbsent(room.getRoomId(), key -> {
                byte[] bytes = new byte[32];
                random.nextBytes(bytes);
                return HexFormat.of().formatHex(bytes);
            });
            SoloGameSnapshot snapshot = new SoloGameSnapshot(
                    SoloGameSnapshot.CURRENT_VERSION, room.getGameState(), room.getRuleSettings(),
                    humanId, room.getMatchId(), room.getRoomId(), room.getGameMode(),
                    System.currentTimeMillis());
            try {
                Files.createDirectories(folder);
                Path destination = file(token);
                Path temporary = Files.createTempFile(folder, "checkpoint-", ".tmp");
                try {
                    try (ObjectOutputStream output = new ObjectOutputStream(Files.newOutputStream(temporary))) {
                        output.writeObject(snapshot);
                    }
                    try {
                        Files.move(temporary, destination,
                                StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
                    } catch (AtomicMoveNotSupportedException ignored) {
                        Files.move(temporary, destination, StandardCopyOption.REPLACE_EXISTING);
                    }
                } finally {
                    Files.deleteIfExists(temporary);
                }
                return token;
            } catch (IOException e) {
                throw new IllegalStateException("CPU戦の保存に失敗しました", e);
            }
        }
    }

    /** チェックポイントが存在するルームだけ自動保存する。未登録CPU戦は変更しない。 */
    public void saveIfRegistered(GameRoom room) {
        if (room.getGameMode() != GameMode.CPU && room.getGameMode() != GameMode.YAJU_CHALLENGE) return;
        String token = roomTokens.get(room.getRoomId());
        if (token == null) return;
        synchronized (room) {
            if (room.isFinished()) {
                delete(token);
            } else {
                String humanId = room.getPlayers().stream()
                        .filter(p -> !p.isCpu()).findFirst().orElseThrow().getId();
                save(room, humanId);
            }
        }
    }

    public synchronized SoloGameSnapshot load(String token) {
        Path path = file(token);
        if (!Files.isRegularFile(path)) throw new IllegalArgumentException("保存されたCPU戦が見つかりません");
        try (ObjectInputStream input = new ObjectInputStream(Files.newInputStream(path))) {
            input.setObjectInputFilter(info -> {
                if (info.depth() > 40 || info.references() > 10000 || info.streamBytes() > 1_500_000)
                    return ObjectInputFilter.Status.REJECTED;
                if (info.serialClass() == null) return ObjectInputFilter.Status.UNDECIDED;
                Class<?> type = info.serialClass();
                while (type.isArray()) type = type.getComponentType();
                String name = type.getName();
                return type.isPrimitive() || name.startsWith("java.lang.")
                        || name.startsWith("java.util.")
                        || name.startsWith("com.example.daifugo.game.")
                        ? ObjectInputFilter.Status.ALLOWED : ObjectInputFilter.Status.REJECTED;
            });
            Object value = input.readObject();
            if (!(value instanceof SoloGameSnapshot snapshot)
                    || snapshot.version() != SoloGameSnapshot.CURRENT_VERSION
                    || snapshot.state().isFinished()
                    || !snapshot.state().getPlayers().stream()
                        .anyMatch(p -> p.getId().equals(snapshot.humanPlayerId()) && !p.isCpu())) {
                throw new IllegalStateException("CPU戦の保存データが不正です");
            }
            roomTokens.put(snapshot.roomId(), token);
            return snapshot;
        } catch (IOException | ClassNotFoundException e) {
            throw new IllegalStateException("CPU戦の保存データを読み込めません", e);
        }
    }

    public synchronized void delete(String token) {
        try {
            Files.deleteIfExists(file(token));
            roomTokens.entrySet().removeIf(e -> e.getValue().equals(token));
        } catch (IOException e) {
            throw new IllegalStateException("保存データの削除に失敗しました", e);
        }
    }

    private Path file(String token) {
        if (token == null || !token.matches("[0-9a-f]{64}")) {
            throw new IllegalArgumentException("再開トークンが不正です");
        }
        return folder.resolve(token + ".save");
    }
}
