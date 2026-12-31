# LinguaPyramid agent instructions

When adding, converting, repairing or reviewing a reading lesson, follow
[the news-to-lesson skill](skills/news-to-lesson/SKILL.md). Use its pack
validator and semantic review rubric; do not write generic placeholder practice
sentences or modify generated application bundles by hand.

Keep public source independent of personal learning memory, private lesson data
and credentials. Do not transfer personal hosted content into this repository.
Preserve stable lesson and knowledge identifiers and existing user overrides.

For engine or persistence changes, follow the independent Quint specification in
`formal/` and the verification commands in the README. A content-only edit must
still pass corpus checks and actual guided navigation.
