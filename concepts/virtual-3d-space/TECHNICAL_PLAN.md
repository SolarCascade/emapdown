# Virtual 3D Space Technical Plan

## 1. Goal

Build a new, isolated concept track for:

- user draws or selects an area on a 2D map
- system ingests 2D imagery and optional public GIS context
- system generates a navigable virtual 3D space in one click
- system publishes streamable scene tiles plus downloadable assets

This is not a survey-grade reconstruction pipeline.
It is an AI-assisted scene synthesis pipeline that aims for plausible, immersive 3D space generation from 2D imagery.

## 2. Product Definition

### 2.1 Core promise

"Select an area, click generate, get a virtual 3D world."

### 2.2 What it is

- a map-to-virtual-space generator
- an automated semantic extraction and 3D synthesis pipeline
- a scene publishing platform with web streaming and open download endpoints

### 2.3 What it is not

- not a cadastral or surveying product
- not a guaranteed true-to-life geometric reconstruction from single-view imagery
- not a replacement for photogrammetry when metric accuracy is required

## 3. User Flow

1. User frames a polygon or bbox on a 2D map.
2. User chooses generation mode, style, and quality tier.
3. Backend creates a generation job.
4. System fetches imagery and optional side data.
5. System infers terrain, buildings, roads, vegetation, and scene depth.
6. System synthesizes 3D geometry, textures, and chunked scene assets.
7. System publishes a web scene plus downloadable packages and APIs.

## 4. Technical Positioning

The pipeline should be designed as "structured scene synthesis" rather than "pure generative magic".

Preferred generation stack:

- deterministic geographic skeleton
- learned semantic understanding
- learned depth and height priors
- rule-based scene assembly
- generative refinement for hidden or weakly observed details

This hybrid approach is much safer than relying only on a text-to-3D or image-to-3D model.

## 5. Architecture Overview

```mermaid
flowchart LR
    A["2D Area Selection"] --> B["Job Service"]
    B --> C["Imagery Fetch"]
    B --> D["Side Data Fetch"]
    C --> E["Normalization"]
    D --> E
    E --> F["Semantic Extraction"]
    E --> G["Depth / Height Estimation"]
    F --> H["Scene Graph Builder"]
    G --> H
    H --> I["Geometry Synthesis"]
    I --> J["Texture / Detail Generation"]
    J --> K["LOD + Chunk Builder"]
    K --> L["3D Tile / Asset Publisher"]
    L --> M["Viewer API"]
    L --> N["Open Download API"]
```

## 6. Module Boundaries

### 6.1 Frontend orchestration

Responsibilities:

- area selection
- job submission
- progress display
- preview launch
- asset download entry points

Likely future UI ownership:

- independent from current `emapdown` download workflow
- can later share auth, billing, and task history if needed

### 6.2 Job service

Responsibilities:

- create generation tasks
- validate source, quota, and bbox limits
- dispatch pipeline steps
- track status and retries

### 6.3 Data acquisition

Responsibilities:

- fetch base imagery for selected area
- fetch optional DEM, footprint, road, landcover, and water vectors
- create a normalized scene package

Notes:

- licensing checks must happen here
- source lineage must be preserved for every job

### 6.4 Semantic extraction

Responsibilities:

- segment building, road, vegetation, water, bare land
- detect blocks and footprint candidates
- infer road centerlines and widths
- classify roof archetypes and block density

### 6.5 Depth and height estimation

Responsibilities:

- monocular depth estimation from imagery
- shadow and contextual height cues
- height priors from urban morphology
- optional use of public elevation data

### 6.6 Scene graph builder

Responsibilities:

- create canonical scene graph for terrain, buildings, vegetation, water, props
- resolve overlaps and topology issues
- assign confidence levels per region

This scene graph is the most important internal representation.
It should be stable even if downstream render formats change.

### 6.7 Geometry synthesis

Responsibilities:

- terrain mesh generation
- building massing extrusion
- roof mesh generation
- road and sidewalk surface generation
- vegetation placement and instancing
- water plane generation

### 6.8 Generative refinement

Responsibilities:

- facade synthesis
- roof texture synthesis
- hidden-side completion
- object and prop placement
- local style adaptation

