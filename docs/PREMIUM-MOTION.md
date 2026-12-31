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

## Implementation and verification

- App.tsx, Motion.tsx, Network.tsx, motion.css, styles.css and rhythm.ts cover navigation, page entry, word reveals, return to top, scroll progress and 3D. The network uses two additional points draws for moving signals and ambient particles, without postprocessing. The small-screen and reduced-motion fallback uses the existing blueprint.
- Public.tsx, Engineering.tsx, Presentation.tsx and presentation.css share CMS-driven service cards and add company timeline progress, staggered projects and image framing. The portfolio uses a supplied screenshot inside its mask. It leaves room for hover zoom and vertical parallax.
- Internships.tsx, Portal.tsx, Academy.tsx and ui.tsx cover opportunity cards, busy and feedback states, attendance, lesson progress and loading. The meters use recorded values and omit empty denominators.
- AIWorkforce.tsx, TaskMap.tsx and taskMap.css show the current task page grouped by assigned agent and status at last refresh. Select an agent to isolate its counts. Only RUNNING records animate. There is no evidence of direct inter-agent messaging in this feed, so the lines do not imply it.

Run the existing client and server builds and server tests as described in EXPERIENCE.md. After the client build, run node experience.test.cjs and node motion.test.cjs from client with the Playwright setup in that document. Set SHOTS to an existing output directory for PNGs. Tests intercept APIs locally. Service text comes from the checked-in seed. The portfolio and workforce test data exercise layout and status logic only.

Validation on Node 22 passed both builds, Prisma validation and generation, all 54 backend tests and both Chrome suites. Coverage included the launch gate, role checks, application and assignment rules, Academy payment and private lesson cases, three navigation cycles, an active canvas image comparison, keyboard focus, image bounds and overflow at 320, 390, 768 and 1440 CSS pixels. No unexpected console errors were reported. A headless sample recorded 67 browser animation callbacks in 1.1 seconds. This is not a GPU benchmark. The visible 3D scene requests frames at 30 Hz. Vite still warns about the main and lazy 3D chunks, approximately 539 and 829 kB minified. Verify real devices, production content, worker events and live payment infrastructure in isolated staging before release.
