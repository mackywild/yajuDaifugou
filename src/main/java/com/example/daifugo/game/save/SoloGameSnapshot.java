package com.example.daifugo.game.save;

import java.io.Serializable;
import java.util.Objects;

import com.example.daifugo.game.config.GameRuleSettings;
import com.example.daifugo.game.domain.GameState;
import com.example.daifugo.game.mode.GameMode;

/**
 * CPU戦の永続化スナップショット。非公開の手札を含むため本人端末・サーバー内部にのみ保存し、
 * APIレスポンスとしては公開しない。
 */
public record SoloGameSnapshot(
        int version,
        GameState state,
        GameRuleSettings rules,
        String humanPlayerId,
        String matchId,
        String roomId,
        GameMode mode,
        long savedAt
) implements Serializable {
    private static final long serialVersionUID = 1L;
    public static final int CURRENT_VERSION = 1;

    public SoloGameSnapshot {
        if (version != CURRENT_VERSION) {
            throw new IllegalArgumentException("対応していないCPU戦保存形式です");
        }
        Objects.requireNonNull(state, "state");
        Objects.requireNonNull(rules, "rules");
        Objects.requireNonNull(humanPlayerId, "humanPlayerId");
        Objects.requireNonNull(matchId, "matchId");
        Objects.requireNonNull(roomId, "roomId");
        Objects.requireNonNull(mode, "mode");
        if (mode != GameMode.CPU && mode != GameMode.YAJU_CHALLENGE) {
            throw new IllegalArgumentException("CPU戦以外は中断保存できません");
        }
        if (state.getPlayers().stream().noneMatch(p -> p.getId().equals(humanPlayerId) && !p.isCpu())) {
            throw new IllegalArgumentException("保存データに操作プレイヤーがありません");
        }
    }
}
