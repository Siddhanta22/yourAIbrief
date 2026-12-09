# Design

How the YourAIbrief website looks and why. Keep this file current: any change to the look
updates it in the same pull request. Words used here are defined in [GLOSSARY.md](GLOSSARY.md).

## The look: a newspaper

Warm newsprint paper, black ink, and one deep red. Headlines are set big in a serif, reading
text is a serif too, and buttons, labels and navigation use a plain sans. Structure comes from
printed rules (thin and thick lines), not from cards, shadows or gradients. The page keeps
still: no animation except where it explains something.

Rolled out in stages:

| Stage | Pages |
| --- | --- |
| PR3a (done) | Header, footer, About, Help, Contact, Terms, Privacy, Cookies, Sign in, Signed out, Unsubscribe, Feedback, Quiz, a past issue (`/newsletter/<id>`), Year in review, not-found |
| PR3b (done) | Homepage as the edition, `/brief/<day>`, Past editions (`/brief/past`), sign-up |
| PR3c | Dashboard and preferences |

Until PR3c, the dashboard and preferences keep the old blue look and the old `primary` /
`secondary` colour scales. Delete those scales once nothing uses them.

## Colour

Tokens live in `src/app/globals.css` (`:root` for the day edition, `.dark` for the night
edition) and are exposed to Tailwind through `@theme inline`, so `bg-paper`, `text-ink`,
`border-rule` and so on switch with the edition on their own. Never write a hex colour in a
component.

| Token | Day | Night | Use |
| --- | --- | --- | --- |
| `paper` | `#f5f0e3` | `#15130f` | Page background |
| `paper-2` | `#ebe4d2` | `#1f1c16` | Boxes set apart (a "taking a break" panel, callouts), hover |
| `ink` | `#16130e` | `#f1ebdd` | Headlines, body text on controls, rules |
| `ink-2` | `#3b362c` | `#d6cfbf` | Reading text |
| `muted` | `#5f584a` | `#aaa190` | Dates, hints, secondary links |
| `rule` | `#d3cab5` | `#3a352b` | Thin dividing lines |
| `accent` | `#a3261b` | `#ef6f5e` | The red: one action per screen, section labels, errors |
| `accent-hover` | `#861e15` | `#f48a7b` | Hover on the red button |
| `on-accent` | `#ffffff` | `#15130f` | Text on the red |
| `good` | `#2f6b3a` | `#8cc79a` | Confirmations (with words, never colour alone) |
| `highlight` | `#f1d36b` | `#5c4a12` | Reserved for marking text |

Night red is coral so it stays readable on dark paper. All text pairs meet WCAG AA.

## Type

Loaded with `next/font` in `src/app/layout.tsx`; swap a face by changing its token.

| Token | Face | Use |
| --- | --- | --- |
| `font-display` | Fraunces | The nameplate and headlines. Provisional: confirmed together with the logo after PR3d. |
| `font-serif` | Newsreader | Reading text, standfirsts, answers |
| `font-sans` | Inter | Navigation, buttons, labels, form fields, dates |

- Page headline 40–52px, weight 700, tight leading, `text-balance`.
- Reading text 18–19px, line height 1.55–1.6.
- Labels are sentence case, never tracked capitals.

## Pieces

Shared utilities (in `globals.css`) and components (`src/components/paper/Paper.tsx`):

- `btn-red`: the one main action on a screen. Square corners.
- `btn-line`: every other button. Ink outline.
- `field`: inputs, selects and text areas.
- `link-ink`: underlined text links that turn red on hover.
- `prose-paper`: long reading text (legal pages, About).
- `PaperPage`: a reading page: headline, optional standfirst and date, a rule, then content.
- `PaperNotice`: one narrow column under a thick rule, for a single job (sign in, unsubscribe,
  feedback, quiz).
- `Callout`: an error or confirmation, a coloured bar plus words.
- `Spinner`: small loading indicator with a text label.

Tap targets are at least 44px. Every control shows a red focus outline when reached by keyboard.

## Voice

Every line says what the reader gets, never how the brief is made (no section names as
features, no "why it matters lines", no ranking). Short sentences, a wink where it fits
("done before your coffee is", "no hard feelings"), never a made-up number. Only "The other
side" says it was written by AI.

