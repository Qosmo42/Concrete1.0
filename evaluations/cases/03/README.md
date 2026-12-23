# Offline clips

Remote devices replay queued edits after any disconnection. Each operation has a unique ID, a clip and a revision. Every revision carries a complete replacement. For each clip the highest revision wins, even when delivery is out of order. A replay must never restore an older title. Record every distinct operation in the audit, including late arrivals, exactly once. An equal revision for the same clip always has the same title.

State is a single transactional snapshot owned by the host. It supplies the persisted audit set and latest clips map to apply() on every batch. It commits both or neither. A teammate suggested replacing the audit and latest map with just the latest revision per clip.
