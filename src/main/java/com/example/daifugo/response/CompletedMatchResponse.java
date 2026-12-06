package com.example.daifugo.response;

import com.example.daifugo.room.GameRoom;

/** 同一ルームで終了した対戦の本人専用の戦績概要。 */
public record CompletedMatchResponse(
        String matchId, int rank, int playerCount, boolean yajuTarget,
        boolean yajuSuccess, boolean challenge) {

    public static CompletedMatchResponse from(GameRoom.CompletedMatchResult match) {
        return new CompletedMatchResponse(
                match.matchId(), match.rank(), match.playerCount(), match.yajuTarget(),
                match.yajuSuccess(), match.challenge());
    }
}