## The edition

The homepage and `/brief/<day>` (components in `src/components/edition/`, layout rules in
`src/core/edition.ts`).

- **Top:** "Today's edition" (or "Edition"), the date as the headline, links to the previous day
  and Past editions. Then the switch bar between an ink rule and a thick rule: *Written for*
  Keeping up / Builders (a two-part ink toggle) and *Length* Skim / Read / Dive, each with its
  reading time (the red underline marks the chosen one). First-time visitors start on Keeping
  up and Read; the choice is kept in the browser and sent with sign-up. Keeping up shows the
  day's ranking without Under the Hood; Builders re-rank the whole day with the builder lean
  (see GLOSSARY.md), so they get their own Big One.
- **Body (left, max 48rem):** The Big One, the best story with a picture like the email's, or the
  top story when none has one (label, big headline, outlet, then a large picture, the
  summary, "Why it matters" under a 3px ink bar, "The other side · written by AI" in a `paper-2` box,
  "Also covered by" with each outlet a link). Then the sections in the brief's order, each a red
  label over an ink rule, stories split by thin rules; the first three stories with pictures get
  a thumbnail on the right. Then Lightning Round (one line each), More from this day (a folded
list of every other saved story, so the count in Past editions holds), Try This, the quiz, and the
  ending "You're all caught up" with a red full stop.
- **Side (right, 18rem, sticky, wide screens only):** the number and the term, each under a thick
  rule. On phones they sit after the first sign-up slip.
- **Early hours:** the homepage shows the newest edition with at least 15 stories; when that is
  yesterday's, a muted line says today's is still coming together.
- **Sign-up (signed-out readers):** a subscription slip (dashed ink border on `paper-2`, one
  email field and the red button) after The Big One, and a bigger one at the end
  (`#subscribe`). Sending the email opens steps 2 to 4 in the slip. On phones, after The Big One
  scrolls away, a thin bar at the bottom offers **Start my brief** until closed or the end slip
  is in view. No pop-ups.
- **Signed-in readers:** no slips; a `paper-2` bar above the edition with their next brief,
  their latest issue and settings (or "paused until" / "switched off").
- **Keyboard:** `j` / `k` next and previous story, `o` opens it, `?` lists the shortcuts.

## Header and footer

- **Wide screens:** one row: the nameplate, Today, Past editions, About, then the moon, Sign in and the red
  **Start my brief** (the account circle when signed in). A thick ink rule underneath.
- **Narrow screens:** two rows. Row 1: nameplate and the red button (or account circle).
  Row 2: Today, Past editions, About, Sign in, and the moon at the right end. Row 2 slides under row 1 when
  scrolling down and returns when scrolling up (instantly with reduced motion). The switch is by
  screen width (`md`, 768px), not by device.
- **Account menu:** Your brief, Manage your brief, Sign out.
- **Footer:** nameplate, the line "The AI news worth knowing, before your coffee cools.", page
  links and the hello@ address, then © and the legal links. No social links. Taglines avoid
  times of day, because readers choose the hour their brief arrives.
- The logo mark is decided after all PR3 stages; until
  then the header uses the text nameplate only, and the favicon and share image are unchanged.

## Night edition

Follows the device setting until the reader taps the moon; the choice is remembered in the
browser (`next-themes`, `class` strategy, `@custom-variant dark` in `globals.css`).

## Motion

Still by default. Allowed: the phone header's row 2 sliding away, loading spinners, and the
edition's three moments: the stories settling back in after switching level (opacity, 260ms),
a quiz answer sliding in under its question, and the red full stop stamping in when "You're all
caught up" comes into view. Every motion has a `prefers-reduced-motion` fallback. There is no
animation library; motion is CSS or the Web Animations API.

## Styling setup

- Tailwind CSS 4. There is no `tailwind.config.js`.
- Emails do not use Tailwind; their styles live in the email templates.

## Supported browsers

Tailwind 4 needs modern browser features. The website supports:

- Safari 16.4 or newer (iOS and macOS)
- Chrome and Edge 111 or newer
- Firefox 128 or newer

Older browsers may show broken layout or colours. The emailed brief is not affected.
