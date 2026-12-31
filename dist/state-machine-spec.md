# LinguaPyramid: executable learning-state specification

Revision: dedicated silent reflection on guided replay, reversible full-course reset history, shared guided navigation, conservative beginner prior, passive speech highlighting, English-only component explanations, stricter beginner prior, adaptive reading countdown, and independent speech-completion fallback.

## Objective

The learner can run the guided story hands-free, interrupt it, review a single word/phrase/pattern and return to the exact story sentence. UI actions must mean what their current visible state indicates. No navigation action should falsely claim a learning event occurred.

## State

The runtime is the product of a story cursor, a local lesson phase, a playback flag and durable learning memory.

| Variable | Domain and meaning |
|---|---|
| position | Integer in [0, N-1], N = number of reading sentences |
| mode | tutor or story (guided or conversation-only) |
| phase | original, example, replay, select (internal, never rendered) |
| running | Boolean: whether playback is progressing automatically |
| completed | Boolean: story finished; original phase, not running |
| queue | Ordered outstanding unit keys, with prerequisites before dependents |
| training | Current unit key or null |
| trainingExamples | Exactly three lines during example; otherwise empty |
| exampleIndex | 0, 1 or 2 during example; otherwise 0 |
| heardMask | Three-bit set of examples for the active unit whose audio ended successfully |
| awaitingAdvance | Boolean: accepted audio-end event is awaiting its auto-advance timer |
| reflecting | Boolean: guided replay is in its separate silent reflection interval; implies replay, running and awaitingAdvance |
| deferred | Units whose examples were skipped or lack familiar prerequisites |
| covered | Pass-local keys whose three example screens were traversed; enables dependent units in this pass without granting durable knowledge |
| manualReview | Null for normal story flow, or selected unit key and saved story-completed flag |
| memory | Per-unit override: assumed, known, taught, or new |
| introduced | Set of units whose first example audio completed; retained for progress tracking, never used to suppress a practice explanation |
| generation | Adapter-side monotonic audio token; stale callbacks must be ignored |

Effective status is the explicit memory override, otherwise the initial curated classification. The beginner prior is curated for the example language corpus; explicit knowledge overrides take precedence.

## Transition relation

The executable specification is state-machine.js. transition(state, event, context) is a deterministic, side-effect-free function returning next state, effects, audio intent, notice and render intent. The context supplies the immutable story length and current knowledge-dependent planning and example selection. The browser adapter drains internal SELECT transitions synchronously and applies effects before the next selection. There is no independent navigation logic in button handlers.

| Event | Original / replay | Example (guided or focused) | Completed |
|---|---|---|---|
| Play/Pause (TOGGLE) | Toggle running; start or cancel audio | Toggle running without losing example index or heard mask | Start story at first sentence |
| NEXT (manual) | Guided original: plan unfamiliar words, phrases and grammar, then select examples; when no eligible units and no practice traversed, advance the story directly. Replay or story-only: advance story or finish (manual Next may skip reflection) | Next example if index 0/1; if index 2, finish current practice unit, credit only if heard mask = 7, then select another queued unit or finish practice | Disabled |
| PREVIOUS | Prior story sentence; from replay, original of same sentence | Decrement example index, bounded at 0; disabled at first example | Previous story sentence if available |
| REPEAT | Replay current sentence | Replay exactly current example | Replay final sentence |
| AUDIO_ENDED | Arm automatic transition | Set current example's heard bit; at first example, record English introduction; arm automatic transition | Ignored when paused |
| AUDIO_UNCONFIRMED | Arm automatic transition without credit | Arm automatic transition without changing heard mask or introduction history | Ignored when paused |
| AUTO_ADVANCE | After reading on guided replay enter silent reflection without moving the story; after reflection, or on any other card, use the same advance transition as Next | Identical shared advance transition as Next; never skip story cursor | Ignored unless armed |
| SELECT (internal) | Not accepted except select phase | Choose next still-new unit with three contextual examples; otherwise defer; when queue empty, guided flow replays original only if practice was traversed; otherwise advance directly. Focused flow returns paused to saved story sentence | Not applicable |
| START_REVIEW | If selected unit new, queue exactly that unit; freeze story cursor | Replace local lesson with focused review of selected new unit | Review selected unit while preserving completed flag |
| EXIT_PRACTICE | No-op in original; in replay return to original paused | Drop unfinished local queue, return to original paused at saved sentence | No-op |
| JUMP / MODE | Explicitly select story location or switch playback mode; reset local practice | Explicitly exit current local practice and return to selected story context | Clear completed and go to requested sentence |
| PAUSE (including audio error or opening library during playback) | Pause and disarm auto timer | Pause without altering index or heard mask | Remain paused |
| RESET_UNIT | Mark only selected non-new unit new, clear its English-introduction flag; same story cursor | Same; abandon potentially invalidated in-progress practice, return paused to original | Preserve story completion and cursor |
| SET_STATUS | Change only selected unit; new uses RESET_UNIT | Same; discard practice whose prerequisites may have changed | Preserve story completion |
| RESTORE_PROGRESS | Restore validated durable snapshot, pause and return to its saved story position | Same; discard transient example queue and timers | Restore snapshot completion state |
| RESET_ALL | Only after explicit in-page confirmation; clear learning memory and go to first sentence paused | Same | Same |

Manual Next skips the current audio if unfinished. Skipping is allowed but never grants credit. If examples are skipped, the unit remains new, and may be reviewed again. Pass-local coverage allows dependent examples after traversing their prerequisite screens, even when the audio was skipped; this is distinct from durable taught/known status and cleared when leaving the story sentence. In paused practice, Next/Previous navigate without starting audio; Repeat starts the current audio. The same cursor sequence is used during playback. A focused review ends paused, at the same story cursor, whether it was successful or incomplete.

