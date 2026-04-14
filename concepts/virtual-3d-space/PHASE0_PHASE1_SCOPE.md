# Phase 0 And Phase 1 Scope

Updated: 2026-03-18

## 1. Purpose

This document converts the MVP roadmap into an execution-oriented scope for:

- `Phase 0`: fake-it demo
- `Phase 1`: true one-click preview

It is intentionally narrow.
It exists to protect the product from becoming a full 3D reconstruction system too early.

## 2. Core Build Rule

The first implementation must optimize for:

- shortest path to a cool preview
- lowest complexity that still feels magical
- reliable demo behavior

If a feature does not improve the first preview experience, it should be deferred.

## 3. Phase Split

### 3.1 Phase 0

Goal:

- prove the interaction and visual promise using controlled demo areas

Key idea:

- the user experience is real
- the generation backend is partly mocked or precomputed

### 3.2 Phase 1

Goal:

- allow arbitrary supported areas to flow through a real automatic preview pipeline

Key idea:

- the one-click promise becomes operational
- quality can still be coarse as long as it is visually strong

## 4. Phase 0 Scope

### 4.1 User promise

The user can:

- open a map
- choose or draw a supported demo area
- click `Generate Preview`
- see progress
- open a cool 3D preview

### 4.2 What is real in Phase 0

- map UI
- area selection UX
- job creation flow
- progress states
- browser 3D viewer
- shareable preview links

### 4.3 What may be mocked in Phase 0

- generation jobs can resolve to prebuilt scene packages
- building heights can come from canned presets
- roads and vegetation can be precomputed
- atmosphere presets can be static

### 4.4 Recommended Phase 0 areas

Pick 3 to 5 curated areas:

- dense urban block
- suburban district
- waterfront district
- green campus or park-adjacent area

Reason:

- each area demonstrates different visual strengths
- reduces the risk of the product looking repetitive

## 5. Phase 0 Frontend Scope

### 5.1 Required screens

- landing or main map screen
- preview generation modal or side panel
- progress state screen
- 3D viewer screen

### 5.2 Main map screen requirements

- 2D base map
- draw rectangle or polygon
- highlight supported demo regions
- `Generate Preview` CTA

### 5.3 Progress state requirements

- status text
- simple stage indicator
- thumbnail or loading animation
- estimated wait framing

### 5.4 Viewer requirements

- orbit camera
- fly camera
- reset view
- scene loading indicator
- visual preset toggle if available
- share link action

### 5.5 Optional viewer polish

- cinematic entry camera
- automatic first fly-through
- screenshot button

## 6. Phase 0 Backend Scope

### 6.1 Minimal services

- `preview-job-service`
- `scene-manifest-service`
- `preview-link-service`

### 6.2 Phase 0 job behavior

The backend may:

- map selected area to nearest curated region
- return a prebuilt scene manifest
- simulate job stages for UX validation

### 6.3 Minimal job stages

- `submitted`
- `validating-area`
- `packing-scene`
- `preparing-preview`
- `ready`

These are enough for the user to feel a real generation process.

## 7. Phase 0 Data Scope

### 7.1 Needed assets

- curated scene packages
- preview thumbnails
- simple metadata manifest
- camera presets

### 7.2 Minimal scene package contents

- terrain mesh or ground plane
- building block geometry
- roads
- trees or vegetation instances
- water plane where relevant
- sky and environment settings

## 8. Phase 0 Acceptance Criteria

Phase 0 is complete when:

- a user can draw or choose a demo area
- a believable preview job runs
- a 3D scene opens smoothly
- the scene feels visually impressive enough for demos
- the experience is stable across repeated runs

## 9. Phase 1 Scope

### 9.1 User promise

The user can:

- draw a supported arbitrary area
- submit a real preview job
- receive an automatically generated preview scene

### 9.2 What becomes real in Phase 1

