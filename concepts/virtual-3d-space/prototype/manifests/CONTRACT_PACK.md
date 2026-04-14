# Contract Pack

Updated: 2026-03-19

## 1. Purpose

This pack provides example contracts for the first prototype.

It anchors the initial data model for:

- preview job state
- scene manifest loading
- camera preset loading
- environment preset loading

## 2. Files

- `contracts/preview_job.example.json`
- `contracts/scene_manifest.example.json`
- `contracts/camera_preset.example.json`
- `contracts/environment_preset.example.json`

## 3. Design Intent

These example files are:

- simple
- readable
- stable enough for prototype wiring

They are not final production schemas.

## 4. Prototype Usage

### 4.1 `preview_job`

Use for:

- job polling
- progress UI
- viewer launch handoff

### 4.2 `scene_manifest`

Use for:

- viewer boot
- scene asset lookup
- preview metadata

### 4.3 `camera_preset`

Use for:

- entry shot
- overview shot
- reset or guided camera moves

### 4.4 `environment_preset`

Use for:

- sky look
- fog look
- lighting defaults
- shadow defaults

## 5. Recommended Next Step

If this concept moves toward implementation, the next follow-up should be:

- a schema refinement pass

That pass would add:

- required versus optional field rules
- enum lists for statuses and stages
- validation rules for extents and asset paths