This stage must be optional.
The pipeline should still produce a usable result if this stage is disabled.

### 6.9 Chunking and publishing

Responsibilities:

- split world into streamable chunks
- generate LOD hierarchy
- publish scene manifests
- export downloadable assets

### 6.10 Runtime delivery

Responsibilities:

- stream scene chunks into viewer
- expose metadata and asset endpoints
- manage caching, CDN, and signed URLs

## 7. Data Ingest Model

### 7.1 Required input

- selected polygon or bbox
- chosen imagery source id
- desired output quality tier

### 7.2 Optional input

- preferred style: realistic, clean, game-like, low-poly
- target height exaggeration
- target vegetation density
- allowed helper datasets
- target region type: urban, suburban, rural, industrial, waterfront

### 7.3 Recommended helper data

Even though the core experience should say "from 2D imagery", the technical plan should allow optional helpers:

- DEM or DSM
- building footprints
- OSM roads
- landcover
- water bodies
- administrative region metadata

These helpers improve plausibility dramatically while preserving the product story.

## 8. Canonical Internal Data Model

The system should avoid treating the final delivery format as the source of truth.

Canonical internal objects:

- `job_manifest`
- `scene_extent`
- `imagery_pyramid`
- `semantic_layers`
- `height_field`
- `scene_graph`
- `chunk_manifest`
- `delivery_manifest`

### 8.1 Scene graph entities

- terrain patch
- building footprint
- building volume
- roof primitive
- road segment
- sidewalk segment
- vegetation cluster
- water surface
- landmark or prop

Each entity should carry:

- geometry source
- confidence
- generation method
- texture policy
- export eligibility

## 9. Generation Pipeline

### Stage A. Area packaging

Inputs:

- bbox or polygon
- zoom rules
- imagery source

Outputs:

- normalized tile bundle
- metadata manifest

### Stage B. Semantic understanding

Outputs:

- segmentation masks
- object layers
- footprint candidates
- context labels

### Stage C. Structural inference

Outputs:

- terrain field
- approximate building heights
- road graph
- water and vegetation masks

### Stage D. Coarse 3D assembly

Outputs:

- terrain mesh
- building mass models
- road surfaces
- vegetation placement map

### Stage E. Visual refinement

Outputs:

- roof styles
- facade textures
- object scatter
- patch-level plausibility upgrades

### Stage F. Delivery build

Outputs:

- streamable scene chunks
- preview thumbnail set
- downloadable GLB package
- downloadable mesh package
- scene metadata endpoints

## 10. Delivery Formats

### 10.1 Viewer-first outputs

Preferred:

- chunked GLB with manifest
- 3D Tiles for large-area streaming

Optional:

- engine-specific asset bundles for Unreal or Unity

### 10.2 Download-first outputs

- GLB package
- OBJ plus textures
- scene JSON manifest
- preview screenshots

### 10.3 Why not only classic 2D tiles

Classic XYZ tiles solve image browsing, not free-camera 3D navigation.
For this product, "tiling" should mean spatially chunked 3D scene delivery.

## 11. Runtime Strategy

### 11.1 Recommended runtime tiers

- `lite`: city block to small district, lower geometry detail, aggressive instancing
- `balanced`: district-scale, moderate geometry detail, texture streaming
- `pro`: multi-district, higher quality roofs and facades, denser vegetation
- `massive`: city-scale, strict chunk streaming and progressive loading

### 11.2 Recommended dataset tiers

- `small`: under 2 km2
- `medium`: 2 to 20 km2
- `large`: 20 to 100 km2
- `extreme`: above 100 km2

### 11.3 Runtime priorities

- first preview as fast as possible
- coarse scene before refined scene
- center-of-interest chunks before outer chunks
- buildings and roads before props

## 12. Performance Targets

Initial targets for the first production milestone:

- first preview image: under 60 seconds for `small`
- first interactive coarse scene: under 120 seconds for `small`
- refined rebuild completion: under 10 minutes for `small`
- viewer first frame after open: under 3 seconds with cached metadata
- steady-state FPS: 30+ on balanced machine tier
- CDN chunk size target: 1 MB to 8 MB typical
- single job retry recovery without restart from zero

