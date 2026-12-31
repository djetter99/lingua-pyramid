# Pack format

Use JSON and explicit whitespace-delimited Han tokens. Each token is one
lexical word, or one punctuation mark. Pinyin is whitespace-delimited by
character, without punctuation. Story lines have no English field. For
example, the original synthetic illustration below is intentionally short:

```json
{
  "lesson": {
    "id": "rain-demo",
    "title": "雨伞",
    "name": "Rain demo",
    "pickerLabel": "Rain demo",
    "description": "An original synthetic example.",
    "source": "",
    "chapters": [{"name":"开始","en":"Start","start":0}],
    "lines": [{"zh":"我 有 雨伞 。","py":"wǒ yǒu yǔ sǎn"}]
  },
  "units": [
    {
      "key":"雨伞",
      "kind":"word",
      "py":"yǔ sǎn",
      "gloss":"umbrella",
      "breakdown":{"parts":"yǔ = rain; sǎn = umbrella","relation":"Direct compound","explain":"An umbrella used for protection from rain."},
      "examples":[
        {"zh":"我 有 雨伞 。","py":"wǒ yǒu yǔ sǎn","en":"I have an umbrella."},
        {"zh":"他 没有 雨伞 。","py":"tā méi yǒu yǔ sǎn","en":"He does not have an umbrella."},
        {"zh":"雨伞 很 大 。","py":"yǔ sǎn hěn dà","en":"The umbrella is large."}
      ]
    }
  ]
}
```

For a real news lesson, set `source` to its verified HTTP(S) URL and
`description` to its adaptation status and provenance. Use unique stable
lowercase slug IDs. Chapters must start at zero, then increase, and point
to existing sentences.

For a phrase or grammar unit, use `kind: "phrase"` or `"grammar"`, an
`@lowercase-stable-id` key, `label` (visible simplified Chinese construction),
`py` (display pinyin), `match` (a Unicode regular-expression source, without
delimiters or stateful flags), and the required English `breakdown` object.
Provide three examples in which this exact pattern matches. Explain each
example's distinct grouping using an optional `breakdown` object on that
example, where needed. For words, component breakdowns are encouraged for
multi-character terms. English explanation fields may include romanized
Mandarin but no Han text.

Only list **new** unit IDs in `units`. Existing units and their knowledge
defaults are reused unchanged. Every token and recognized pattern in the
reading and new examples must resolve to the combined dictionary. Every new
unit becomes a target, regardless of character frequency. New targets must
be directly needed by at least one original sentence or transitively needed
by its selected examples. Three examples are mandatory and each must actually
contain the word token or match the construction. Supporting words introduced
only by examples must be authored as targets if absent from the dictionary.

Commands from repo root:

```sh
node tools/lesson-authoring.cjs inspect
node tools/lesson-authoring.cjs validate path/to/pack.json
node tools/lesson-authoring.cjs append path/to/pack.json
node tests/build.cjs
node tools/lesson-authoring.cjs check-corpus
node tests/lesson-authoring-check.cjs
node tests/public-adapter-check.cjs
```

`validate` is read-only. `append` validates fully before writing the packed
corpus, then requires a separate rebuild. It never modifies runtime learning
memory. Keep private source packs outside a public repository, or use the
ignored `lesson-drafts/` directory until authorized for publication.
