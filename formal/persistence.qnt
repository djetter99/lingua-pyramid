// An opaque snapshot identity denotes the *entire* serialized record:
// all cursors, knowledge, introductions, preferences, undo & redo.
// A single localStorage write replaces the entire record atomically.
module persistence {
  type Persist = { live: int, disk: int, previousDisk: int, attempted: int, status: str }
  var p: Persist
  var event: str
  pure val snapshots = Set(0, 1, 2)
  action init = all {
    p' = { live: 0, disk: 0, previousDisk: 0, attempted: 0, status: "idle" },
    event' = "init"
  }
  // Successful synchronous write and exact readback.
  action saveOk(target: int): bool = all {
    p' = { live: target, disk: target, previousDisk: p.disk, attempted: target, status: "confirmed" },
    event' = "save-ok"
  }
  // A rejected setItem cannot write any portion of the candidate.
  action writeRejected(target: int): bool = all {
    p' = { live: target, disk: p.disk, previousDisk: p.disk, attempted: target, status: "failed" },
    event' = "write-failed"
  }
  // Successful setItem, but readback may fail; do not claim confirmation.
  action readbackRejected(target: int): bool = all {
    p' = { live: target, disk: target, previousDisk: p.disk, attempted: target, status: "unconfirmed" },
    event' = "read-failed"
  }
  action reload = all {
    p' = { ...p, live: p.disk, attempted: p.disk, status: "idle" },
    event' = "reload"
  }
  action exportSnapshot = all { p' = p, event' = "export" }
  action step = any {
    nondet target = snapshots.oneOf()
    any { saveOk(target), writeRejected(target), readbackRejected(target) },
    reload,
    exportSnapshot
  }
  val completeSnapshot = p.live.in(snapshots) and p.disk.in(snapshots)
  val truthfulConfirmation = (p.status == "confirmed").implies(p.live == p.disk and p.disk == p.attempted)
  val rejectedWritePreservesDisk = (p.status == "failed").implies(p.disk == p.previousDisk)
  val reloadUsesDisk = (event == "reload").implies(p.live == p.disk)
}