## UI derivation

- Effective status new: show Practice now, never Reset learning. All other statuses: show Reset learning, not Practice now.
- Example: navigation labels are Previous example, Next example (Finish examples at index 2), Repeat example; first-example Previous disabled. Return to conversation is explicit.
- Story: guided original Next means Next learning step; practice and replay precede the subsequent story sentence. Story-only mode deliberately skips teaching. Story counter remains unchanged during example playback.
- English unit meaning and complete English sentence translation are visible on all three vocabulary, phrase and grammar practice cards, even after introduction or repeated playback. The component breakdown remains first-example-only. All authored and reused contextual examples have an English sentence attached to the exact line; remaining unfamiliar context receives English support, without learning credit. The renderer and reading budget use the same data. The original story and replay never display either English semantic glosses or full sentence translations. Resetting a unit clears only its introduction history.
- The learning-memory dialog pauses playback on opening; closing leaves it paused. Search/filter are presentation state, not lesson navigation.
- Entire-course reset is directly accessible from the lesson as well as the vocabulary dialog, with explicit confirm/cancel; cancel changes no learning state (opening pauses playback). Undo reset and Redo reset are enabled only when their corresponding snapshot stack is nonempty.

## Safety properties

1. Cursor remains in bounds; example index remains 0..2; example state has exactly three practice lines and a non-null unit.
2. No practice data exists outside example state; internal select is never presented to a learner.
3. A focused review cannot move the story cursor unless a user explicitly jumps or resets the course.
4. NEXT/PREVIOUS/REPEAT in an example never mutate the story cursor or unexpectedly change the active unit before its final example.
5. No automatic taught effect unless heardMask = 7. Duplicate, canceled or stale speech callbacks cannot set a bit or move the cursor.
6. Each example's other units must be familiar or covered earlier in the active pass; unmet prerequisites are deferred, never marked taught.
7. A reset changes only the selected unit and its introduction flag; full reset requires a distinct confirmed event.
8. A paused/completed state never has an armed auto-advance transition. Completed implies idle original state.
9. New units cannot display redundant reset actions. Button visibility/labels are derived from machine state.
10. Save story cursor, completion, mode, speed, voice preferences, knowledge overrides, English introductions and highlighting preference after each accepted transition. Reload is intentionally a paused original sentence at the saved cursor, not partial example state; incomplete practice does not become taught.
11. Speech failure pauses, never grants credit. Voice/rate change repeats current audio with a new token. Adapter invalidates callbacks and timers on audio replacement, pause, jump or exit.

12. For a running, armed state, manual Next and automatic advance return the same transition result except the replay reading edge: automatic enters reflection, manual Next skips it. A guided original with no eligible practice advances directly; a guided pass that traverses practice must replay before advancing.
13. Highlighting is optional and passive: use positive speech boundary offsets if available, otherwise an estimated character clock. Rendering errors are caught; highlighting does not create, cancel, split or delay utterances or trigger learning transitions.

## Playback adapter: speech completion and adaptive reading

Accepted AUDIO_ENDED or AUDIO_UNCONFIRMED arms awaitingAdvance; AUTO_ADVANCE is accepted only while running and armed. On guided replay the first AUTO_ADVANCE sets reflecting without advancing; the second completes the shared story transition. No separate speech is synthesized during reflection.

- The guided replay receives the standard reading interval followed by a separate reflection countdown, with base milliseconds min(20000, max(6000, 4000 + 300 × non-punctuation character count)). This is a heuristic for comprehension time, not a measured learning outcome. Use the same card-speed multiplier (50% = base; 100% = half; 0% = hold), preserve remaining fraction on changes, and allow Next to skip. Pausing cancels the interval; resuming replays the sentence from speech. The preview, practice examples, manual individual practice, and conversation-only mode never enter reflection. Reflection remains Chinese-only.

- Normal completion is the current utterance's onend after observed start. A read-only 250 ms polling fallback can accept completion when the current generation observed active synthesis and then two consecutive idle, unpaused, non-pending samples. Both sources use one guarded finish path, so duplicates cannot grant extra credit or advance twice. No additional utterances are synthesized.
- The clock is visible at the top of the card from the moment playback begins. It initially shows the estimated speech interval, then the separate reading interval.
- When an engine emits no usable lifecycle callbacks or speaking state, an independent deadline (max(5000, 2500 + 620 × spoken character count / speech rate) ms) allows the card to enter reading time via AUDIO_UNCONFIRMED. An onend without observed start also uses this event. The estimate never grants speech credit or introduction credit. If the engine reports active, pending or paused speech, wait rather than cutting it off; a persistent active flag beyond the generous hard deadline pauses with a diagnostic. Explicit synthesis errors still pause. Cancelled/stale events cannot arm any timer.
- On completion, capture the same explanation data used by the renderer. The post-speech reading budget in milliseconds is max(1100, 650 + 85 × current Chinese character count + 285 × visible explanation word count). This is a heuristic, not a measurement of reading comprehension.
- At default card speed 50%, wait the calculated budget; at 100%, wait half; at 0%, hold indefinitely. The speech rate remains independent. Changing card speed preserves the remaining fraction of the reading budget and never repeats the audio.
- A deadline drives the visible remaining seconds and progress bar; a single timeout dispatches AUTO_ADVANCE with both audio generation and clock serial guards. Pace changes, navigation, playback cancellation, pause, reset, and page exit invalidate obsolete timers. Holding does not grant automatic advancement, but Next remains available.
- The countdown and phrase breakdown are presentation data; they cannot independently mutate learning memory. Display failures do not intentionally block the timer.