- imagery packaging
- helper data fetch
- semantic extraction
- terrain and building mass generation
- road generation
- vegetation placement
- scene assembly

### 9.3 What can still remain simplified

- exact height inference
- facade realism
- hidden-side detail
- export quality
- city-scale optimization

## 10. Phase 1 Pipeline Scope

### Stage A. Area validation

Responsibilities:

- check bbox size
- check supported region rules
- assign job id

### Stage B. Input packaging

Responsibilities:

- fetch imagery
- fetch optional OSM roads and water
- fetch optional DEM if available
- normalize data to internal scene extent

### Stage C. Semantic extraction

Responsibilities:

- detect building regions
- detect roads
- detect vegetation
- detect water

### Stage D. Coarse structure generation

Responsibilities:

- build terrain surface
- extrude building blocks
- create road surfaces
- place vegetation clusters

### Stage E. Scene styling

Responsibilities:

- assign materials
- assign sky and fog
- set lighting and shadow parameters
- generate camera presets

### Stage F. Preview packaging

Responsibilities:

- build viewer scene manifest
- write scene bundle
- publish preview URL

## 11. Phase 1 Frontend Scope

### 11.1 Keep the same screens

Do not expand the frontend too much.
Reuse the Phase 0 UX shape:

- map select
- generate
- wait
- preview

### 11.2 Add only essential controls

- area too large warning
- visual preset chooser
- preview metadata summary

Avoid:

- editing tools
- GIS layer panels
- too many expert settings

## 12. Phase 1 Backend Scope

### 12.1 Required services

- `preview-job-service`
- `input-packaging-service`
- `scene-generation-service`
- `scene-publish-service`
- `preview-link-service`

### 12.2 Required storage buckets or folders

- `jobs/`
- `inputs/`
- `intermediate/`
- `scene-bundles/`
- `previews/`

### 12.3 Job retry policy

Must support:

- retry from failed stage
- partial reuse of inputs
- job logs per stage

## 13. Scene Quality Floor

For Phase 1, the preview is acceptable if:

- the area shape is recognizable
- building distribution looks plausible
- roads align coherently with blocks
- green areas are visible
- the scene looks good from medium altitude camera angles

It is acceptable if:

- some heights are approximate
- facades are generic
- close-up inspection reveals simplifications

## 14. Supported Area Rules

Recommended first limits:

- neighborhood to district scale only
- mostly urban or suburban areas
- avoid mountainous terrain first
- avoid extremely dense downtown cores first

Reason:

- keeps generation stable
- keeps visual output coherent
- reduces performance surprises

## 15. What Is Explicitly Deferred

- engineering measurement tools
- editing and manual correction tools
- high-detail downloads
- public API platform
- city-scale processing
- detailed asset marketplace
- true facade synthesis
- interior spaces

## 16. Suggested Internal Deliverables

### 16.1 Deliverables for Phase 0

- demo scene set
- preview viewer
- map selection UI
- fake generation state machine
- shareable links

### 16.2 Deliverables for Phase 1

- real input fetch pipeline
- scene generation stages
- real scene bundle writer
- real preview publishing flow
- basic observability for jobs

## 17. Recommended Build Sequence

1. Build the viewer first.
2. Build the map-to-preview UX second.
3. Build Phase 0 fake job flow third.
4. Populate curated demo scenes fourth.
5. Replace fake scene resolution with real packaging pipeline.
6. Replace canned outputs with real generated coarse scenes.

This order protects morale and gives visible progress early.

## 18. Decision Checklist Before Coding

The team should lock these decisions before implementation:

- chosen web viewer stack
- chosen scene packaging format
- whether Phase 0 uses fixed scenes or semi-generated scenes
- first 3 to 5 demo regions
- preview time budget target

## 19. Immediate Next Artifact

After this scope, the most useful next document is:

- a concrete implementation checklist with tasks grouped by frontend, backend, scene generation, and viewer

That checklist should be detailed enough to become the first build sprint.
