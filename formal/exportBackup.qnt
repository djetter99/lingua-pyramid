// Current vs stale generation abstraction: a pending async callback is
// attached to exactly one dialog operation, not to a later dialog.
module exportBackup {
  type UI = { open: bool, show: bool, status: str, pending: bool, live: int, disk: int }
  var u: UI
  var event: str
  action init = all {
    u' = { open: false, show: false, status: "", pending: false, live: 1, disk: 0 }, event' = "init"
  }
  action reopen = all { u' = { ...u, open: true, show: false, status: "", pending: false }, event' = "open" }
  action close = all { u' = { ...u, open: false, pending: false }, event' = "close" }
  action download = all { u.open, u' = { ...u, show: true, status: "requested", pending: false }, event' = "download" }
  action downloadFailure = all { u.open, u' = { ...u, show: true, status: "fallback", pending: false }, event' = "download-fail" }
  action shareOrCopy = all { u.open, u' = { ...u, show: true, status: "pending", pending: true }, event' = "async" }
  action completion = all {
    u.open and u.pending,
    nondet result = Set("completed", "fallback", "canceled").oneOf()
    all { u' = { ...u, status: result, pending: false }, event' = "current-completion" }
  }
  action staleCompletion = all { u' = u, event' = "stale-completion" }
  action step = any { reopen, close, download, downloadFailure, shareOrCopy, completion, staleCompletion }
  val readOnly = u.live == 1 and u.disk == 0
  val fallbackVisible = (u.open and u.status != "").implies(u.show)
  val pendingInDialog = u.pending.implies(u.open and u.show and u.status == "pending")
}
