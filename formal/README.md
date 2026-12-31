# Authoritative formal model (Quint + TLC)

Quint 0.35.1 is pinned in this directory. The models are independent of the
JavaScript transition implementation and contain only anonymous synthetic IDs.
Run:

```sh
npm ci --prefix formal
node tests/formal-check.cjs
node tests/persistence-check.cjs
node tests/backup-export-check.cjs
```

The gate requires actual TLC verification, not simulated traces alone. It also
generates 100 40-step navigation traces and replays them against the production
transition engine, comparing every projected state and learning effect.

## Guarantees and abstraction boundaries

| Model | Scope | Checked obligations |
|---|---|---|
| navigation.qnt | 2 sentences, 2 units, 3 examples, manual and auto navigation | selected review, conditional replay, credit, timer/reflection, bounds, conditional liveness |
| persistence.qnt | 3 opaque complete snapshot values, atomic synchronous storage write | exact acknowledged snapshot, rejected writes preserve old disk, readback uncertainty, reload, read-only export |
| library.qnt | Two texts, overlapping vocabulary, 1-level history | scoped isolation, reset, exact undo/redo |
| exportBackup.qnt | abstract current/stale async operation | no durable mutation, visible fallback, stale status isolation |
| speech.qnt | 3 distinct generation IDs, browser callbacks nondeterministic | start evidence, stale callbacks, unconfirmed output not credited |
| dependencies.qnt | 3 keys, all selected edges, arbitrary roots/knowledge, representative unused edge | minimal selected-example prerequisite closure and exclusion of unrelated keys |

The navigation liveness theorem assumes uninterrupted autoplay, eventual audio
outcome (confirmed or unconfirmed), and eventual armed timer, modeled with a
weakly fair autoplay action. It does NOT assert real audio audibility or that an
OS performs a file save. Storage confirmation means successful setItem and
matching getItem at that instant, not permanent retention by the browser.
A write with failed readback is explicitly unconfirmed, and the app keeps the
live snapshot available for export.

## Migration and verification gates

This is the authoritative design specification for the covered abstractions.
The old JavaScript checker is temporarily retained as a regression suite for
larger data bounds, malformed hydration, speech ownership, passive observation,
history depth ten, and other obligations not yet modeled independently. Remove
individual redundant checks only after an obligation-by-obligation mapping,
model-checking evidence and implementation conformance; do not delete coverage
merely because an easier abstraction passes. Production JavaScript is retained
until equivalent verified executable code exists. Quint is a spec language,
not a browser compiler. A next step is a small Dafny proof of the pure transition
and snapshot functions with JavaScript compilation and trace parity; it is not
introduced into the working audio adapter prematurely.

The gate is mandatory for CI; runtime code remains dependency-free.
