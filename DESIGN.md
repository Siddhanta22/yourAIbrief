# Design

How the YourAIbrief website looks and why. Keep this file current: any change to the look
updates it in the same pull request.

The full design system (newspaper look, colours, fonts, components) arrives with the
redesign. Until then the site keeps its current look.

## Styling

- Tailwind CSS 4. Colours, fonts and animations are set as tokens in the `@theme` block of
  `src/app/globals.css`; there is no `tailwind.config.js`.
- Dark mode is switched by the `dark` class on `<html>` (the moon toggle), declared with
  `@custom-variant dark` in the same file.
- Emails do not use Tailwind; their styles live in the email templates.

## Supported browsers

Tailwind 4 needs modern browser features. The website supports:

- Safari 16.4 or newer (iOS and macOS)
- Chrome and Edge 111 or newer
- Firefox 128 or newer

Older browsers may show broken layout or colours. The emailed brief is not affected.
