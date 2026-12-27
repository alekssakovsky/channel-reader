# Layout and screen acceptance

Use the Twig application shell and shared controls. The desktop rail switches between Reader and Compose. A bottom navigation bar performs the same action on mobile. Preserve the active navigation item, responsive channel list and feed, keyboard focus, native history navigation and notifications. Use the actual Twiggy light/dark palette, spacing, rounded components and button/input styles from Twig. Exclude product-specific school features and decoration.

The complete screen inventory is in source.json. The inventory includes five reader states, two composer states, two not-found states and four appearance cases across the two destinations. Palette and theme controls remain in the right side of the header. Check independent cycles and persistence on navigation, reload and opening a second tab. System follows changes to the OS color scheme; explicit choices take precedence. A separate pixel mockup for this app was not supplied. In a populated reader verify text, a valid image, a visible fallback for the invalid seed image, channel previews and unread state. On mobile verify the channel chooser and the selected feed in sequence. On the compose screen verify the channel, content type, text or image content, expiry and submit action. Direct entry to Compose must not mark hidden feed messages as read.
For the content-width Compose submit button, check the label bounds inside the actual rendered button on desktop and mobile. The Twig 48px variant provides a 48px height and 24px of space on each side of the label.

When changing workspace screens, check that the heading and page content fade while destination controls accept the first click. Within Reader, switch channels and verify that the channel list and heading stay steady as the new feed appears. A fast response should show the messages directly. Delay a feed response to observe loading text fading into the messages or empty state. A later poll should update the open stream without replaying the entrance. With reduced motion enabled, verify that the heading and page content still fade for 300 ms. Channel feeds and navigation highlights should update immediately.

## Running the review

The scripts use Node.js and Git. Run `node scripts/install-hooks.mjs` to enable this checkout's Git hooks. Commit subjects follow `[TYPE]: CR-N English description`; the task registry is in `scripts/tasks.json`.

`npm run review:design -- --scope docs/design/source.json` lists the staged UI files and the source inventory hash. The browser tests write PNGs when `QP_CAPTURE` points to a local directory. Review each screen against the inventory and save your observations as a local JSON report alongside the PNGs. The report structure and evidence checks are defined in `scripts/design-review.mjs`.

Run `npm run review:design -- --check docs/design/source.json <report.json>` to check a report. For a staged UI change, assign the reviewed files to their cases, set the report revision from `--scope`, and use `--record` in place of `--check`. The pre-commit hook verifies the resulting local stamp.
