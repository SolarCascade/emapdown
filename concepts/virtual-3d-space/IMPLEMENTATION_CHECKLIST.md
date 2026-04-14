# Implementation Checklist

Updated: 2026-03-18

## 1. Purpose

This checklist translates the current concept documents into a first execution list for:

- `Phase 0`: fake-it demo
- `Phase 1`: real one-click preview

It is meant to support the first build sprint.

## 2. Recommended Default Decisions

To reduce thrash, start with these defaults unless a strong reason appears to change them:

- 2D map selection UI: existing web map approach
- 3D preview runtime: `CesiumJS`
- Phase 0 scene delivery: prebuilt scene bundles
- Phase 1 scene delivery: simple scene bundles first, `3D Tiles` only if needed later
- Phase 0 supported areas: fixed curated regions
- generation priority: building massing before detail

## 3. Workstream Overview

Primary workstreams:

- frontend map and job UX
- 3D viewer
- backend job orchestration
- scene packaging
- Phase 0 demo content
- Phase 1 coarse generation pipeline

## 4. Immediate P0 Decisions

These decisions should be locked first:

- choose `CesiumJS` or another viewer
- choose 3 to 5 demo regions
- decide whether Phase 0 scenes are hand-built or semi-generated
- choose preview time target
- choose first visual style preset

## 5. Frontend Checklist

### 5.1 Map selection flow

- [ ] define the entry route for the preview product
- [ ] add area draw mode for rectangle
- [ ] add optional polygon selection mode
- [ ] show selected area summary
- [ ] add `Generate Preview` button
- [ ] add area too large warning

### 5.2 Job progress flow

- [ ] define preview job states
- [ ] build progress panel or modal
- [ ] show current stage text
- [ ] show estimated wait framing
- [ ] support transition from waiting state to viewer

### 5.3 Viewer launch flow

- [ ] define preview URL format
- [ ] add open-in-viewer transition
- [ ] support reload of existing preview URL
- [ ] add "back to map" action

## 6. Viewer Checklist

### 6.1 Base viewer

- [ ] stand up a minimal `CesiumJS` viewer prototype
- [ ] load a static scene package
- [ ] confirm acceptable frame rate on target machine
- [ ] define camera defaults

### 6.2 Core controls

- [ ] orbit camera behavior
- [ ] fly camera behavior
- [ ] reset view action
- [ ] loading state overlay
- [ ] scene not found state

### 6.3 Visual polish

- [ ] add sky and atmosphere defaults
- [ ] add basic shadow settings
- [ ] add fog or distance haze
- [ ] add first camera animation
- [ ] add optional screenshot action

## 7. Backend Checklist

### 7.1 Preview job service

- [ ] define job object shape
- [ ] implement `create preview job`
- [ ] implement `get preview job`
- [ ] implement job status transitions
- [ ] store job logs and timestamps

### 7.2 Preview manifest service

- [ ] define scene manifest shape
- [ ] implement manifest lookup
- [ ] implement preview URL resolution
- [ ] implement scene metadata response

### 7.3 Phase 0 behavior

- [ ] map selected area to curated scene
- [ ] simulate generation stage timing
- [ ] return ready state with preview manifest

### 7.4 Phase 1 behavior

- [ ] create real pipeline stage model
- [ ] support intermediate artifacts
- [ ] support retry from failed stage

## 8. Scene Packaging Checklist

### 8.1 Scene bundle contract

- [ ] define scene manifest fields
- [ ] define asset folder structure
- [ ] define camera preset format
- [ ] define environment preset format

### 8.2 Phase 0 packaging

- [ ] prepare one static scene bundle
- [ ] validate browser loading
- [ ] package remaining curated scenes

### 8.3 Phase 1 packaging

- [ ] define coarse geometry output format
- [ ] define material assignment rules
- [ ] write preview scene bundle assembler

## 9. Phase 0 Demo Content Checklist

### 9.1 Demo region planning

- [ ] choose 3 to 5 region archetypes
- [ ] capture source imagery for each
- [ ] define desired visual mood for each

