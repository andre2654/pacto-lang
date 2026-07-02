# Social preview image — copy & spec

> **How to use this file (André):**
> This is the text and layout for the GitHub social preview image — the card
> shown when the repo link lands on X/Twitter, LinkedIn, Slack, WhatsApp.
> Build the image (Figma, Canva, or an honest screenshot composition), then
> upload it at `github.com/andre2654/pacto-lang` → Settings → General →
> Social preview.
> Once the image exists, one blocked idea unblocks: the `og:`/`twitter:` meta
> tags for `site/index.html` (see BACKLOG.md → Ideas).

## Spec

- Canvas: **1280 × 640 px** (2:1, GitHub's recommended size; minimum 640 × 320).
- Keep every word inside a ~1120 × 560 centered safe area — platforms crop
  edges and round corners.
- Design for the small case first: in a timeline the card renders ~500 px
  wide. The big line must carry the whole message alone; everything else is
  a bonus for people who look twice.
- Aesthetic: match the landing page (`site/index.html`) — near-black
  background, monospace for anything terminal, one red/amber accent reserved
  for the error line. No gradients, no rocket emoji, no glow.

## Recommended composition (3 elements, top to bottom)

**1. The hook (big, the only mandatory element):**

> You don't trust the AI. You trust the gate.

Optional treatment, mirroring the landing page hero: strike through "the AI"
and leave "the gate" intact — the strikethrough reads even at thumbnail size.

**2. The proof (monospace terminal line, exactly this, accent color on the arrow):**

> 2. validate against the menu  ✗  ← THE ERROR IS HERE

**3. The action (small, bottom, monospace):**

> pacto — an executable spec language for AI-generated code · `npx pacto-lang demo`

## Alternate hooks (if the recommended one fights the layout)

- `Approve the contract, not the AI's code.`
- `AI writes the code. A deterministic gate decides if it lied.`

## If it feels crowded

Drop element 2 (the terminal line) before shrinking the hook. A readable
two-element card beats a cramped three-element one. Never drop the
`npx pacto-lang demo` command — it is the whole adoption path in 20
characters.
