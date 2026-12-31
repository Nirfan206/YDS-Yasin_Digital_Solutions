# Premium motion system

## Initial audit and implementation plan

Baseline 7796179 includes PR #12. Preserve the existing ExperienceProvider, launch clock, celebration, public route gate and single protected /admin dashboard. Keep backend contracts and payment actions outside presentation code.

React 18 and Vite already ship Motion 11, GSAP with ScrollTrigger and useGSAP, Anime.js, Animate.css, Three.js and Fiber 8. App owns navigation, route entry and lazy workspace boundaries. Motion.tsx already contains in-view reveals, masks, pointer effects, diagram scopes, counters and a WebGL fallback. The initial audit found a line-only hero entrance, static wires, an interval still waking offscreen, media listeners per reveal, a display toggle preventing menu exit transitions, repeated service markup and simultaneous project entries. The internship catalogue used static cards and lesson progress used a generic CSS scale. AI statuses were available in lists, without a view of task distribution.

1. Consolidate timing and motion preferences. Refine headline rhythm, network movement and keyboard navigation. Keep the smaller-screen blueprint.
2. Reuse presentation components for services and projects. Coordinate story sections, course and internship entrances and data-based progress.
3. Map returned AI tasks to their agents and statuses. Validate builds, browser behavior, fallback rendering and route cleanup.

Reference study used the public rendered pages of [BDSN](https://www.bdsn.club/), [Dropbox Brand](https://brand.dropbox.com/) and [Eszter Bial](https://eszterbial.com/). The design draws on editorial scale, movement aligned with grid geometry and contrasts between type and illustration. All YDS content and geometry remain local.

## Motion contract

rhythm.ts holds the 260 ms page entry, 540 ms reveals, 760 ms headline, 65 ms stagger, 10% visibility threshold, lift, tilt and parallax values. CSS handles focus, pointer depth and menu visibility. GSAP controls words and scroll sequences. Anime.js scopes diagrams. Motion provides springs, viewport tracking and reactive values. The desktop scene uses a single demand-rendered canvas. The scheduler stops when hidden or outside the viewport. Reduced motion disables decorative movement and the WebGL scene. No new runtime dependencies.
