# Felix's Sounds: decisions

Questions and answers from review. Each answer is a decision to build against.

1. **Where do recordings live?**
   Re-recorded clips are saved to the shared Supabase storage bucket (`speech-therapy`, which needs sign-in), and Felix's app plays them.
   - *Open point:* the Voice Booth currently has no sign-in, so the upload step needs one. See question 2.

2. **Who can open the editing page?**
   Anyone with the link can open it and edit words and recordings. No PIN.
   - Only audio files are accepted.
   - Clips longer than **10 seconds** are not accepted. They are flagged instead of saved.

3. **What do speed and pitch mean for Felix?**
   - Speed order is **0.5×, 0.75×, 1×**, in that order on screen.
   - Pitch stays the same. Speed changes the pace only, and the voice's pitch does not shift with it.
   - Speed and pitch controls move onto the lesson screen where Felix can pick them.
   - Labels are not yet decided. The current `Lower / Same / Higher` labels are kept until a decision is made.

4. **What does a new lesson need?**
   - New lessons start as a **draft** that only grown-ups see until someone approves them.
   - The "Create lesson" button stays on the front page.
   - Felix's lesson suggestions are based on how well he has been doing. This needs a ranking library or framework for lesson results.
   - At the end of each lesson, Felix (or a grown-up) rates how difficult it was on a **1–10** scale. The rating feeds the ranking.
   - *Still to confirm:* the fields a new lesson asks for (track, lesson number, title, focus sounds, mouth text, words).

5. **What happens when Felix taps a word?**
   Lesson flow is streamlined to:
   1. **Tap a word** and hear it (at the chosen speed and pitch).
   2. **Countdown 3, 2, 1** (1.5 seconds in total), then record.
   3. **Review and star.**
   - The Listen button is removed.
   - The larger font applies to **both English and Chinese** words. Chinese is 3× the current size, and English is enlarged to match.

## To do (testing)

- [ ] Roll back the draft-lesson testing notes if they no longer apply. Check the ⚙️ "Try draft lessons (not yet approved)" toggle and the home-page message "No lessons are published yet. A grown-up can try drafts from ⚙️." Now that the Voice Booth is in ⚙️ and new lessons can be created, these may need new wording or removal.
- [ ] Test on the iPad: tap a word to hear it, the 3-2-1 countdown, and recording.
- [ ] Test uploads from the Voice Booth and check the Supabase storage rules allow them.
- [ ] Test creating a new draft lesson and check the table rules allow it.
- [ ] Switch GitHub Pages from the feature branch to `main`.
- [ ] Test a full lesson end to end: draft lessons (⚙️ "Try draft lessons"), record, play back, then publish.
- [ ] Decide how the lesson audio is produced. The device voice does not match the sound Felix needs. Options to compare: recorded grown-up clips for every word, a better text-to-speech voice, or both.
- [ ] Check the mouth-position guide with a speech therapist. TH has no clear placement in the sources used. The guide is at https://claude.ai/artifact/2FUYrFzWSQQVXftmqmebW2 and is not yet in the repo.

## V2 redesign (2026-11)

- V1 (lessons + Voice Booth) archived to `v1/`; runs unchanged, linked from Settings.
- New home: Survey, Videos, Diagrams, 3D Mouth, Words. Colour = how the mouth moves, same on every tab.
- Per-person profiles with notes, lock-in and version log. Data in `supabase/schema_v2.sql` (not yet applied).
- Research primer: `research_approach/README.md`.
- To do: apply `schema_v2.sql`; check the video links and the reference links open; review mouth models with an SLP; photo/book word import; richer surveys per sound.

## 3D model: lungs to nose (2026-11)

- The 3D tab now shows the whole speech system: nose and nasal cavity, mouth, soft palate and uvula, throat, epiglottis, voice box with vocal folds, windpipe, food pipe, bronchi, lungs and diaphragm. Views: "Mouth" and "Lungs to nose".
- Air comes up from the lungs for every sound: out of the mouth for vowels and hissy sounds, out of the nose for m, n, ng, and held then popped for p, b, t, d, k, g. The vocal folds close and buzz for voiced sounds and open for voiceless ones; the label says "buzzing" or "quiet".
- Headless checks: `node tests/mouth3d.headless.js [folder-for-screenshots]` (needs Playwright + Chromium). 28 checks, plus a 360° spin of both views, cutaway and see-through.
- To do: check the model with a speech therapist; try it on the iPad (about 150 draw calls, 60k triangles).

## V3: Chinese mode, 4x 3D detail (2026-11)

- V2 (five tabs + lungs-to-nose 3D) archived to `v2/`, runnable from Settings > Earlier versions.
- **Language switch** (Settings): English or 中文 Mandarin. Every tab switches: survey (31 items: all initials, key finals, four tones), videos (19 Mandarin-teacher videos in 5 topics), diagrams, 3D mouth and word cards (7 decks, 101 words). Answers are kept per language.
- Mandarin specifics in the model: b/d/g are voiceless with a tiny puff, p/t/k/c/ch/q have a BIG puff; flat tongue z c s vs curled zh ch sh r vs tongue-front-up j q x (new lime colour); finals play as their mouth shapes in a row; -n finals are blue (tongue tip), -ng finals green (back of tongue); the buzzy -i after z c s / zh ch sh r; tones drawn as pitch lines and the vocal folds stretch with pitch; 3+3 tone change (你好 = ní hǎo) marked.
- 🔊 "Hear it" uses the device's Chinese voice (quality depends on the device).
- 3D: 4x mesh (Settings > High detail, on by default; turn off on a slow device), environment lighting, wet-tissue and enamel materials, new nose shape, lung lobes, rebuilt tongue (no folds), mouth floor that drops into the throat.
- Tests: `node tests/mouth3d.headless.js [folder]` now also checks Mandarin and the 4x detail.
- To do: check the Mandarin mouth shapes and the video picks with a Mandarin teacher; try High detail on the iPad.

## Twisters and improvement notes (v3.1, 2026-12)

Decisions:

- The model voice for twisters is the family's own recorded voice, never a computer voice. Imitation is the point.
- One clip per line. A grown-up records in "Record our voices"; "Listen & copy" plays it (normal or slow), records a turn, and plays both back to back. The child's turns are not saved or uploaded.
- Clips are kept on the device and, when signed in, in the private `speech-therapy` bucket under `twisters/<item>-<line>`.
- 14 English and 14 Mandarin items in `app/twisters_data.js`. Do not renumber the lines of an item that has recordings.
- Notes for improvement (in ⚙️) go to the family table `gen_notes` with `project = 'Speech Therapy'`, status open / done. The old free-text notes were copied there as ST-OLD-1 to 3.
- Checks: `node tests/twisters.headless.js [folder]` (fake microphone, mocked database).

To do:

- [ ] Test recording and playback on the iPad, and sharing between two signed-in devices.
- [ ] Read through the traditional Chinese twisters before recording: wording varies, and it was not checked against a printed source.
- [ ] Each device still creates its own "Felix" profile, so survey answers and About notes are split across several. Merge them.