### 9.2 Demo scene creation

- [ ] create urban block preview scene
- [ ] create suburban district preview scene
- [ ] create waterfront or park scene
- [ ] create thumbnails for each scene
- [ ] create default camera path for each scene

### 9.3 Demo validation

- [ ] confirm each scene feels distinct
- [ ] confirm each scene loads smoothly
- [ ] confirm first impression is strong without explanation

## 10. Phase 1 Generation Checklist

### 10.1 Input packaging

- [ ] define supported imagery input source
- [ ] implement bbox-based imagery fetch
- [ ] implement optional OSM roads fetch
- [ ] implement optional water fetch
- [ ] implement optional DEM fetch
- [ ] normalize all inputs to one internal extent

### 10.2 Semantic extraction

- [ ] choose first-pass method for building mask extraction
- [ ] choose first-pass method for road extraction
- [ ] choose first-pass method for vegetation extraction
- [ ] choose first-pass method for water extraction
- [ ] define confidence output per layer

### 10.3 Coarse geometry generation

- [ ] generate terrain surface
- [ ] extrude building massing
- [ ] generate road surfaces
- [ ] place vegetation clusters
- [ ] insert water surfaces

### 10.4 Scene styling

- [ ] define 1 to 2 style presets
- [ ] assign base materials
- [ ] assign sky, haze, and lighting defaults
- [ ] generate preview camera presets

### 10.5 Preview publishing

- [ ] assemble generated scene bundle
- [ ] publish preview asset path
- [ ] publish scene manifest
- [ ] connect completed job to viewer URL

## 11. Data Contract Checklist

### 11.1 Job contract

- [ ] job id
- [ ] selected extent
- [ ] status
- [ ] stage
- [ ] created at
- [ ] updated at
- [ ] preview URL

### 11.2 Scene manifest contract

- [ ] scene id
- [ ] asset root
- [ ] terrain asset
- [ ] buildings asset
- [ ] roads asset
- [ ] vegetation asset
- [ ] environment preset
- [ ] camera presets

## 12. Quality Checklist

Use these checks before calling any preview demo-ready:

- [ ] area shape is recognizable
- [ ] building distribution looks plausible
- [ ] roads align with visible structure
- [ ] scene has enough depth and atmosphere
- [ ] camera movement feels smooth
- [ ] first frame looks good in screenshots

## 13. Performance Checklist

- [ ] first viewer frame under target budget
- [ ] no obvious stutter during initial camera move
- [ ] scene bundle size recorded
- [ ] loading state visible during wait
- [ ] repeated load works from cached assets if available

## 14. Risks To Watch While Building

- [ ] viewer stack becomes too heavy too early
- [ ] Phase 0 scenes look too similar
- [ ] Phase 1 output looks flat or toy-like
- [ ] generation takes too long for preview product
- [ ] team drifts toward accuracy work instead of cool-preview work

## 15. Recommended First Sprint

If only one short sprint is available, prioritize:

- [ ] stand up 3D viewer with one static scene
- [ ] add map selection UI
- [ ] add fake preview job flow
- [ ] connect one area to one scene
- [ ] add one strong camera animation
- [ ] test demo from start to finish

That is enough to validate the core product feeling.

## 16. Recommended Second Sprint

- [ ] expand to 3 to 5 curated scenes
- [ ] improve progress UX
- [ ] improve visual atmosphere
- [ ] define real job and scene manifests
- [ ] start real input packaging for one supported area type

## 17. Exit Criteria

### 17.1 Phase 0 exit

- [ ] at least 3 demo regions work
- [ ] viewer feels impressive without explanation
- [ ] preview flow is stable enough for repeated demos

### 17.2 Phase 1 exit

- [ ] arbitrary supported area can generate a coarse preview
- [ ] output is recognizable and smooth
- [ ] end-to-end preview feels fast enough to keep the magic

## 18. Next Artifact

After this checklist, the next most useful artifact is:

- a lightweight system contract file covering `preview_job`, `scene_manifest`, and `camera_preset`

That file can become the bridge from planning into real code.