These are product targets, not model benchmark targets.

## 13. Quality Tiers

### Q1. Massing mode

- terrain
- building blocks
- roads
- water
- simple vegetation

Best for:

- fastest one-click result
- city overview
- low compute cost

### Q2. District mode

- massing plus roof shapes
- better roads
- denser vegetation
- basic facade textures

Best for:

- default product mode
- good tradeoff of speed and perceived realism

### Q3. Immersive mode

- richer facade variation
- prop placement
- stronger hidden-side synthesis
- local detail passes

Best for:

- showcase scenes
- premium jobs

## 14. APIs

### 14.1 Job API

- create job
- get job status
- cancel job
- retry failed stage

### 14.2 Scene API

- fetch scene manifest
- fetch chunk metadata
- fetch chunk asset
- fetch preview thumbnails

### 14.3 Download API

- list export bundles
- request signed download
- fetch attribution and lineage

### 14.4 Metadata API

- source imagery metadata
- generation parameters
- confidence summary
- coverage summary

## 15. Storage Layout

Suggested logical storage split:

- `raw/` for fetched imagery and helper datasets
- `normalized/` for aligned intermediate products
- `scene/` for canonical scene graph and geometry intermediates
- `publish/` for final viewer chunks
- `exports/` for packaged downloads
- `jobs/` for logs, metrics, and manifests

## 16. Safety and Trust Model

Because this is synthetic 3D from 2D imagery, the platform must show confidence and provenance.

Required signals:

- generated from imagery notice
- confidence score per region or layer
- source lineage report
- optional watermark or badge for synthetic scenes

Avoid claiming metric accuracy unless the pipeline uses validated auxiliary data.

## 17. Risks

### 17.1 Product risk

- users may assume generated 3D is true reconstruction
- marketing may overpromise accuracy

### 17.2 Technical risk

- monocular depth is unstable in dense urban cores
- hidden facades are underconstrained
- tall buildings and complex roofs may look implausible
- scene style may become inconsistent across chunk boundaries

### 17.3 Data risk

- imagery licensing may block open redistribution
- helper datasets may have regional gaps or inconsistent quality

### 17.4 Runtime risk

- city-scale scenes can explode in geometry count
- texture memory may dominate before geometry does

## 18. Fallback Paths

If full generative refinement is too slow or unstable:

- fallback to building massing only
- fallback to procedural roofs without facade synthesis
- fallback to texture atlases instead of unique facade generation
- fallback to static vegetation classes instead of object-level tree generation

If city-scale streaming is too heavy:

- reduce far-distance building detail
- swap detailed chunks for impostors
- publish only selected corridors or regions of interest

## 19. Acceptance Criteria For Milestone 1

- user can select an area and submit a generation job
- system can produce a navigable coarse 3D scene for `small` urban areas
- scene is chunked and streamable in browser
- system can export at least one downloadable package
- metadata includes lineage and confidence summary
- failed jobs can resume from intermediate stage

## 20. Recommended Build Order

### Phase 1. Structured coarse world

Build first:

- area selection
- job system
- imagery packaging
- semantic extraction
- terrain plus building massing
- chunked viewer output

Do not build first:

- rich facade hallucination
- full street-level detail
- large-scale city generation

### Phase 2. Plausibility upgrades

Add next:

- roof refinement
- vegetation distribution
- better roads and sidewalks
- style presets

### Phase 3. Premium immersion

Add later:

- facade synthesis
- hidden-side generation
- prop placement
- cinematic exports

## 21. Suggested Repo Isolation

To avoid conflict with the current `emapdown` codebase, keep this work in a separate concept track:

- `concepts/virtual-3d-space/`

Recommended future subfolders if this moves beyond planning:

- `concepts/virtual-3d-space/docs/`
- `concepts/virtual-3d-space/contracts/`
- `concepts/virtual-3d-space/research/`
- `concepts/virtual-3d-space/prototypes/`

## 22. Immediate Next Documents

After this technical plan, the most useful follow-ups are:

1. system architecture diagram with service boundaries
2. generation pipeline spec by stage input and output
3. data contract for `scene_graph` and `chunk_manifest`
4. milestone roadmap from prototype to production