## Reversible course resets

- Before a nontrivial confirmed RESET_ALL, checkpoint the durable learning snapshot: explicit knowledge overrides (including taught/new/known/assumed), introduction flags, story position, course completion, and playback mode. Do not snapshot the audio queue, active example, speech generation, or user speech/reading/highlighting preferences.
- A new reset clears the redo stack and pushes the previous snapshot onto the undo stack (bounded to ten snapshots). A no-op reset does not create a history entry.
- Undo pops undo, pushes the current durable snapshot onto redo, and invokes RESTORE_PROGRESS. Redo does the converse; thus post-reset learning is preserved in the alternative snapshot instead of overwritten. Both directions cancel speech/timers and restore a paused original card, and never grant new credit. Individual vocabulary edits and playback steps do not themselves create history entries.
- Both stacks are persisted alongside current progress in a single localStorage record, validated when loaded. The same browser is required, and clearing browser storage loses progress and history. An undo/redo move preserves current voice and pace preferences.
- Reset history operations are pure bounded checkpoint/travel functions; the state machine restores a validated location and issues the memory restore effect. The model includes restore events from active and idle states, with no unearned credit.

## Vocabulary browser navigation

Search, category/status filters, current-sentence scope and page selection are transient view state only. Five matching units are rendered per page; the result count and previous/next/direct page selector update from the filtered result set. Changing a filter resets the page, and empty results disable paging. Search covers Chinese, tone-insensitive pinyin, and English glosses. Opening a specific unit focuses its matching result. Reset learning focuses the reset unit so Practice now is immediately accessible. Browsing does not mutate lesson position or learning memory.

## Verification and limits

- The pure JavaScript transition system is executed directly by the browser and by the exhaustive finite-state checker (tests/model-check.cjs).
- The checker enumerates reachable states to saturation in a finite abstraction with 3 story sentences, 2 units, all navigation/playback/reset events, two modes and a three-bit heard mask. It checks cursor locality, bounded examples, no skip credit, legal completion and action availability. This is bounded in content, not bounded by trace length. The checker also verifies shared manual/automatic transition equivalence.
- The adapter check (tests/public-adapter-check.cjs) loads real story data and real application handler code with a mocked DOM, speech synthesis and timer scheduler. It reproduces reset → practice → Next, cancels stale audio and timer callbacks, checks manual skip/no-credit behavior and explicit return, then runs the full 61-sentence guided lesson with all 630 initial examples; separately exercises click-only navigation, all target coverage and replay, optional highlighting and a simulated rendering exception. It also tests missing-end recovery, countdown cancellation, hold, adjustable content-dependent timing and first-introduction breakdown visibility, English-only explanation content, and retained explicit city knowledge. Tests verify authored translations, contextual practice coverage, every automatically and manually traversed practice card rendering its exact English sentence, revisiting a phrase, and a conversation with no English translation. Additional tests exercise absent speech callbacks and absent speaking state, visible playback clock, active speech protection, and unconfirmed advancement without credit. Actual-handler tests cover direct main-page reset, confirmation cancellation, undo with active speech cancellation, redo with intervening learning, preference preservation, redo-branch invalidation, and reload persistence. The model checker verifies the unconfirmed event preserves the heard mask and emits no learning effects. Tests verify timed reflection exactly for sentences that traversed practice, no replay for fully learned sentences, silent stage, extra time, speed/hold, stale timers, pause/restart, manual skip and conversation-only isolation.
- Run both with Node: node tests/model-check.cjs && node tests/public-adapter-check.cjs.
- Browser speech engines, precise character timing, platform rendering, storage failures and arbitrary future content are not mathematically proved by this finite abstraction/mock. Actual iPhone audio and touch behavior require real-device QA.

## Startup and presentation contract (v13)

The lesson machine is not sufficient by itself to establish that a document
is interactive. The boot boundary is now an explicit refinement:

```text
COLD (static Chinese + pinyin, reset/play/navigation disabled)
  -> HYDRATE (total normalization of decoded durable JSON)
  -> BIND (register the actual controls and lifecycle handlers)
  -> RENDER (commit a complete original-sentence card)
  -> READY (enable core controls; hide loading/recovery notice)
```

The primary bundle is embedded in the exact delivered HTML, eliminating a
separate script fetch as a mandatory dependency. An external deferred copy,
guarded by the ready marker, supports hosts that disallow inline scripts.
It must not initialize twice. If neither script can execute, the cold
document retains a Chinese/pinyin preview and a reload path rather than
displaying an empty lesson and active-looking destructive buttons.

The pure `TutorMachine.hydrate(value,total,exists)` function constructs
the initial machine state and sanitizes durable memory, preferences and
bounded undo/redo snapshots. It is total for JSON inputs when total > 0.
Unknown keys and invalid statuses are ignored; valid explicit overrides
survive. Position is clamped, completion is accepted only at the last
sentence, and transient practice/speech/reflection never resumes from disk.
Boot performs no writes; save occurs on subsequent actions. Dialogs are
hidden when closed even if native dialog support is incomplete. Speech
capability discovery is a non-critical effect after the ready commit;
unavailable speech/storage must not prevent manual navigation or reset.

Presentation obligations:
- READY implies nonempty current Chinese sentence, aligned nonempty pinyin,
  all core enabled controls bound to handlers, and a valid story cursor.
- Every reachable rendered example has three-card navigation and English
  translation; original preview/replay/reflection has no English translation.
- Reset confirmation is reachable from every ready card and does not mutate
  progress before confirmation. Reset then undo/redo preserve the durable
  snapshots, and reset does not alter speed or voice preferences.
