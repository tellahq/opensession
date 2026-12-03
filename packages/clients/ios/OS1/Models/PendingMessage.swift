import Foundation

/// A message the server accepted into the conversation that no run has picked
/// up yet: its row is in the transcript, but its delivery still waits in the
/// queue (`queue_update.pendingDeliveryIds`). The web fades it and offers Edit
/// and Delete (MessageBubble.tsx's `PendingMessageActions`); so does this app.
enum PendingMessage {
    /// Whether `entry` draws as your own waiting message. Only a
    /// server-accepted row qualifies: an outbox or local echo (`local-…`)
    /// has its own pending treatment, and a teammate's message is theirs
    /// to take back. `credit` is the bubble's attribution, nil for your own.
    static func isWaiting(
        _ entry: TranscriptEntry,
        pendingDeliveryIds: Set<String>,
        credit: MessageAttribution.Credit?
    ) -> Bool {
        entry.isUser
            && entry.notice == nil
            && !entry.id.hasPrefix("local-")
            && pendingDeliveryIds.contains(entry.id)
            && credit == nil
    }

    /// A user row with nothing left to show. Deleting a waiting message
    /// upserts its row with empty content, and every client drops such a row
    /// (the web's MessageBubble renders nothing for it), so it leaves the
    /// conversation instead of leaving a gap.
    static func isEmptied(_ entry: TranscriptEntry) -> Bool {
        guard entry.isUser, entry.notice == nil, entry.turnBoundary != true,
              entry.contentClamped != true else {
            return false
        }
        let hasFiles = switch entry.files {
        case nil, .null: false
        case .array(let items): !items.isEmpty
        default: true
        }
        return entry.text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            && (entry.images ?? []).isEmpty
            && (entry.videos ?? []).isEmpty
            && (entry.pastedTexts ?? []).isEmpty
            && !hasFiles
    }
}
