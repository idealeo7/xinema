---
name: apple-design
description: "Build, redesign, or audit Web (HTML/CSS/Tailwind/React) and Native (SwiftUI) interfaces using Apple's official Human Interface Guidelines, Liquid Glass material hierarchy, SF Pro optical typography, semantic light/dark color tokens, and concentric layout geometry. Use whenever generating or reviewing UI so output hits Apple-grade craft automatically."
---

# Apple Design System (HIG + Liquid Glass + Web/SwiftUI Craft)

Follow every numerical rule below verbatim. Do not approximate values (`0.96` is not `0.95`, `17px` body is not `16px`, `8px` glass blur is not `32px`).

## 0. Pre-Build Architecture Check
Before writing UI code:
1.Ground the interface in **Purpose, Clarity, Deference, and Depth** (content is the hero; chrome floats lightly and stays out of the way).
2.Define your token system first (surface ramp, single primary accent, type roles, spacing rhythm, and one signature visual element).
3.Self-critique your plan against generic AI templates (purple/neon gradients, glass cards everywhere, cramped bento grids, uniform drop shadows) and strip every decorative element that does not serve hierarchy.

## 1. Liquid Glass & Material Hierarchy (WWDC25 / iOS 26 & iOS 27)

### Hard Layer Rules
-**NEVER put Liquid Glass in the content layer.** Liquid Glass belongs strictly on the floating navigation and control layer (floating navbars, tab bars, toolbars, sidebars, media controls, sheets, and transient active controls like sliders/toggles). Content cards, list rows, and page backgrounds use solid or standard elevated surfaces.
-**NEVER stack glass on top of glass.** Adjacent glass controls must share a single unified container (`GlassEffectContainer` in SwiftUI; one shared floating pill bar on web) so they sample the background once.
-**Two variants only:**
  -`regular`: Default for navbars, toolbars, and text-heavy controls.
  -`clear`: Only over visually rich photography or video. Add a subtle dimming scrim (~35% dark opacity) behind text if contrast drops below `4.5:1`.
-**Never fake 2020 frosted glassmorphism:** Avoid muddy `24-60px` blur with thick milky `rgba(255,255,255,0.3)` fills and zero rim light. True Liquid Glass uses low blur (`6-12px` web), high saturation (`160-180%`), and crisp multi-layer `inset` specular rim highlights.
-**Backdrop Root Trap (Web):** NEVER place a `backdrop-filter` element inside a parent that has `opacity < 1`, `filter`, `mask`, `clip-path`, `mix-blend-mode`, or its own `backdrop-filter`. That creates a new Backdrop Root and breaks the blur into an empty tint.
-**Never use `-apple-visual-effect` on web** (private WebKit property). Do not feature-gate SVG `backdrop-filter: url(#...)` with `@supports` (it returns false-positive `true` in Safari and Firefox where SVG backdrop filters fail silently).

### Production 3-Tier Web Liquid Glass Recipe (Floating Chrome Only)
```css
/* Tier 0: Solid readable baseline */
.apple-glass {
  background: rgb(28 28 32 / 0.94);
  border: 0.5px solid rgb(255 255 255 / 0.14);
  border-radius: 9999px;
}

/* Tier 1: Cross-browser Liquid Glass (low blur + high saturate + specular rim) */
@supports (backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px)) {
  .apple-glass {
    background: rgb(255 255 255 / 0.62);
    -webkit-backdrop-filter: blur(10px) saturate(180%);
    backdrop-filter: blur(10px) saturate(180%);
    border: 0.5px solid rgb(255 255 255 / 0.55);
    box-shadow:
      inset 0 1px 0 rgb(255 255 255 / 0.65),
      inset 0 0 0 0.5px rgb(255 255 255 / 0.25),
      0 8px 24px rgb(0 0 0 / 0.08);
  }

  @media (prefers-color-scheme: dark) {
    .apple-glass {
      background: rgb(28 28 30 / 0.62);
      border: 0.5px solid rgb(255 255 255 / 0.16);
      box-shadow:
        inset 0 1px 0 rgb(255 255 255 / 0.28),
        inset 0 0 0 0.5px rgb(255 255 255 / 0.10),
        0 10px 28px rgb(0 0 0 / 0.35);
    }
  }
}

/* Accessibility overrides always win (include prefers-contrast for Safari) */
@media (prefers-reduced-transparency: reduce), (prefers-contrast: more) {
  .apple-glass {
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
    background: var(--surface-elevated);
    border: 1px solid var(--border-strong);
  }
}
}
```
