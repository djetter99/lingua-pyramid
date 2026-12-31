// The selected example graph alone defines the learning closure. Three
// abstract units suffice to represent direct roots, example prerequisites,
// unrelated nodes, cycles, and candidate-only edges.
module dependencies {
  pure val units = Set(1, 2, 3)
  pure val edges = Set((1,1),(1,2),(1,3),(2,1),(2,2),(2,3),(3,1),(3,2),(3,3))
  var roots: Set[int]
  var selected: Set[(int, int)]
  var unused: Set[(int, int)]
  var learned: Set[int]
  var required: Set[int]
  pure def expand(seed: Set[int], graph: Set[(int, int)], known: Set[int]): Set[int] =
    seed.union(graph.filter(e => seed.contains(e._1)).map(e => e._2)).exclude(known)
  pure def closure(root: Set[int], graph: Set[(int, int)], known: Set[int]): Set[int] = {
    val r = root.exclude(known)
    val a = expand(r, graph, known)
    val b = expand(a, graph, known)
    expand(b, graph, known)
  }
  action init = {
    nondet r = units.powerset().oneOf()
    nondet g = edges.powerset().oneOf()
    nondet u = Set(Set(), Set((1, 3))).oneOf()
    nondet k = units.powerset().oneOf()
    all { roots' = r, selected' = g, unused' = u, learned' = k, required' = closure(r, g, k) }
  }
  action step = all { roots' = roots, selected' = selected, unused' = unused, learned' = learned, required' = required }
  val exactClosure = required == closure(roots, selected, learned)
  val onlyNew = required.intersect(learned) == Set()
  val closed = expand(required, selected, learned) == required
  val containsDirect = roots.exclude(learned).subseteq(required)
  // Every closed set containing the roots contains the planned set: no
  // unrelated or candidate-only entries are necessary.
  val minimal = units.powerset().forall(s =>
    (roots.exclude(learned).subseteq(s) and expand(s, selected, learned) == s).implies(required.subseteq(s)))
}
