# Local Mandarin audio experiment
The independent live prototype is `dist/local-speech/index.html`. It is deliberately not integrated into the main tutor or its learning memory. No speech is shipped as prerecorded audio. Click Generate & play to initialize the model and synthesize new PCM. The app stores no progress and never calls Web Speech.

## Dependencies and provenance
- Browser bundle: exact `@uzen/kokoro-js@1.2.4` published `dist/kokoro.web.js`. The public snapshot retains license notices but omits the upstream minified vendor bundle because GitHub secret scanning flagged it. The core tutor does not need this bundle. Browser worker loads the bundled library only upon request. Its embedded ONNX Web runtime loads matching WASM support from the versioned jsDelivr distribution.
- Model: `onnx-community/Kokoro-82M-v1.1-zh-ONNX` at revision `6cc0f0d2ebe369a68b0df87c2b65c1af8c0ac3e3`, Apache-2.0. The worker pins network fetches for the model to that revision. The weights and voice vectors are downloaded by the browser, not included in the site archive; after the first download the upstream loader may reuse browser cache. No text is sent to a synthesis endpoint.
- CPU experiment: q8 model, 127,356,597 bytes plus runtime/voices. GPU experiment: q4f16 model, 165,976,977 bytes plus runtime/voices. Upstream recommends q4f16/fp16/fp32; q8 is experimental for this Chinese model and must be evaluated for pronunciation. Browser CPU path remains experimental.
- The two voices are zf_001 and zm_010; these are synthetic voices, not likenesses of real people.

## Verification
Run `node tests/local-speech-check.mjs` in the repository root. This exhaustively explores the bounded pure lifecycle and exercises actual controller handlers with fake media and worker events. It does not establish acoustic playback on an iPhone.

Native smoke: download `config.json`, `tokenizer.json`, `tokenizer_config.json`, `onnx/model_quantized.onnx`, `voices/zf_001.bin` and `voices/zm_010.bin` from the pinned HF revision into a directory with the same layout; then run `npm ci --ignore-scripts` and `node smoke-native.mjs /absolute/model-directory` here. This uses the npm package's native CPU runtime, not the browser worker; it tests real inference, shape, finite samples, and non-silence. First run measured:
- Earlier sample A: 100800 samples at 24 kHz, 4.20s speech, RMS .0603, peak .423, 11.497s synthesis.
- Earlier sample B: 88800 samples at 24 kHz, 3.70s speech, RMS .0547, peak .460, 9.945s synthesis.
- Native initialization: 3.069s, from already downloaded weights.

## Acceptance before tutor integration
1. iPhone: model loads without killing tab; freshly generated speech is actually audible; both voices work.
2. Repeated generation and replay work, observe first-load and warm-generation latency.
3. Native Mandarin speaker validates tones, pronunciation, and important lesson phrases. A non-silent waveform alone cannot prove linguistic quality.
4. If slower than real-time, investigate look-ahead generation during reading/reflection, Apple browser WebGPU support, and a smaller model.
5. Integrate via explicit engine selection and separate generation/playback lifecycle only after mobile evidence; no automatic learning credit from generation or non-silent samples alone.

## Obtain the optional browser dependency locally

Review the upstream dependency before using it. For local experimentation,
install the pinned dependencies from this directory with
`npm ci --ignore-scripts`. The published browser entry point is
`node_modules/@uzen/kokoro-js/dist/kokoro.web.js`; the worker expects it at
`../../dist/local-speech/vendor/kokoro.web.js`.
The generated bundle is excluded from Git; do not commit it or bypass
GitHub secret scanning. The Web Speech tutor and verification suite
do not require this optional dependency.
