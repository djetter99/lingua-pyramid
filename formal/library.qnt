// Scope and rollback obligations over two texts and three abstract units.
// Text 1 owns 1 and 2; text 2 owns 2 and 3. The overlap is deliberate.
module library {
  type Progress = { active: int, first: int, second: int, learned: Set[int], introduced: Set[int] }
  pure val units = Set(1, 2, 3)
  pure def own(id: int): Set[int] = if (id == 1) Set(1, 2) else Set(2, 3)
  pure def scope(id: int, keepShared: bool): Set[int] = if (keepShared) own(id).exclude(own(3 - id)) else own(id)
  pure def resetText(v: Progress, keepShared: bool): Progress = {
    ...v,
    first: if (v.active == 1) 0 else v.first,
    second: if (v.active == 2) 0 else v.second,
    learned: v.learned.exclude(scope(v.active, keepShared)),
    introduced: v.introduced.exclude(scope(v.active, keepShared))
  }
  pure def resetAll(v: Progress): Progress = { ...v, first: 0, second: 0, learned: Set(), introduced: Set() }
  var before: Progress
  var after: Progress
  var savedUndo: Progress
  var savedRedo: Progress
  var preserve: bool
  var operation: str
  // Enumerate every bounded snapshot as a starting state; analyze operations
  // as local proof obligations, avoiding exponential history interleavings.
  action init = {
    nondet a = Set(1, 2).oneOf()
    nondet x = Set(0, 1).oneOf()
    nondet y = Set(0, 1).oneOf()
    nondet m = units.powerset().oneOf()
    nondet i = units.powerset().oneOf()
    val v = { active: a, first: x, second: y, learned: m, introduced: i }
    all { before' = v, after' = v, savedUndo' = v, savedRedo' = v, preserve' = false, operation' = "none" }
  }
  action scoped = {
    nondet keep = Set(true, false).oneOf()
    all { before' = before, after' = resetText(before, keep), savedUndo' = before, savedRedo' = resetText(before, keep), preserve' = keep, operation' = "scoped" }
  }
  action full = all { before' = before, after' = resetAll(before), savedUndo' = before, savedRedo' = resetAll(before), preserve' = false, operation' = "full" }
  action undo = all {
    operation.in(Set("scoped", "full", "redo")),
    before' = before, after' = savedUndo, savedUndo' = savedUndo, savedRedo' = after, preserve' = preserve, operation' = "undo"
  }
  action redo = all {
    operation == "undo",
    before' = before, after' = savedRedo, savedUndo' = after, savedRedo' = savedRedo, preserve' = preserve, operation' = "redo"
  }
  action step = any { scoped, full, undo, redo }
  val scopedNoninterference = (operation == "scoped").implies(
    after.learned == before.learned.exclude(scope(before.active, preserve)) and
    after.introduced == before.introduced.exclude(scope(before.active, preserve)) and
    after.active == before.active and
    (if (before.active == 1) after.first == 0 and after.second == before.second else after.second == 0 and after.first == before.first))
  val preservesShared = (operation == "scoped" and preserve).implies(
    after.learned.contains(2) == before.learned.contains(2) and after.introduced.contains(2) == before.introduced.contains(2))
  val fullReset = (operation == "full").implies(after.first == 0 and after.second == 0 and after.learned == Set() and after.introduced == Set())
  val undoExact = (operation == "undo").implies(after == before)
  val redoExact = (operation == "redo").implies(after == savedRedo)
}