- An interrupted or unsupported audio capability cannot block reset or
  destroy saved knowledge. Automatic speech/reading/reflection edges retain
  the existing generation/serial guards.

Release checks (run against the exact generated artifact):
1. `node tests/build.cjs --check` asserts HTML and the guarded backup
   exactly match the source files. No stale bundle or partial HTML/script
   pairing is allowed.
2. `node tests/model-check.cjs` explores the finite lesson abstraction and
   the independent persisted-input equivalence classes, asserting startup
   state validity, explicit override preservation, bounded history, reset
   and restore.
3. `node tests/startup-check.cjs` executes both script paths in independent
   DOM-adapter instances and drives enabled controls for fresh, legacy,
   malformed, storage-denied, synthesis-denied, dialog fallback and other
   fault cases. It asserts rendered Chinese/pinyin and no initial write.
4. `node tests/public-adapter-check.cjs` runs the real app handlers over the full
   public reading lessons, validates exact Chinese/pinyin on every card, and
   exercises timing, translations, stale callbacks, learning memory,
   reset/cancel/undo/redo, the two-stage reflection and audio effects.

The finite model is not a proof about Safari's DOM, media engine, network,
or actual hardware. Complete browser regression requires a browser capable
of loading the packaged artifact and exercising these controls; the
adapter tests deliberately do not claim device or audible-speech validation.

An additional real-browser smoke suite is checked in at
`tests/browser-check.cjs`. In a browser-enabled Playwright environment it
runs Chromium and WebKit at a narrow touch viewport, checks actual visible
Han/pinyin and clickable controls, restored progress, dialog visibility,
Next and script-disabled fallback. It is not a substitute for the formal
model; neither browser nor audio hardware was available for this release's
local execution.

## Nested pyramid progress (v14)

`pyramidProgress(state)` is a pure view of the existing transient pass,
not a new cursor or durable state. On an example card, the planned unit
ordinal is 1 + the cardinality of the union of covered and deferred units.
The denominator adds the remaining queue length. The current example
is exampleIndex + 1 of 3, shown by the existing phase badge. Deferred
units count as considered, not mastered, and the union prevents counting
a manually skipped unit twice. Manual review uses the same calculation
with a Review label. On preview, replay, reflection, or story-only cards
the nested unit count is hidden. The story cursor and overall progress
are unchanged. The numeric denominator remains constant on a pass;
moving between examples leaves the unit ordinal unchanged, while the
next planned unit increases it. The finite model asserts those properties
and the real-handler suites assert the presentation on every lesson card.

### Compact combined caption (v15)

On an example card, the same progress row shows the sentence, planned
unit and the example ordinal, e.g. Sentence 2 of 14 · Unit 3/7 · Example
2/3. Each count is a separately wrapping token at narrow screen widths.
On replay, the unit/example counts are replaced by Second pass (including
the reflection interval), while preview and conversation-only omit nested
counts. The lesson state and transition rules are unchanged.

## Evidence-gated speech lifecycle (v16)

A click issues the same direct, synchronous Web Speech API request used
previously. Speech has a separate generation-bound pure lifecycle:

Idle → Requesting → Speaking → Finished

Only onstart, a boundary event, or an observed fresh speaking flag can
confirm Speaking. Merely calling speak(), pending, a duration estimate,
or a flag already true before the request is not a confirmed start.
The wave animation is visible only in Speaking; the initial status
indicates waiting rather than pretending audio is playing. An end
without start, API error or startup/completion watchdog failure enters
Failed, pauses on the same lesson card, clears clocks and highlights,
and retains no new learning credit. A valid start is bounded by an
8-second watchdog; an active confirmed utterance can continue until the
hard completion deadline. A confirmed end or two idle observations after
a fresh speaking observation enters Finished and permits AUDIO_ENDED.
The reading/reflection clock is only armed on this adapter path after
confirmed completion. Manual navigation remains available after failure.

Cancellation changes generation and clears old callbacks and timers.
Retry requests a new utterance directly from the user's gesture.
An engine that is explicitly paused is resumed before issuing speak.
The browser lifecycle model explores bounded generations, all event
classes, duplicate, stale, erroneous and out-of-order signals. Actual
handler tests cover synchronous speak, confirmed start, no-start/timeouts,
pending, errors, retries, boundary and polling, missing completion,
pause and animation state. They use simulated browser signals, not
physical audio. The OS may still report speech events even when the
speaker is muted or the voice fails to produce sound; Web Speech API
does not provide a waveform or audio output confirmation.

## Distinct grammar knowledge for 的 (v17)

The word-status key 的 does not imply knowledge of the distinct new grammar
keys @de-association (noun or possessor modifier), @de-description
(descriptive modifier), and @de-relative (action/clause modifier).
The matchers are scoped to attested modifier/head pairs in the authored
story and practice content; a standalone 是的, 好的, or lexical 真的 is
not classified as a noun modifier. This is curated recognition, not a
general-purpose Mandarin parser or coverage of every use of 的.

For noun association matches, three practice sentences provide individual,
English-only constituent analyses of the modifier and head noun.
The exampleBreakdowns map is keyed by skill and sentence (rather than an
audio or persistent index); old first-card-only breakdowns remain unchanged.
All three cards count in the existing lesson state machine and the original
replay remains translation-free. Existing explicit learning statuses are
not overwritten. The targeted regression verifies that known 的 does not
suppress the new unit, all three examples appear before replay, and the
declared examples and grammar keys have aligned pinyin and English.

## Audio-v2 transport compatibility (v18)

The user reported working sound after release 80bdd26 (audio-v2), then
silence after later changes. Inspection of the prior repair shows that
80bdd26 removed the explicit volume write and synth.resume() from its
predecessor; both were inadvertently reintroduced in v16. This release
restores the v2 transport contract:

* Always cancel the old native utterance before the new request.
* Construct a fresh SpeechSynthesisUtterance from the current line.
* Set voice (if chosen), lang, rate and pitch, in that order; install the
  start, boundary, end and error callbacks, then call speak immediately
  and synchronously. No volume write, resume, speech-engine flag read,
  or timer scheduling prior to speak.
* Start the reading/speaking-clock observer and monitor only after speak
  has been called. A fresh onstart or valid boundary event is required
  for the speaking animation. Mere global speaking/pending flags cannot
  confirm a new utterance; after an event, a polled speaking-to-idle
  transition can recover a missing end. Use the v2 stall watchdog
  duration and existing generation cancellation guards.
* System Mandarin voice is an explicit per-speaker choice that leaves
  the voice property untouched and uses zh-CN as the language.
  Automatic and named voice choices retain the original behavior.

Actual-handler tests record the ordered native API/property/timer
trace up to invocation of speak and compare it against the v2 trace
contract, including named voices and system-default fallback. This
guards the concrete side-effect path separately from the formal model.
It does not establish physical audio output on a device; the source
comparison identifies plausible regressions, not a proven acoustic
cause. No conversation or stored learning state is rolled back.

## Optional iOS audio-session activation (v19)

The browser audio session is an independent observation, not a lesson
state or proof of sound. On an explicit playback command, if the
experimental navigator.audioSession API exists, request type playback
before issuing the existing v2 native speech transport. No promise,
media playback, synth state read, or timer is inserted into the native
speech request. Automatic progression retains the existing session type.
Missing or throwing support does not block speech. State change events
update a read-only status; active means browser-reported active, not
audible output.

Wake audio is an optional separate user gesture. It pauses any running
lesson without advancing or teaching a unit, reasserts playback type,
and requests a 140 ms locally generated low-volume PCM tone. It has its
own idle/requesting/speaking/finished/failed lifecycle and generation,
using the same pure reducer as speech. Only current media callbacks
affect wake status; a five-second timeout fails the request. A lesson
play/stop or pagehide cancels the wake tone and invalidates callbacks.
Wake startup/finish cannot trigger AUDIO_ENDED or auto-advance. No
background tone, prerecorded asset, remote synthesis or microphone is
used. The finite composition checks exclusive output ownership and
credit isolation; actual-handler tests verify optional configuration,
state reporting, tone generation and cancellation, stale callbacks,
failure fallback and the unchanged speech transport trace. Neither
browser state nor mocked callbacks establish physical device audio.

## Speech-specific recovery (v20)

An audible generated wake tone with no Web Speech start event demonstrates
that media playback and speech synthesis are separate failure domains.
The WebKit cancellation race (bug 191745) motivates narrowing the old
unconditional cancel-before-speak contract: invalidate generation on every
navigation, but call native cancel only while owning an outstanding
utterance. Confirmed completion releases ownership before auto-advance;
an idle Play or retry issues speak directly without a redundant cancel.
Pause/skip of an active request still cancels and rejects stale events.
This is a deliberate revision of the v18 native trace, not a change to
the lesson transition or completion-credit contract.

If a named Mandarin voice fails before start, retain the card, cancel the
failed owned request, and use system Mandarin on the next explicit Play
gesture and subsequent requests for that speaker in this session.
Preferences remain unchanged; selecting a voice explicitly clears the
temporary fallback. A missing start never earns progress or starts a
reading timer. Tests simulate same-turn native cancellation loss and
named-voice silence, test actual handlers and trace order, and preserve
existing speech generation and wake ownership invariants. Physical audio
and availability of OS voices cannot be established by these models.

## Missing native start callback recovery (v21)

The user heard speech while the card continued to display the start
watchdog. On an owned pending request, observe native speaking/pending/
paused flags only after the synchronous speak call. Two consecutive
speaking observations can indicate possible activity without asserting
per-utterance start. This extends the startup watchdog once to a bounded
completion deadline; the UI distinguishes observed activity from a
confirmed START. Two consecutive non-speaking, non-pending, non-paused
samples after observed activity, with a conservative minimum elapsed
duration, recover unconfirmed completion. A current utterance END
callback without START can recover the same way when the elapsed
duration is plausible. Immediate END, no signal at all, and stalled
activity still fail. A real onstart or boundary still uses the existing
confirmed path. Passive observation cannot establish audible audio.

Unconfirmed completion is a distinct terminal speech state. Dispatch
AUDIO_UNCONFIRMED, arm the existing reading/reflection clock and
auto-advance along the same pyramid without setting heardMask or
introduced/taught credit. Stale generation callbacks are ignored.
Confirmed START/END and playback transport remain unchanged. The finite
observer explores flag equivalence classes; actual handler tests exercise
missing starts, stable activity, plausible and immediate end, stale
callbacks, and learning credit isolation.


## Conditional second pass (v22): invariant and inductive proof

Guarantee: in the uninterrupted guided pass of a story sentence, entering
replay is equivalent to exhausting eligible pyramid practice after
traversing at least one example unit. A unit counts as traversed when the
user or playback traverses its last example; it does not require hearing
credit. Neither an empty queue nor skipped/ineligible/deferred units
constitute traversal. A deliberate jump, exit, reset, or mode change
abandons the pass, so it does not promise a replay.

Define C = (covered.length > 0). This is transient, not durable
knowledge. Prove by induction over actual reducer edges:

1. Base: hydration and every new story cursor/pass start use base() or
   the original advance branch, which initialize covered = []. Thus
   C is false before any practice in the pass.
