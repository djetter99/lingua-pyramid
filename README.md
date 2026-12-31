# LinguaPyramid

A browser-based language tutor, with Mandarin as its first supported language. The public sample catalog contains two news-reading texts. Guided reading breaks each original sentence
into unfamiliar words, phrases, grammar and the prerequisites of its selected
practice examples. Original text remains Chinese with pinyin; practice
includes English. Speech uses the browser's Mandarin Web Speech API, with
a separately marked experimental local-speech implementation.

## Build and run

Node.js 20+ is sufficient for the main static application and its core tests.
No paid API, account credentials, or build dependencies are needed.

```sh
node tests/build.cjs
python3 -m http.server 8000 --directory dist
```

Open http://localhost:8000 in a browser with a Mandarin voice installed.
Different browser origins have separate learning memory. Transfer compatible
backups using the backup feature. This standalone public build uses its own
backup namespace and rejects backups from other schema identifiers.

## Contributing lessons

Agents converting news into lessons should use the [news-to-lesson skill](skills/news-to-lesson/SKILL.md), which includes a pack format, example-quality rubric, and executable validator. Start with `node tools/lesson-authoring.cjs inspect`.

## Personal learning backups

1. In the tutor select **Backup / restore → Save / Share JSON** on supported phones (choose Save to Files), or **Download JSON**. If downloading is ignored, use **Copy JSON** or **Show JSON**.
2. Store `learning-memory.json` locally or in a **separate private** repository.
   Do not commit personal learning memory to this public source repository.
   The local `backups/` directory and learning-memory JSON files are ignored.
3. Commit updated copies over time. Git retains earlier versions.
4. On another browser or after clearing storage, open **Backup / restore**,
   choose the saved JSON (or paste it), inspect the preview, then select
   **Restore backup**.

The public build’s portable schema uses format `lingua-pyramid-learning-memory`, version 1,
and contains explicit vocabulary/phrase/grammar knowledge, introduction
records, the active text ID, and independent article positions/modes/completion
flags. It excludes narration preferences, access tokens, transient playback,
and reset history. Restore replaces progress rather than merging it; the
pre-restore local state is an undo checkpoint. Invalid or incompatible
backups are rejected, not silently rewritten. Backups are not transmitted
automatically. Keep personal learning memory private and never put it inside `dist/`.

Use the **Show JSON to copy** alternative if downloads are unavailable on a
mobile browser. The exported content is deterministic for the same progress,
so Git diffs show meaningful learning changes.

## Verification

```sh
node tests/build.cjs --check
node tools/lesson-authoring.cjs check-corpus
node tests/lesson-authoring-check.cjs
npm ci --prefix formal
node tests/formal-check.cjs
node tests/persistence-check.cjs
node tests/backup-export-check.cjs
node tests/model-check.cjs
node tests/library-check.cjs
node tests/startup-check.cjs
node tests/public-adapter-check.cjs
node tests/local-speech-check.mjs
```

See `dist/state-machine-spec.md` for invariants, inductive arguments and model
checking scope. Browser-specific speech output requires a real device.

This is a standalone source snapshot. The private hosted deployment identity
and personal learning memory are intentionally excluded.

## License

Original LinguaPyramid code and authored lesson materials are available under
the Zero-Clause BSD license (SPDX: 0BSD); see [LICENSE](LICENSE).
Use, modify, redistribute, and sell them without a notice-retention
requirement.

Third-party components are not relicensed. Local-speech dependencies
retain the license notices in `dist/local-speech/vendor/`, and any
separately downloaded models and dependencies retain their own terms.
References to external reporting are not a grant of rights to the original
reports.

### Optional local-speech dependency

The core tutor uses Web Speech and requires no third-party runtime bundle.
The experimental local synthesis page requires the upstream
`@uzen/kokoro-js@1.2.4` browser bundle. GitHub's secret-scanning protection
flagged the upstream minified artifact; it is not committed to this public
repository. See [the experiment's README](experiments/local-audio/README.md)
for dependency installation and provenance. Do not commit the downloaded
bundle or bypass repository secret scanning.

The public integration harness starts from empty simulated browser storage and
generates its test progress during execution. The hosted project's older
adapter harness is not included because the public repository excludes
embedded learner-progress fixtures.

Formal specification and migration scope: [formal/README.md](formal/README.md).
