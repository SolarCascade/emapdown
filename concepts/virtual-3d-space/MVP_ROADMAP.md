# MVP Roadmap

Updated: 2026-03-18

## 1. MVP Goal

The first version succeeds if a user can:

- select an area on a 2D map
- click one button
- get a cool, navigable 3D preview in minutes

This MVP is about:

- speed
- visual impact
- simplicity
- demo value

This MVP is not about:

- survey accuracy
- exact reconstruction
- engineering delivery
- street-level realism

## 2. MVP Product Definition

Working product definition:

"A one-click preview generator that turns a selected map area into a cool virtual 3D scene."

## 3. Success Criteria

### 3.1 User-facing success

The MVP is successful if a new user can:

- draw a box or polygon
- click `Generate Preview`
- wait only a short time
- open a 3D scene that feels impressive immediately

### 3.2 Experience success

The preview should feel:

- fast
- visual
- smooth
- shareable

### 3.3 Product success

The MVP should be good enough for:

- demos
- investor storytelling
- internal validation
- landing page visuals
- first user interviews

## 4. Core MVP Promise

"Select a place and preview it as a virtual 3D world in minutes."

## 5. What The MVP Must Include

### 5.1 Input

- area selection on a map
- source imagery choice or default source
- generate button

### 5.2 Processing

- fetch area imagery
- fetch optional helper data
- infer terrain and coarse object layers
- generate synthetic 3D scene

### 5.3 Output

- browser-based 3D preview
- orbit or fly camera
- basic lighting and atmosphere
- preview share link

## 6. What The MVP Should Generate

The preview scene should include:

- ground or terrain surface
- building massing
- roads
- water if present
- trees or vegetation clusters
- sky, fog, shadows, and atmosphere

This is the minimum scene recipe for "cool enough".

## 7. What The MVP Should Not Try To Do

- exact building heights everywhere
- accurate facades
- hidden-side reconstruction
- interior generation
- city-scale full-resolution generation
- editable GIS-grade models
- precise measurement tools
- highly detailed downloads

## 8. Best Technical Shape For MVP

### 8.1 Input side

Use:

- 2D imagery as primary input
- optional OSM roads and water
- optional DEM for terrain support

### 8.2 Generation side

Use:

- semantic extraction for buildings, roads, vegetation, and water
- procedural geometry for buildings and roads
- simple terrain generation
- lightweight style or texture presets

Avoid in MVP:

- heavy generative facade pipelines
- expensive patch-level scene hallucination
- large model cascades that slow preview too much

### 8.3 Output side

Use:

- a browser-viewable 3D scene
- chunked loading only if needed
- simple export of preview metadata

## 9. Viewer Requirements

The viewer only needs:

- smooth camera orbit
- fly mode
- scene loading state
- reset view
- daytime lighting
- a few atmosphere presets

Optional but valuable:

- before and after split view
- auto cinematic camera path
- screenshot export

## 10. Visual Priorities

The MVP should optimize for:

- recognizable district shape
- satisfying building skyline
- nice lighting
- smooth movement
- strong first frame

The MVP should not optimize first for:

- facade realism
- close-up inspection quality
- tiny asset detail

## 11. Quality Strategy

### 11.1 The right kind of quality

For MVP, quality means:

- plausible city form
- strong silhouette
- coherent roads and blocks
- good depth feeling
- consistent visual style

### 11.2 The wrong kind of quality target

Do not make these the MVP bar:

- metric correctness
- exact roof forms
- object-by-object truth
- street-level authenticity

## 12. Performance Targets

Recommended targets for first preview:

- job submission response: immediate
- preview ready for small area: 30 to 120 seconds
- viewer first frame after open: under 3 seconds
- stable interaction FPS: 30+ on balanced hardware

Recommended area target:

- first version focuses on neighborhood to district scale

## 13. Area Scope

Start with:

- small urban block
- medium district
- suburban zone with roads and buildings

Do not start with:

- entire cities
- dense mega-city cores
- mountainous large-area terrain

## 14. MVP Feature List

### 14.1 Must-have

- draw area
- submit preview job
- progress state
- generate terrain and buildings
- browser 3D preview
- basic style and atmosphere
- shareable preview URL

### 14.2 Nice-to-have

- choose visual preset
- cinematic opening camera
- screenshot capture
- simple scene metadata panel

### 14.3 Later

- download assets
- public scene API
- better height inference
- richer vegetation
- closer inspection mode

## 15. Recommended Build Order

### Phase 0. Fake-it demo

Goal:

- prove UX with fixed demo areas

Deliver:

- hardcoded or cached sample regions
- fast preview viewer
- one or two visual presets

Reason:

- validates the product story before full automation exists

### Phase 1. True one-click preview

Goal:

- selected area goes through automatic pipeline

Deliver:

- map selection
- job creation
- imagery packaging
- scene generation
- preview viewer

### Phase 2. Visual uplift

Goal:

- make outputs noticeably cooler

Deliver:

- better skyline shaping
- better tree placement
- water surfaces
- atmosphere controls
- camera polish

## 16. The Fastest Path To "Cool"

If forced to prioritize only a few things, prioritize:

- building massing
- terrain and ground plane
- roads
- trees
- shadows
- fog and sky
- smooth camera

These create perceived quality much faster than exact geometry.

## 17. Risks To Watch In MVP

### 17.1 UX risk

- generation may feel too slow
- users may expect realism instead of preview quality

### 17.2 Technical risk

- automatic height inference may look weird
- some areas may generate flat or boring scenes
- scene density may hurt browser performance

### 17.3 Positioning risk

- users may misunderstand preview output as truth-grade data

## 18. MVP Guardrails

Always choose:

- fast over perfect
- coherent over detailed
- impressive over exact
- reliable preview over ambitious realism

## 19. Acceptance Criteria

The MVP is ready when:

- a user can select a small or medium area
- the system generates a recognizable 3D district preview
- the result loads in browser and feels smooth
- the scene is visually strong enough to demo without apology

## 20. One-Sentence Internal Rule

"If a feature does not make the first preview feel cooler or faster, it probably should not be in MVP."

## 21. Recommended Next Step

After this roadmap, the next most useful document is:

- a feature-by-feature implementation scope for Phase 0 and Phase 1

That document should define:

- frontend screens
- backend jobs
- scene generation stages
- viewer behavior
- what is mocked versus real
