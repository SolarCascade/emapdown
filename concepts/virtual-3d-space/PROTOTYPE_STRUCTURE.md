# Prototype Structure

Updated: 2026-03-19

## 1. Purpose

This document defines the first structural skeleton for the one-click 3D preview prototype.

It answers:

- which pages exist
- which services exist
- which data contracts exist
- which files and folders should exist first
- what performance targets matter in prototype

It does not try to define full production architecture.

## 2. Prototype Shape

The prototype should feel like one product with two visible moments:

- map selection
- 3D preview

Everything else should stay behind the scenes.

## 3. User Flow

1. User opens map page.
2. User draws an area or selects a supported demo region.
3. User clicks `Generate Preview`.
4. User sees job progress.
5. User lands in the 3D preview viewer.
6. User flies around, resets camera, and shares the preview link.

## 4. Screens And Routes

### 4.1 Core routes

- `/preview`
- `/preview/job/:jobId`
- `/preview/scene/:sceneId`

### 4.2 Route roles

`/preview`

- map selection page
- area draw interaction
- generate CTA

`/preview/job/:jobId`

- progress and waiting state
- stage messaging
- redirect or launch into viewer when ready

`/preview/scene/:sceneId`

- Cesium-based preview viewer
- scene metadata
- share link entry

## 5. Frontend Modules

### 5.1 Map shell

Responsibilities:

- render 2D base map
- support draw rectangle or polygon
- show selected extent
- validate selection size

### 5.2 Preview job panel

Responsibilities:

- collect generation action
- display status
- display simple timing expectation

### 5.3 Viewer shell

Responsibilities:

- boot `CesiumJS`
- load scene manifest
- load scene assets
- manage loading and error states

### 5.4 Viewer controls

Responsibilities:

- orbit and fly behavior
- reset camera
- preset camera entry
- screenshot or share hooks if added

## 6. Backend Services

### 6.1 Preview job service

Responsibilities:

- create preview jobs
- validate supported area rules
- store job status
- expose job polling endpoint

### 6.2 Scene manifest service

Responsibilities:

- resolve scene id to asset manifest
- expose preview metadata
- return viewer-ready scene contract

### 6.3 Phase 0 resolver

Responsibilities:

- map supported extents to curated scenes
- simulate progress stages
- return prebuilt scene bundle

### 6.4 Phase 1 scene generator

Responsibilities:

- package area inputs
- assemble coarse preview scene
- style the scene
- publish preview manifest

## 7. Data Contracts

### 7.1 `preview_job`

Required fields:

- `jobId`
- `status`
- `stage`
- `selectionExtent`
- `sceneId`
- `previewUrl`
- `createdAt`
- `updatedAt`

### 7.2 `scene_manifest`

Required fields:

- `sceneId`
- `label`
- `assetRoot`
- `terrainAsset`
- `buildingsAsset`
- `roadsAsset`
- `vegetationAsset`
- `environmentPreset`
- `cameraPresets`

### 7.3 `camera_preset`

Required fields:

- `id`
- `label`
- `position`
- `heading`
- `pitch`
- `roll`

### 7.4 `environment_preset`

Required fields:

- `skyMode`
- `fogDensity`
- `lightDirection`
- `shadowMode`
- `toneStyle`

## 8. Suggested Folder Structure

Suggested initial structure:

```text
concepts/virtual-3d-space/
  TECHNICAL_PLAN.md
  COMPETITOR_MAP.md
  PRODUCT_POSITIONING.md
  MVP_ROADMAP.md
  PHASE0_PHASE1_SCOPE.md
  IMPLEMENTATION_CHECKLIST.md
  DEFAULT_DECISIONS.md
  PROTOTYPE_STRUCTURE.md
  prototype/
    frontend/
    backend/
    contracts/
    scenes/
    manifests/
```

## 9. Suggested File Ownership Hints

### 9.1 Frontend

- map page
- job progress page
- viewer page
- shared preview state utilities

### 9.2 Backend

- preview job API
- scene manifest API
- Phase 0 resolver
- Phase 1 coarse generation pipeline

### 9.3 Contracts

- `preview_job.json`
- `scene_manifest.json`
- `camera_preset.json`

### 9.4 Scenes

- curated scene bundles
- camera presets
- thumbnails
- preview metadata

## 10. Runtime Tiers

Use these prototype runtime tiers:

- `lite`: single curated scene, small area, minimal atmosphere
- `balanced`: default prototype tier
- `pro`: optional later tier for denser districts

The prototype should target:

- `balanced`

first.

## 11. Dataset Tiers

Use these early dataset tiers:

- `small`: single block to compact neighborhood
- `medium`: district-scale area

Do not target:

- `large`
- `extreme`

in prototype.

## 12. Performance Targets

Prototype targets:

- first map interaction: immediate
- job creation response: under 1 second
- first preview ready: 60 to 90 seconds for `small`
- viewer first frame after open: under 3 seconds
- steady movement FPS on balanced machine: 30+
- scene reload from cached assets: noticeably faster than first load

## 13. Acceptance Criteria

The prototype is structurally complete when:

- all three routes work
- one valid area can create a preview job
- one preview scene loads in Cesium
- scene manifest contract is stable
- the 3D preview is visually demoable without explanation

## 14. Risks

### 14.1 Frontend risk

- the viewer feels like a GIS tool instead of a product

Mitigation:

- stronger atmosphere, camera, and scene framing

### 14.2 Backend risk

- the job system feels fake in a bad way

Mitigation:

- believable stage names and stable timing behavior

### 14.3 Scene risk

- curated scenes look too uniform

Mitigation:

- choose visually distinct archetypes early

## 15. Fallback Path

If the full route-based flow is too heavy at first:

- start with only `/preview/scene/:sceneId`
- prove the viewer quality first
- add map selection and job flow second

If Cesium integration slows the prototype too much:

- keep the scene manifest contract
- temporarily swap the viewer shell
- do not change the product flow

## 16. Immediate Next Build Artifact

The next most useful artifact after this document is:

- a contract pack

That pack should include:

- `preview_job` example
- `scene_manifest` example
- `camera_preset` example
- one curated scene bundle inventory
