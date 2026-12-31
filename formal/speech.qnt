// Model of browser callbacks as untrusted, nondeterministic events.
// Generation IDs are bounded but never reused in this abstraction.
module speech {
  type Speech = { token: int, phase: str, started: bool }
  var s: Speech
  var kind: str
  var callback: int
  pure val tokens = Set(0, 1, 2)
  action init = all { s' = { token: 0, phase: "idle", started: false }, kind' = "init", callback' = 0 }
  action cancel = all {
    s.token < 2,
    s' = { token: s.token + 1, phase: "idle", started: false }, kind' = "cancel", callback' = s.token + 1
  }
  action request = all {
    s.phase == "idle",
    s' = { ...s, phase: "requesting", started: false }, kind' = "request", callback' = s.token
  }
  pure def handle(old: Speech, k: str, t: int): Speech =
    if (t != old.token) old
    else if (k == "start" and old.phase == "requesting") { ...old, phase: "speaking", started: true }
    else if (k == "weak" and old.phase == "requesting") { ...old, phase: "unconfirmed" }
    else if (k == "end" and old.phase.in(Set("requesting", "speaking"))) { ...old, phase: if (old.phase == "speaking") "finished" else "failed" }
    else if (k.in(Set("fail", "timeout")) and old.phase.in(Set("requesting", "speaking"))) { ...old, phase: "failed" }
    else old
  action incoming = {
    nondet k = Set("start", "weak", "end", "fail", "timeout").oneOf()
    nondet t = tokens.oneOf()
    all { s' = handle(s, k, t), kind' = k, callback' = t }
  }
  action step = any { request, cancel, incoming }
  val startEvidence = s.phase.in(Set("speaking", "finished")).implies(s.started)
  val weakNeverConfirmed = (s.phase == "unconfirmed").implies(not(s.started))
  val tokenBounds = s.token.in(tokens)
  // Stale callback handling is the identity transition for every finite state.
  val staleIsolation = tokens.filter(t => t != s.token).forall(t =>
    Set("start", "weak", "end", "fail", "timeout").forall(k => handle(s, k, t) == s))
}
