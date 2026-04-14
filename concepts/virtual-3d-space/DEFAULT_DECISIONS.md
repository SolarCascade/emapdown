# Default Decisions

Updated: 2026-03-18

## 1. Purpose

This document locks the first default decisions for the one-click 3D preview concept.

These defaults are chosen for:

- fastest path to a working prototype
- strongest demo value
- lowest decision churn

They are not permanent architecture commitments.
They are starting defaults.

## 2. Decision Summary

The first defaults are:

1. use `CesiumJS` as the preview runtime
2. use fixed prebuilt scenes for `Phase 0`
3. start with 4 curated demo region archetypes
4. target `60 to 90 seconds` for first preview on small areas

## 3. Decision 1: Preview Runtime

### Chosen default

Use:

- `CesiumJS`

### Why this is the default

- native fit for map-based 3D experiences
- strong camera controls for fly and orbit experiences
- strong handling of terrain, geospatial extents, and large scenes
- easier mental bridge from current map product direction
- future-friendly if we later adopt chunked geospatial streaming

### Why not start with a custom `Three.js` stack

- more freedom, but more setup burden
- more low-level camera and geospatial work
- slower path to a believable map-to-3D demo

### Why not over-commit to `3D Tiles` on day one

- the MVP needs preview magic before it needs full-scale tiling sophistication
- simple scene bundles are enough at first

### Fallback path

If `CesiumJS` feels too heavy or too map-like for the final visual style:

- keep `CesiumJS` for prototype and early MVP
- revisit `Three.js` only after the one-click preview loop is proven

## 4. Decision 2: Phase 0 Generation Style

### Chosen default

Use:

- fully fixed, prebuilt demo scenes

The user experience should look real, but the backend generation in Phase 0 should resolve to curated scenes.

### Why this is the default

- shortest route to a strong demo
- allows visual quality to be controlled
- avoids early failure from weak automatic generation
- lets us test the product story before building the full pipeline

### Why not start with semi-generated scenes

- it sounds attractive, but often creates weak-looking outputs too early
- debugging visual quality and automation at the same time slows learning

### Required Phase 0 honesty

Internally, treat Phase 0 as:

- UX proof
- viewer proof
- storytelling proof

Do not mistake it for pipeline proof.

## 5. Decision 3: Demo Regions

### Chosen default

Start with 4 demo region archetypes:

1. dense urban block
2. suburban district
3. waterfront district
4. green campus or park-edge district

### Why these four

- dense urban block shows skyline and massing
- suburban district shows roads, spacing, and neighborhood feel
- waterfront district adds reflections, water planes, and atmosphere
- green campus or park-edge district adds trees, open space, and contrast

### What not to include first

- mountainous areas
- very dense mega-city downtown cores
- industrial ports with extreme geometry complexity
- giant citywide extents

### Area size default

For the first demo regions:

- neighborhood to district scale only

That keeps loading fast and scenes visually coherent.

## 6. Decision 4: Preview Time Budget

### Chosen default

Target:

- `60 to 90 seconds` for first preview on small areas

### Why this is the default

- short enough to still feel magical
- long enough to allow a believable generation flow
- realistic for an early prototype with some preprocessing

### Budget framing

Recommended expectation ladder:

- under 15 seconds: excellent but not required for v1
- 60 to 90 seconds: good target for MVP
- over 2 minutes: acceptable only in internal prototype, not ideal for user-facing demo

### UX implication

The progress experience must make the wait feel intentional.
The product should show:

- stage text
- motion or preview thumbnail
- a clear "preparing your 3D preview" message

## 7. Combined Prototype Stack

The resulting starting stack is:

- map selection on existing web map foundation
- `CesiumJS` preview viewer
- fixed curated demo scenes in `Phase 0`
- 4 scene archetypes
- 60 to 90 second preview target framing

This is the fastest credible route to:

- "draw area"
- "click generate"
- "wait a bit"
- "wow, there is a 3D world"

## 8. What These Defaults Unlock

With these defaults, the team can immediately:

- build the viewer without waiting for the generator
- design the preview UX without arguing about formats
- create a compelling demo reel early
- validate user reaction before investing in deeper automation

## 9. Risks Of These Defaults

### 9.1 Risk

Phase 0 may look better than early Phase 1 outputs.

Response:

- expected and acceptable
- Phase 0 sells the experience
- Phase 1 proves the system

### 9.2 Risk

Users may assume all selected areas work equally well.

Response:

- clearly label demo-ready supported regions in Phase 0

### 9.3 Risk

`CesiumJS` visual style may feel too GIS-like.

Response:

- control this with atmosphere, camera, material, and scene styling
- do not judge the viewer too early based on default Cesium appearance

## 10. Decisions To Revisit Later

Do not revisit these immediately.
Only reopen them after the first prototype loop works.

Later revisit candidates:

- `CesiumJS` vs `Three.js`
- prebuilt scene bundles vs chunked tiles
- fixed scenes vs semi-generated Phase 0
- area size expansion
- preview time target tightening

## 11. Immediate Next Step

Now that these defaults are locked, the next best artifact is:

- a prototype structure document

That document should define:

- which pages exist
- which services exist
- which data files exist
- which scene assets are needed first
