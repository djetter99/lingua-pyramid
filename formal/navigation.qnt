// Independent finite abstraction of the visible lesson navigator.
// Two sentences, two practice units, three examples per unit.
// Internal SELECT transitions are drained just as in the browser adapter.
module navigation {
  type Nav = {
    pos: int, phase: str, unit: int, example: int,
    queue: List[int], covered: bool, review: int,
    wasComplete: bool, completed: bool, running: bool, guided: bool,
    heard: Set[int], taught: Set[int], introduced: Set[int],
    armed: bool, reflecting: bool
  }
  var n: Nav
  var event: str
  pure def original(s: Nav): Nav = { ...s, phase: "original", unit: 0, example: 0, queue: [], covered: false, review: 0, wasComplete: false, heard: Set(), armed: false, reflecting: false }
  pure def nextSentence(s: Nav): Nav =
    if (s.pos == 1) original({ ...s, completed: true, running: false })
    else original({ ...s, pos: s.pos + 1, completed: false })
  pure def choose(s: Nav): Nav =
    if (s.queue.length() > 0)
      { ...s, phase: "example", unit: s.queue[0], queue: s.queue.tail(), example: 0, heard: Set(), armed: false, reflecting: false }
    else if (s.review != 0)
      original({ ...s, completed: s.wasComplete, running: false })
    else if (s.covered)
      { ...s, phase: "replay", unit: 0, example: 0, heard: Set(), armed: false, reflecting: false }
    else nextSentence(s)
  pure def pending(s: Nav): List[int] =
    if (s.taught.contains(1)) (if (s.taught.contains(2)) List() else List(2)) else (if (s.taught.contains(2)) List(1) else List(1, 2))
  pure def advance(s: Nav): Nav =
    if (s.phase == "example")
      if (s.example < 2) { ...s, example: s.example + 1, armed: false, reflecting: false }
      else choose({ ...s, covered: true, taught: if (s.heard == Set(0, 1, 2)) s.taught.union(Set(s.unit)) else s.taught })
    else if (s.phase == "original" and s.guided) choose({ ...s, queue: pending(s), covered: false })
    else nextSentence(s)
  pure def initial: Nav = {
    pos: 0, phase: "original", unit: 0, example: 0, queue: [],
    covered: false, review: 0, wasComplete: false, completed: false,
    running: false, guided: true, heard: Set(), taught: Set(), introduced: Set(),
    armed: false, reflecting: false
  }
  action init = all { n' = initial, event' = "init" }
  action change(label: str, updated: Nav): bool = all { n' = updated, event' = label }
  action play = all {
    n.running == false,
    change("play", { ...(if (n.completed) original({ ...n, pos: 0, completed: false }) else n), running: true, armed: false, reflecting: false })
  }
  action pause = change("pause", { ...n, running: false, armed: false, reflecting: false })
  action manualNext = all { not(n.completed), change("next", advance(n)) }
  action back = all {
    if (n.phase == "example") n.example > 0 else n.phase == "replay" or n.pos > 0,
    change("back", if (n.phase == "example") { ...n, example: n.example - 1, armed: false, reflecting: false }
      else original({ ...n, pos: if (n.phase == "replay") n.pos else n.pos - 1, completed: false }))
  }
  action confirmAudio = all {
    n.running and not(n.armed),
    change("heard", { ...n, armed: true, heard: if (n.phase == "example") n.heard.union(Set(n.example)) else n.heard,
      introduced: if (n.phase == "example" and n.example == 0) n.introduced.union(Set(n.unit)) else n.introduced })
  }
  action weakAudio = all { n.running and not(n.armed), change("weak", { ...n, armed: true }) }
  action timer = all {
    n.running and n.armed,
    change("timer", if (n.phase == "replay" and not(n.reflecting)) { ...n, reflecting: true } else advance(n))
  }
  action review(u: int): bool = all {
    not(n.taught.contains(u)),
    change(if (u == 1) "review1" else "review2", choose({ ...original(n), completed: false, running: true, review: u,
      wasComplete: if (n.review != 0) n.wasComplete else n.completed, queue: List(u) }))
  }
  action exit = all { n.phase != "original", change("exit", original({ ...n, running: false, completed: if (n.review != 0) n.wasComplete else false })) }
  action mode = change("mode", original({ ...n, guided: not(n.guided), completed: false }))
  action step = any { play, pause, manualNext, back, confirmAudio, weakAudio, timer, review(1), review(2), exit, mode }
  val valid = all {
    n.pos.in(Set(0, 1)), n.phase.in(Set("original", "example", "replay")),
    n.example.in(Set(0, 1, 2)), n.heard.subseteq(Set(0, 1, 2)),
    n.taught.subseteq(Set(1, 2)), n.introduced.subseteq(Set(1, 2)),
    n.taught.subseteq(n.introduced),
    n.completed.implies(n.phase == "original" and not(n.running) and n.review == 0),
    (n.phase == "example").implies(n.unit.in(Set(1, 2))),
    (n.phase != "example").implies(n.unit == 0 and n.example == 0 and n.heard == Set()),
    (n.review != 0).implies(n.phase == "example" and n.review == n.unit and n.queue == []),
    (n.phase == "replay").implies(n.guided and n.covered and n.review == 0),
    n.armed.implies(n.running),
    n.reflecting.implies(n.phase == "replay" and n.running and n.armed)
  }
  // One can always make progress in a running unarmed card if the environment provides an audio result.
  val enabledProgress = n.running.implies(not(n.completed))
  // Liveness is checked on a closed, uninterrupted playback environment.
  // It may report confirmed or unconfirmed completion, but eventually supplies
  // an audio result and the armed reading/reflection timer.
  action uninterrupted =
    if (n.completed) change("complete", n)
    else if (not(n.running)) play
    else if (n.armed) timer
    else any { confirmAudio, weakAudio }
  temporal autoCompletion = uninterrupted.weakFair((n, event)).implies(eventually(n.completed))
}