2. Preservation: the only non-reset write to covered is leaveExample(),
   invoked by stepExample() at exampleIndex = 2, and adding the actual
   selected training unit. Consequently C can become true only through
   traversing a real example unit. It remains true for this pass even if
   audio was skipped. SELECT's invalid/deferred branches change only
   pending/deferred, not covered. All reset/return/reposition edges
   clear coverage. The reducer asserts original => !C, replay => C
   and tutor mode; this is checked at every entry and exit.
3. Selector completeness: classify a queue head as already known,
   new but lacking three eligible examples, or new and eligible.
   In the first two cases SELECT removes the head, preserving C.
   In the third it enters example at the same cursor. By induction
   on the finite queue length, either the first eligible unit is
   entered or every remaining unit is discarded. In the latter case,
   the manual-review branch returns to saved story independently.
   For guided flow, the sole replay constructor is guarded by C.
   If !C, nextStory() advances exactly one cursor (or completes at the
   final sentence) and creates no replay or reflection. If C, SELECT
   enters replay at precisely the same cursor. This proves both
   directions on every exhausted, uninterrupted guided pass, regardless
   of queue length or supplied status distribution.
4. Reflection follows only replay. The first armed AUTO_ADVANCE on
   replay enters reflection, the second calls nextStory(); manual NEXT
   calls that same nextStory() directly. Leaving clears coverage.
   Thus one uninterrupted pass has at most one replay, and a learned
   or otherwise entirely ineligible sentence never reflects.

Machine-checked obligations: the actual reducer's finite abstraction
explores reachable phase, mode, position, queue, knowledge, playback,
manual-review, reset and timing states; SELECT outcomes are checked
against the independent eligibility/coverage predicate on each internal
transition. A separate ordered queue partition enumerates three head
classes (known/unsafe/eligible) up to four entries and both coverage,
manual-review, running and boundary cursor flags; it exercises all five
outcomes. These finite checks are complemented by the above inductive
proof for arbitrary queue length, not a claim of machine-checked
unbounded verification of JavaScript or browser behavior. The real
handler suite verifies original cards in a fully learned automatic
and manual pass, precisely one replay per practiced sentence on a full
lesson, and restored replay/reflection after resetting a unit.
No speech transport, durable memory schema, or timings changed.

## Text library (v23)

The library is an outer pure state machine over a nonempty catalog. Its durable state is the active stable text ID and one cursor per text (position, mode, completed). The existing lesson machine is instantiated with the active text's length; vocabulary memory, introduced units, settings and reset history remain global.

* Hydrate: migrate legacy records to the default text; clamp each cursor to its own text length; start idle on the original card. Unknown IDs fall back to the first catalog entry.
* Switch: capture the outgoing durable cursor; cancel active audio and timers (invalidating callbacks); install the incoming text, chapter list and machine context; hydrate its saved cursor in an idle original phase. No learning credit or memory changes.
* Reset all: snapshot all cursors, active ID and vocabulary memory, then reset every cursor and global memory. Undo/redo restores the snapshot and active text while leaving playback preferences unchanged.
* Invariants: every cursor is in bounds for its own text; completion implies its final position; switching alone changes neither inactive cursors nor knowledge; no transient state crosses text boundaries. A switch during practice restarts the original card at the saved sentence when returning; completed units remain learned.
* News text uses the existing read/teach/replay transition and native speech pipeline, mapping narration to the narrator voice slot. English teaching translations remain hidden on originals and replays.

Verification: tests/library-check.cjs exhaustively enumerates cursor/mode/completion states for a finite two-text model; the existing navigation model checker remains applicable to any positive text length. Adapter regression drives the real selector, global reset/undo/redo and whole news lesson; this is finite model checking, not proof of device-level audio output.

## Advanced news library entry (v24)

A third stable text ID, `venezuela-news-advanced`, is appended without changing the original two IDs, source text or cursor positions. Existing records hydrate a new zero cursor for the advanced text; its progress is independent and learning memory shared. The advanced material is an original journalistic-register synthesis of the referenced Reuters report, not a full translation. New authored lexical targets and grammar skills (including extended relative clauses, concessive contrast, embedded whether, passives and perspective framing) use the same three-example, English-explanation, conditional-replay transitions. The three-text finite library model checks all abstract cursor combinations and switching edges. Adapter tests traverse the full advanced text both after the basic news lesson and from empty knowledge.

## Focused direct review and contextual examples (v26)

**Bug:** START_REVIEW used the guided dependency planner; the first eligible prerequisite could replace the requested unit on the next visible card. The former model asserted only cursor preservation, not identity.

**Contract.** Let R be the requested unit, P be the original text cursor, and C its completion status. START_REVIEW(R), when R is new, creates a singleton queue [R] and a manual-review record (R,C), without advancing P. SELECT uses the direct-review example provider; no guided dependency plan is called. The provider must return three contextual examples for R (every lexical example contains R as an exact token; every pattern example matches its defining expression). If unavailable, return to the original card without substitution or credit. While a direct review remains active, the only visible practice target is R, the queue is empty and the index is in 0..2. A direct-review SELECT queue can contain only R, at most once. Completion, exit, or discard restores the original cursor and previous completion status; normal navigation, playback, pause, and timer events cannot change R. An explicit new review, jump, mode switch, reset, or text switch can terminate the review. Only confirmed playback of all three examples earns credit for R, never incidental vocabulary.

