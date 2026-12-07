package com.example.daifugo.response;

import com.example.daifugo.game.domain.PendingSevenTransfer;
import com.example.daifugo.game.domain.GameState;
import java.util.List;

/**
 * 7渡し保留状態をクライアントへ返すDTO。
 */
public class SevenTransferResponse {
    private final boolean pending;
    private final String sourcePlayerId;
    private final String targetPlayerId;
    private final int cardCount;
    private final List<ReceivedNotice> receivedNotices;

    public record ReceivedNotice(long id, String sourcePlayerName, List<CardResponse> cards) {
    }

    public SevenTransferResponse(
            boolean pending,
            String sourcePlayerId,
            String targetPlayerId,
            int cardCount,
            List<ReceivedNotice> receivedNotices
    ) {
        this.pending = pending;
        this.sourcePlayerId = sourcePlayerId;
        this.targetPlayerId = targetPlayerId;
        this.cardCount = cardCount;
        this.receivedNotices = List.copyOf(receivedNotices);
    }

    public static SevenTransferResponse none() {
        return new SevenTransferResponse(false, null, null, 0, List.of());
    }

    public static SevenTransferResponse from(PendingSevenTransfer pending) {
        return from(pending, List.of());
    }

    public static SevenTransferResponse from(PendingSevenTransfer pending,
                                             List<GameState.SevenTransferReceipt> receipts) {
        List<ReceivedNotice> notices = receipts.stream()
                .map(receipt -> new ReceivedNotice(
                        receipt.id(), receipt.sourcePlayerName(),
                        receipt.cards().stream().map(CardResponse::from).toList()))
                .toList();
        if (pending == null) {
            return new SevenTransferResponse(false, null, null, 0, notices);
        }
        return new SevenTransferResponse(true, pending.sourcePlayerId(),
                pending.targetPlayerId(), pending.cardCount(), notices);
    }

    public boolean isPending() { return pending; }
    public String getSourcePlayerId() { return sourcePlayerId; }
    public String getTargetPlayerId() { return targetPlayerId; }
    public int getCardCount() { return cardCount; }
    public List<ReceivedNotice> getReceivedNotices() { return receivedNotices; }
}
