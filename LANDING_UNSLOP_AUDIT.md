# Learnova Landing Page — Slop Audit

Audit of `src/pages/landing.tsx` run against `.agents/skills/unslop/references/signs.md`.
The page keeps its sections and order (import → generate → publish; students/teachers/admins; Android app; CTA). Every finding below is a slop sign paired with its fix.

## Surfaces and color

- Aurora + GrainWash radial color washes / blurred blobs behind the hero → remove, depth from surface steps and hairlines only.
- `LiquidMark` logo is a gradient-to-br tile (brand → brand-light → grape) with a glossy white radial highlight → flat wordmark plus a simple flat mark, no gradient tile.
- `BookStack3D` / `BookStackFlat` hero illustration is a glossy 3D book stack with neon blue/orange fills → replace with the product itself (a real preview built in code) or one concrete metaphor.
- `shadow-[0_50px_120px_-50px_rgba(0,0,0,0.7)]` colored shadow on the hero card → neutral soft shadow only.
- Multiple near-identical blue/violet tints across the hero, feature cards and steps → one neutral ramp, brand accent used once or twice per screen.
- Feature card icon rings are hue gradients (`from-[#0B57FF] to-[#4F86FF]` etc.) → one accent, icons take the muted text color.

## Type

- Headlines at `font-extrabold` (900) → 400 to 500, hierarchy from size and color.
- Headline uses gradient-style tint (`text-[#DCE9FF]` on "Master the exam") → solid primary text color.
- Uppercase tracked eyebrow labels (`text-[12px] font-bold text-brand`, `tracking-wide` implied) → sentence case, normal tracking, body face.
- Mixed tracking values (`tracking-[-0.03em]`, `tracking-[-0.04em]`, `tracking-tight`) scattered → display tracking only on large text, zero on small text.

## Icons

- `Sparkles` icon used as decoration next to "Now with per-student attempt review" → remove or plain icon only where it explains something.
- Feature icons sit inside gradient-filled rings with their own colors → one size, one stroke (lucide, 18px, stroke 1.5), muted text color.

## Spacing

- `mt-[13px]`, `py-[3.5px]`-style one-off values and arbitrary `gap-10`, `pb-20`/`pb-28` pairs break the 4px grid → steps on the 4px scale.
- Equal-width feature cards (3 per row) each with the same icon ring + title + body → varied widths, one main visual.

## Copy

- Hype words: "Master the exam", "Grounded question generation", "One auditable platform" → what the thing actually does, plain words.
- Unverified metric counters: "10 approved · 0 drafts", "2 / 5 · 40%", and the stat row "10 / 4 / 3 / 34" are invented numbers → remove or use real API values; the playbook bans invented metrics.
- Section eyebrow "What it does" / "How it works" / "Built for three people" → keep, but sentence case, no tracking.
- Trailing periods absent already — good.

## Components

- Every card is a full pill (`rounded-full`, `rounded-[22px]` everywhere) → radius by size: controls 8–10, cards 12–16, panels 14–20.
- Stat cards carry a `Counter` animating up + a label with no change-comparison → number, label, and change-with-reference only; remove the animated counter.
- "Get started" header button is a filled pill next to a ghost "Sign in" → navigation stays quiet: logo, links, one button; sign in is a quiet text link.

## Landing pages and heroes

- Hero is everything stacked and centered: badge, headline, subhead, two buttons, trust line, product picture below → asymmetric split or text over a large product view; headline left-aligned.
- Three+ hero actions: "Start free", "Android app", then "Download APK" / "Use it in browser" / "Create an account" / "I already have one" lower down → one primary and at most one secondary action in the hero.
- `reveal` fade-up + `animate-float-slow`/`animate-float-slower` floating loops + `TiltCard` hover tilt → static layout, motion only with purpose, no looping floating elements.
- IntersectionObserver reveal on every section → at most one entrance on load, short fade and rise with small stagger.

## Motion

- `TiltCard` pointer-tracked rotate/translate on every feature card → remove, hover is a color/surface change only.
- Floating blobs (`animate-float-slow`, `animate-float-slower`) → static.
- `transition-shadow duration-300` on cards → named transitions only (color, background, border, opacity, transform).

## Template look

- If you swapped "Learnova" for another product, the hero, feature grid, three-step strip and role cards would still fit → push the direction harder in copy and visual: grounded, server-enforced, book-first assessment platform.

---

## Direction (five lines)

- **Product.** Learnova turns the books teachers already have into grounded, server-graded questions and timed assessments for students, with classrooms and an audit trail for administrators.
- **Character.** exact, calm, bookish.
- **World.** A teacher's desk: paper, ink, a single stack of books, a desk lamp pool of light. Neutral ramp tinted warm toward paper (`#FBF8F2` paper, `#F3EFE7` sunk), brand blue as the one accent.
- **Moments.** One rich moment: a code-built preview of the product (a book section beside a question card) rising from the bottom edge of the hero. Everything else is quiet chrome.
- **Signature.** The hand-drawn ink underline already used under section titles — kept, used consistently, nothing else like it.

## Pass plan

All nine passes applied in order: 01 Spacing → 02 Color → 03 Icons → 04 Copy → 05 Type → 06 Layout → 07 Details → 08 Visuals → 09 Motion. The rewrite keeps every section and its order, every real API wire (`/api/public/app` download link), `prefers-reduced-motion` handling, and the `onStart`/`onSignIn` props.

## Mobile parity (follow-up)

The React Native app now matches the web app's design language screen by screen:

- `mobile/src/theme.ts` mirrors `tailwind.config.js`: `#0B0B14` ink, `#0B57FF` brand, `#FBF8F2` paper, `#FF7A1A` accent, 10/20/26 radii (control, card, hero), and a sentence-case type scale with no uppercase or letter-spacing on small text.
- `mobile/src/ui.tsx` rebuilds the shared vocabulary from `src/ui.tsx` and `src/components/kit.tsx`: `BrandMark`, `Wordmark`, `InkUnderline`, `SectionTitle`, `CardHead`, `Avatar`, `IconTile`, `SearchField`, `Segmented`, `Stat`, `StatTile`, `Empty`, plus the web button, card and badge treatments.
- `mobile/App.tsx` uses the web shell: a compact top bar with the mark and avatar, and a floating icon tab bar with an active pill. Navigation stays role-aware and state-driven.
- Every screen was rewritten against those primitives: Home (student/teacher/admin), Explore and reader, Classes plus classroom detail and test results, Review, Settings, Admin accounts, the attempt flow and its result, Auth and Welcome.
- All counters use `countLabel` so copy never reads "1 materials"; account, role and status badges are sentence-cased.
- Verified with `npx tsc --noEmit` in `mobile/` and by rendering the Expo web build at 390×844 against the local Worker: Home for all three roles, Explore, book detail and reader, Classes, classroom detail, test results, Review, Settings, Admin, the attempt question flow and both result states, plus the signed-out Welcome and Auth screens.
- Expo web is enabled for preview only (`react-dom`, `react-native-web`, `@expo/metro-runtime`); the SecureStore session falls back to `localStorage` on web and keeps the keychain/keystore on devices.