**Inductive argument:** START_REVIEW sets the singleton and fixed key. SELECT can consume only that key or return; it never appends another. PREVIOUS, NEXT before the third example, REPEAT, PAUSE, TOGGLE, AUDIO_ENDED, AUDIO_UNCONFIRMED and timer edges alter playback/index only. Leaving the third example consumes the last unit and SELECT returns; EXIT/DISCARD restore the cursor; other navigation operations explicitly terminate the scope. The machine's assert enforces key identity and queue shape on every transition. Thus induction from START_REVIEW excludes prerequisite substitution at any reachable direct-review state. The model checker enumerates 8,528 reachable abstract states and 187,616 transitions, plus 64 focused selector cases; actual row-handler tests bind this abstraction to every dictionary key.

**Contextual practice:** generic quote templates are removed from the active implementation. Prefer authored three-example sets; baseline words without their own set may reuse translated natural examples with exact token identity. Every dictionary key has at least three candidates; English translations are mandatory. Guided plans still visit unfamiliar dependencies before the focus, and direct review never does so. When a contextual example contains remaining unfamiliar units, the card explicitly shows their English glosses and pinyin; those supporting units receive no learning credit from the focus's playback. The inline support is included in timing and hidden on original/replay cards. This relaxes the earlier single-unknown constraint only when necessary to show genuine examples rather than metalinguistic placeholders. Model verification establishes navigation and credit properties, not linguistic quality or physical audio output.

## Text-scoped learning reset (v27)

For active text c, let U(c) be the set of stable vocabulary, phrase and
grammar keys from its original sentence definitions (including decomposed
patterns). The reset scope S is U(c) by default, or U(c) minus the union
of U(d) for all other catalog texts d when "Keep units shared with other
texts" is checked. Practice-only supporting words are not added to U(c);
historical learning provenance is not recorded, so membership, not the
text where a unit was first learned, defines this contract.

Given normalized durable state (c, cursors, M, I), where M is the explicit
knowledge-override map and I the first-introduction records, the pure
LessonLibrary.resetText transition returns:
* Active ID unchanged; cursor[c] = (0, tutor, false).
* For every other text d, cursor'[d] = cursor[d].
* For every unit k, M'(k) = undefined if k is in S, otherwise M(k).
  I' = I minus S. Undefined restores the existing beginner baseline,
  rather than overriding the baseline to "new."
* Voice, speech rate, reading pace and highlighting preferences unchanged.

