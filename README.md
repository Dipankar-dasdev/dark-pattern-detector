# Dark Pattern Detector

A local, on-demand **Chrome Manifest V3** extension that inspects webpages for **potentially manipulative design patterns** using explainable TypeScript heuristics.

Every finding pairs plain-language reasoning with DOM-based evidence, keeping **severity** (potential user impact) separate from **confidence** (signal strength). Findings highlight suspicious UI cues for review—they do **not** prove deceptive or malicious intent.

---
## Installation

You can install Dark Pattern Detector directly from the latest GitHub Release.

### 1. Download the extension

1. Visit the [Releases page](https://github.com/Dipankar-dasdev/dark-pattern-detector/releases).
2. Open the latest release.
3. Under **Assets**, download `dark-pattern-detector-v0.1.0.zip`.
4. Extract the downloaded ZIP file into a folder on your computer.

### 2. Load the extension in Chrome

1. Open Google Chrome.
2. Navigate to `chrome://extensions`.
3. Enable **Developer mode** using the toggle in the top-right corner.
4. Click **Load unpacked**.
5. Select the extracted `dark-pattern-detector-v0.1.0` folder (the folder containing `manifest.json`).

### 3. Start using it

1. Open any website you want to inspect.
2. Click the Dark Pattern Detector icon in Chrome's extensions toolbar.
3. Click **Scan Page**.
4. Review the detected patterns, supporting evidence, severity, and confidence.

**Note:** This is a manually installed, unpacked Chrome extension. It is not currently distributed through the Chrome Web Store.

## Key Features

- **On-demand scanning:** Runs only when you click **Scan Page** in the extension popup—no passive background monitoring or automatic page traversal.
- **Seven explainable heuristic rules:** Modular TypeScript rules independent of React and Chrome APIs.
- **Evidence-based reporting:** Every finding includes a category, title, severity, confidence, explanation, text snippet, signal detail, and CSS selector (with no retained DOM references).
- **Minimal permissions:** Requests only `activeTab` and `scripting`—no broad host permissions, no background service worker, and no `storage` permission.
- **Resilient scanning:** Each rule executes inside its own error boundary so a single unexpected DOM error cannot abort the remaining rules.
- **Strict TypeScript & automated tests:** Built with `strict` TypeScript and tested with Vitest + `jsdom` (9 test files, 123 unit tests).

---

## Detection Rules

| Rule ID | Category | What It Detects |
| --- | --- | --- |
| `confirmshaming` | `social-pressure` | Visible interactive decline controls (`button`, `a`, `[role="button"]`, `input[type="button"]`, `input[type="submit"]`) using self-deprecating or guilt-framing opt-out wording. Excludes neutral declines, editorial/navigation links, and long prose. |
| `urgency-pressure` | `urgency-scarcity` | Visible containers combining a primary deadline/scarcity claim with independent supporting evidence (clock timers, compact durations like `2h 15m left` / `04m 30s`, `[role="timer"]`, social-proof activity, or cross-claim). Excludes standalone claims, store hours, delivery/elapsed durations, and operational notices. |
| `hidden-costs` | `drip-pricing` | Mandatory non-tax, non-shipping fees deferred through explicit late-disclosure wording, collapsed `<details>` or ARIA `"Price details"` disclosures, or late-step checkout/payment headings and `data-step` attributes. Excludes upfront breakdowns and standard subtotal/shipping/tax summaries. |
| `preselected-addons` | `sneaking` | Pre-checked, optional, visible checkboxes (`input[type="checkbox"]`, `[role="checkbox"]`) for paid add-ons such as insurance, protection plans, warranties, and upgrades—including prices in sibling `<td>` table cells. Excludes required, disabled/`aria-disabled`, unchecked, free/no-charge items, discount-only amounts, and ordinary preferences. |
| `forced-continuity` | `forced-continuity` | Free trials or introductory offers paired with obscured/collapsed recurring billing disclosures or genuine cancellation friction (phone/email-only cancellation, advance notice deadlines, or no-refund conditions). Excludes transparent pricing, `"unless you cancel anytime online"`, standalone small print, and non-renewing trials. |
| `bait-and-switch` | `bait-and-switch` | Explicit `"Free"` / `"$0"` CTAs linking directly to paid checkout, billing, upgrade, plans, or paid cart URLs; misleading close/dismiss `<a>` links redirecting to commercial URLs; and same-card unavailable/switch notices leading to a higher-priced replacement (ignoring savings amounts). Excludes free signups, conditional free shipping, and normal `<button>` close controls. |
| `hidden-information` | `information-asymmetry` | Material non-fee, non-renewal restrictions (eligibility limits, minimum purchase/commitment, binding arbitration, early termination, third-party data sharing, blackout dates) obscured in collapsed `<details>`, verified ARIA-controlled panels, or de-emphasized fine print **with** offer/CTA context. Excludes upfront disclosures, `<details open>`, informational FAQ/shipping sections, copyright/UI hints, and legal pages. |

---

## How Detection Works

1. **On-demand execution:** Clicking **Scan Page** checks that the active tab is a scannable `http://` or `https://` page, injects the self-contained `content.js` IIFE bundle via `chrome.scripting.executeScript`, and sends a typed `SCAN_PAGE` message to run the scan.
2. **DOM inspection:** Rules inspect visible DOM elements and attributes using shared helpers in `src/shared/dom-utils.ts` (visibility filtering, whitespace normalization, non-visual tag exclusion, and safe CSS selector generation).
3. **Evidence-based findings:** Each rule returns serializable `Finding` objects containing a human-readable `explanation` and `evidence` (`selector`, `snippet`, `detail`) describing *why* the element was flagged.
4. **Separate severity and confidence:**
   - **Severity** (`low` | `medium` | `high`) reflects potential impact or concealment.
   - **Confidence** (`low` | `medium` | `high`) reflects the strength of the DOM signal.
5. **Nested and duplicate finding handling:** Container-based rules deduplicate nested ancestor–descendant matches (preferring the match with the most signals, breaking ties by innermost container). `urgency-pressure` additionally deduplicates identical non-nested findings (e.g., cloned carousel slides) by normalized `snippet` + `detail` while keeping distinct products separate.

---

## Technology Stack

- **UI:** React 19 + plain CSS with shared design tokens
- **Language:** TypeScript (strict configuration including `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`)
- **Bundler:** Vite 8 (separate builds for the popup and the self-contained `content.js` IIFE)
- **Platform:** Chrome Manifest V3
- **Testing:** Vitest + `jsdom`

No runtime UI libraries, state managers, CSS frameworks, or extension wrapper plugins are used.

---

## Privacy & Permissions

The extension declares only two permissions in `public/manifest.json`:

- `activeTab` — grants temporary access to the currently active tab only when you open the extension and initiate a scan.
- `scripting` — injects the local `content.js` scanner into that active tab on demand.

The codebase contains:
- **No** broad host permissions (`<all_urls>`).
- **No** background service worker.
- **No** `storage` permission or persistent scan history.
- **No** backend service, database, external API, or analytics integration.

All DOM inspection and report generation happen locally inside the active browser tab and extension popup.

---

## Installation & Setup

### Prerequisites

- Node.js and npm (developed and tested with Node `v24.13.1` and npm `11.8.0`).
- Google Chrome (or a Chromium-based browser supporting Manifest V3).

### Build the Extension

```bash
npm install
npm run build
```

`npm run build` runs TypeScript type-checking (`tsc --noEmit`), builds the popup (`dist/popup.html` + `dist/assets/`), copies `public/` assets (`dist/manifest.json`, `dist/icons/`, `dist/manual-tests/index.html`), and compiles the standalone content script (`dist/content.js`).

### Load Unpacked in Chrome

1. Open `chrome://extensions`.
2. Enable **Developer mode** (top-right toggle).
3. Click **Load unpacked**.
4. Select the generated `dist/` directory inside this repository.

> **Note:** The icons currently included in `public/icons/` (`16`, `48`, and `128` px) are minimal placeholder assets.

---

## Usage

1. Navigate to any regular `http://` or `https://` webpage in Chrome.
2. Click the **Dark Pattern Detector** icon in the toolbar.
3. Click **Scan Page**.
4. Review the summary (total findings, rules checked, severity counts) and inspect each finding card's category, severity, confidence, explanation, and evidence.
5. Click **Rescan Page** after interacting with the page or navigating to updated content.

Restricted pages (such as `chrome://`, `chrome-extension://`, `edge://`, `about:`, and Chrome Web Store pages) display a clear notice instead of attempting script injection.

---

## Development & Testing

| Command | Description |
| --- | --- |
| `npm run typecheck` | Run strict TypeScript type-checking (`tsc --noEmit`) |
| `npm run test` | Run the Vitest unit test suite once (`vitest run`) |
| `npm run test:watch` | Run Vitest in watch mode during development |
| `npm run build` | Type-check and build both the popup and content script into `dist/` |

### Manual Testing Page

A static manual test page containing realistic positive and negative examples is included at `public/manual-tests/index.html`:

1. Start the Vite dev server:
   ```bash
   npx vite
   ```
2. Open `http://localhost:5173/manual-tests/index.html` in Chrome (or the port printed by Vite).
3. Click the **Dark Pattern Detector** extension icon and run **Scan Page** to inspect live detections against the labeled cards.

*(Includes 22 expected-positive cards and 28 expected-negative cards across 7 active rules, including Phase 13A regression tests.)*

---

## Project Structure

```text
dark-pattern detector/
├── public/
│   ├── manifest.json              # Chrome Manifest V3 configuration
│   ├── icons/                     # Placeholder PNG icons (16, 48, 128px)
│   └── manual-tests/
│       └── index.html             # Local manual regression test page
├── src/
│   ├── content/
│   │   └── index.ts               # On-demand content script entry (IIFE)
│   ├── engine/
│   │   ├── scanner.ts             # Rule runner with per-rule error isolation
│   │   └── rules/
│   │       ├── index.ts           # Active rule registration (7 rules)
│   │       ├── confirmshaming.ts
│   │       ├── urgency-pressure.ts
│   │       ├── hidden-costs.ts
│   │       ├── preselected-addons.ts
│   │       ├── forced-continuity.ts
│   │       ├── bait-and-switch.ts
│   │       └── hidden-information.ts
│   ├── popup/
│   │   ├── popup.html
│   │   ├── main.tsx
│   │   ├── App.tsx                # Scan trigger, states, and summary UI
│   │   ├── popup.css
│   │   └── components/
│   │       └── FindingCard.tsx    # Individual finding card component
│   ├── shared/
│   │   ├── dom-utils.ts           # Visibility, text, and selector helpers
│   │   ├── messages.ts            # Typed popup <-> content message contract
│   │   └── types.ts               # Finding, DetectionRule, and ScanReport types
│   ├── styles/
│   │   └── tokens.css             # Shared CSS custom properties
│   └── vite-env.d.ts
├── tests/
│   ├── engine/                    # Scanner and rule unit tests (positive/negative/edge)
│   └── shared/
│       └── dom-utils.test.ts
├── package.json
├── tsconfig.json
├── vite.config.ts                 # Popup build + Vitest configuration
└── vite.content.config.ts         # Self-contained IIFE content script build
```

---

## Known Limitations

- **English-language heuristics:** Detection patterns currently match English phrasing only.
- **Single-snapshot scanning:** Each scan inspects the DOM as it exists when you click **Scan Page**; it does not track user clicks, page transitions, or DOM mutations over time.
- **No countdown verification:** Urgency rules cannot determine whether a displayed countdown timer genuinely expires or resets on reload.
- **No cross-page or post-click inspection:** Redirects, hover-only tooltips, and multi-step flows revealed only after navigation cannot be verified automatically.
- **Visibility approximation:** `isElementVisible()` avoids layout-box checks (`getBoundingClientRect()`) for `jsdom` compatibility, so CSS-clipped or off-screen cloned elements may still be scanned.
- **Restricted browser pages:** Chrome prohibits extension script injection on `chrome://`, `chrome-extension://`, `edge://`, `about:`, and Chrome Web Store pages.
- **False positives and false negatives:** Heuristic rules highlight *potentially* manipulative patterns for human judgment and can both over-flag legitimate edge cases and miss subtly phrased patterns.
- **Placeholder icons & test environment:** Icons are placeholders, and automated tests run in `jsdom` rather than headless Chromium.

---

## License

No license has been added to this repository yet. All rights are reserved by the repository owner until a license file is explicitly added.
