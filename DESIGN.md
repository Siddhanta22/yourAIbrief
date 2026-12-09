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
| PR3b | Homepage as the edition, `/brief` and `/brief/<day>`, Past editions |
| PR3c | Dashboard and preferences |

Until PR3b and PR3c, the homepage, dashboard and preferences keep the old blue look and the
old `primary` / `secondary` colour scales. Delete those scales once nothing uses them.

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

## Header and footer

- **Wide screens:** one row: the nameplate, Today, About, then the moon, Sign in and the red
  **Start my brief** (the account circle when signed in). A thick ink rule underneath.
- **Narrow screens:** two rows. Row 1: nameplate and the red button (or account circle).
  Row 2: Today, About, Sign in, and the moon at the right end. Row 2 slides under row 1 when
  scrolling down and returns when scrolling up (instantly with reduced motion). The switch is by
  screen width (`md`, 768px), not by device.
- **Account menu:** Your brief, Manage your brief, Sign out.
- **Footer:** nameplate, the line "The AI news worth knowing, before your coffee cools.", page
  links and the hello@ address, then © and the legal links. No social links. Taglines avoid
  times of day, because readers choose the hour their brief arrives.
- Past editions joins the header in PR3b. The logo mark is decided after all PR3 stages; until
  then the header uses the text nameplate only, and the favicon and share image are unchanged.

## Night edition

Follows the device setting until the reader taps the moon; the choice is remembered in the
browser (`next-themes`, `class` strategy, `@custom-variant dark` in `globals.css`).

## Motion

Still by default. Allowed: the phone header's row 2 sliding away, loading spinners. PR3b adds
three moments (switching level, the quiz reveal, the closing full stop). Every motion has a
`prefers-reduced-motion` fallback. The `motion` library stays only until the homepage is rebuilt
in PR3b, then it is removed.

## Styling setup

- Tailwind CSS 4. There is no `tailwind.config.js`.
- Emails do not use Tailwind; their styles live in the email templates.

## Supported browsers

Tailwind 4 needs modern browser features. The website supports:

- Safari 16.4 or newer (iOS and macOS)
- Chrome and Edge 111 or newer
- Firefox 128 or newer

Older browsers may show broken layout or colours. The emailed brief is not affected.