The confirmation captures the active stable ID. Cancel has no durable
effect; a text switch invalidates the pending confirmation. The accepted
RESET_TEXT event validates the restart cursor, exits direct review and
guided practice, clears queue/coverage, invalidates playback and timer
callbacks, restores the filtered knowledge snapshot, and enters idle
original phase. It does not award learning credit. Opening the dialog
pauses active playback. A changed reset records a full pre-reset
progress snapshot and clears redo; an idempotent reset does not create a
history entry. Undo/redo uses the existing bounded full-progress
snapshot semantics (including all texts' cursors and knowledge), not
a selective merge of edits made since the reset.

**Inductive and pointwise proof.** For any catalog size and unit
universe, k outside U(c) implies k outside S in either mode, hence
the filtering predicates retain exactly its existing map entry and
introduction membership. If preservation is selected, k in any
U(d), d != c, is also outside S. For k in S both records are removed,
and the implicit beginner default remains unchanged. The active
cursor is the only overwritten cursor; since its new position is zero
and the catalog is nonempty with positive-length texts, cursor bounds
and completion consistency hold. Reapplying the same scope filters
already filtered maps and sets the same cursor, so the transition is
idempotent. For any finite sequence of resets and switches, induction
on transitions preserves each unit not in the union of reset scopes,
and each cursor not selected by a reset or otherwise navigated.
Snapshot restore is the inverse of a reset with no intervening
progress edits, by storing the complete durable pre-reset state.
These statements concern valid normalized durable states, not physical
audio output or browser storage reliability.

Verification: the library checker enumerates 480 membership/status/
introduction cases, 1,728 cursor/option cases, and exact snapshot
undo/redo cases. The navigation model checker exercises both scoped
reset options from reachable abstract lesson states, in addition to
global reset, review, playback and navigation. The real-handler
regressions use the delivered catalog and bundle to check main and
memory-dialog buttons, both scope options, cancellation, stale
confirmation/audio, independent other-text cursors, no-op checkpoint
suppression, preferences, undo/redo and reload persistence. Startup
checks exercise both the inline bundle and backup script.

## Selected-example dependency closure (v28)

The earlier guided planner traversed every example candidate for a unit,
but selected the examples again later, after knowledge had changed. Thus
a reachable navigation state could satisfy all the previous invariants
even though a prerequisite appeared only in an unused example.

**Contract.** At the original-to-guided transition, snapshot the effective
new/familiar status for planning (the entire compile runs synchronously
without effects). Let R be the initially new keys of the original
sentence. For each reached key k select and commit its three practice
lines E(k), using the existing contextual provider (prefer examples with
fewer unknown supporting units when there is a choice; fixed authored
sets retain their order). If no complete set exists, E(k) is empty and
the existing ineligible/defer behavior applies. For all k define outgoing
edges to initially new keys occurring in E(k). Let C be the least set
containing R and closed under these edges. The guided plan must contain
each member of C exactly once and no other members. A learned unit
occurring only in an actual example is legitimate if it is reachable by
this relation; a unit occurring only in an *unused* candidate is not.

The planner records the exact three selected lines for each reached
unit and an ordered queue. SELECT uses only those recorded lines, never
re-selecting examples against later knowledge. Plan, queue, and selected
examples are transient state; no storage schema changes. A full,
uninterrupted guided pass shows the planned examples; a deliberate
navigation exit, reset, status edit, or text change discards its plan.
Skipping audio advances examples but confers no confirmed learning
credit, as before. Direct review is independent and retains its
single-target contract, with supporting glosses but no dependency expansion.

**Proof (arbitrary finite vocabulary and selected-example graph).**
The DFS seeds only R. On each visit, it commits E(k) once and recursively
visits only new keys actually occurring in E(k). Every visited key is
therefore reachable from R: length-zero path for roots; append one
selected-example edge for each recursive discovery. The visiting and
visited sets prevent infinite recursion in cycles and duplicate queue
entries. Since the unit universe is finite, traversal terminates.
Conversely every finite reachable path is explored by induction on its
length: its predecessor is reached, and all its selected-example
outgoing edges are considered; a previously visiting or visited
successor already belongs to the traversal. Hence the output is
precisely C. An independent runtime fixed-point checker recomputes C
from recorded lines and original roots and rejects omitted, duplicate
or unrelated queue entries. Guided SELECT consumes only the recorded
queue, and the state invariant requires the visible training key and
example identities to belong to that plan. Other in-pass transitions
preserve the plan; the base-state constructor discards it. Induction
on navigation transitions proves no unrelated guided practice target
can be selected, and no selected example can change mid-pass.

Acyclic dependencies generally precede their dependents in DFS
postorder. Cycles cannot all precede one another: any remaining unfamiliar
context is explicitly glossed in English on the practice card. The
contract establishes relevance to the chosen examples, not that the
chosen examples globally minimize the size of the closure or that a
learner actually understands them. This permits legitimate extra units
without claiming that 47 units is intrinsically too many. Scoped reset
continues to use original-text membership rather than example provenance.

**Verification.** The independent graph oracle checks all 512 directed
three-node graphs (including cycles), eight root sets and eight
familiarity masks. A counterexample fixture contains a fourth unused
candidate, a legitimate non-root prerequisite and a cycle. Malformed
plan certificates with extraneous or omitted units are rejected.
The state-transition checker uses actual plan compilation and checks
unchanged plan identity, selected examples and guided/direct separation.
The real bundle regression checks the advanced news first sentence
and every displayed practice card, including 美国 as an example-only
prerequisite of 公民. Existing playback, reset, conditional-replay and
whole-catalog tests remain in force. These are finite executable checks
plus the general inductive proof above, not machine-checked verification
of human comprehension or device audio output.

## Portable learning memory (v29)

A backup is a versioned JSON envelope, format
`lingua-pyramid-learning-memory`, version 1. Its payload consists solely
of the durable progress snapshot (active text, each cursor, explicit
knowledge overrides and introduced keys). Voice/speed/highlight
preferences, playback state, history, and credentials are excluded.
The serializer sorts the knowledge map keys and introduction keys.
Thus semantically identical snapshots have identical serialized bytes
(and therefore stable Git diffs). The decoder validates format/version,
known text/learning identities, status enumeration, cursor bounds,
completion consistency, active cursor agreement and unique introduction
keys before allowing any restore. Missing non-active text entries may
hydrate to the initial cursor when the catalog grows; unknown text or
learning IDs are rejected rather than silently dropped.

The backup dialog has an independent transient staged-input state.
Opening pauses playback, does not modify knowledge, and clears old
staging. File read generations prevent delayed reads from an earlier
selection, paste, closed or reopened dialog from staging a restore.
A restore is enabled only for a valid parsed snapshot and is committed
only if the visible input still matches the staged input and the dialog
is open. Cancel or invalid input never changes durable state.
A changed restore records a full pre-restore checkpoint and applies
the existing RESTORE_PROGRESS transition with active text hydration.
An identical restore is a no-op for reset history. Preferences are
orthogonal to that transition. Undo/redo restores complete old/new
learning snapshots, not settings. No network transfer is performed by
these controls; repository backup is a separate explicit user action.

Proof: for every valid normalized snapshot in the current catalog,
encode/decode preserves all semantic learning fields. Map ordering and
introduced ordering are irrelevant to status lookup and membership;
canonical sorting restores stable bytes. All durable changes have one
guarded commit edge. A failed parse has no snapshot; a stale generation
cannot stage one; a mismatched input cannot commit it. Thus invalid
or canceled imports cannot apply any durable effects. The existing
restore and history invariants establish idle original-card restoration,
cancellation of stale playback, and undo/redo. The decoder's field
projection and restore transition do not read or write preferences.
The model checker exercises all normalized cursor combinations crossed
with explicit status and introduction membership (8,640 cases), and
the actual adapter checks valid/invalid/canceled imports, late file
reads, undo/redo and preference preservation. These checks do not
establish physical file-download behavior in every iOS webview.

### Read-only export and mobile fallback

Export actions (show, download, share, copy) project the current canonical
learning snapshot into an onscreen JSON value. They do not dispatch learning
events or write durable storage. Download requests cannot establish that the
browser persisted a file; the status reports the request, not a successful
save. Share and copy use browser capabilities only in response to a user
gesture. An export-operation generation increments on each action, close,
and reopen. Async completion has a visible effect only if the generation
matches and the backup dialog is still open. The exact same serialized
snapshot remains available after successful, failed, silently ignored, or
canceled requests. The actual-handler export harness verifies these cases,
exact payloads, stale-completion isolation, URL disposal, and storage
noninterference. Native OS file saving remains an environmental assumption.

### Independent formal verification
The authoritative independent Quint specifications live in the source repository under formal/. TLC checks the finite state models and conditional autoplay liveness; model-generated navigation traces replay against the real engine. The JavaScript checker remains a complementary regression suite pending obligation-by-obligation retirement. Persistence writes one complete snapshot per committed action, confirms by exact readback and leaves in-memory data exportable if storage cannot be confirmed. Restore and undo/redo defer saving until cursor and knowledge effects have both applied.
