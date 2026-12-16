# Current limitations and operating boundaries

This describes the **Unreleased branch**, based on the current source contracts. The [package](<../package.json>)
remains `0.1.0`; no new version is published. **Local acceptance is recorded** in the
[acceptance report](<WORKBENCH-ACCEPTANCE.md>); its scope and tool limitations are not CI, release or
production-deployment guarantees. Governance
rules describe human review policy, not a claim that every safeguard is enforced by every write path.
See the [HTTP API](<API.md>) for contracts and [upgrade notes](<UPGRADING.md>) for behavior changed since
`0.1.0`. Suggested improvements below are not implemented guarantees.

TopoSky visualizes a supplied metadata graph. JSON maintenance and existing [Backstage import](<BACKSTAGE.md>)
can populate it. CSV import, automatic dependency discovery/collection, source-code verification and cloud
synchronization are **not implemented**. Environment status is recorded metadata, not live monitoring;
impact identifies review candidates, not fault predictions or automatic release approval.

## Evidence policy is stronger than enforcement

**Current behavior**

- Relations can omit `confidence` and `evidence`; evidence reference and verdict are optional. A filled
  field, locatable reference or `verified=true` does not prove TopoSky inspected the claimed source.
- Runtime and CLI validation share a basic shape/container guard, then business enum/reference checks.
  This is not full JSON Schema execution, evidence-truth verification or security/legal certification.
  Invalid known-field types, malformed containers and unsafe node/environment URL/link protocols are
  rejected; validation does not fetch those addresses.
- Missing evidence is a warning. `refutes` with non-`doubtful` declared confidence is also a warning,
  not a save-blocking error. `absent` with declared `high` is not rejected by that consistency check.
- **Effective confidence is now shared** between evidence and impact: missing confidence is `doubtful`;
  `supports` keeps declared strength; missing evidence/verdict, `weak` and `absent` are at most `low`;
  `refutes` forces `doubtful`. This conservative interpretation does not repair the stored record.
- The compatibility `committable` flag requires effective `high` + `supports`. It does **not** require
  a nonblank locator; `hasLocator` is reported separately. Inspect references and freshness even on
  strong supporting paths. Missing locator is not itself a `reviewFlags` entry today.
- Metadata relation confidence/evidence remain read-only; editable labels/descriptions/contracts do
  not constitute an evidence-review editor. Maintain evidence in your controlled instance workflow.

**Operate safely:** inspect provenance, references and observation times. `absent` is pending investigation,
not evidence of non-existence; `refutes` records contradicting evidence. Review warnings and alternatives,
not only confidence badges. Successful save, validation and path selection are not approval guarantees.

**Remaining improvement:** stronger write-boundary evidence consistency and review/freshness workflows.
The former impact/default disagreement has been addressed in this branch, not left as an open defect.

Sources: [evidence semantics](<../src/lib/evidence.ts>), [runtime validation](<../src/lib/validateTopology.ts>),
[shape guard](<../src/lib/topologyShape.ts>), [relation schema](<../topology.schema.json>),
[metadata editor](<../src/app/metadata/page.tsx>), [governance policy](<GOVERNANCE.md>).

## Impact is a scoping aid, not a reliability guarantee

**Current behavior**

1. Exploration follows supplied valid relations in each direction within depth 1–3, enumerating simple
   paths. It uses effective evidence-aware weakest-edge strength, **not first-arrival BFS confidence**.
   Stronger paths win; equal strength prefers shorter paths, then stable relation/node IDs. The selected
   `depth` / API `distance` can therefore exceed shortest graph distance.
2. `paths` preserves explored alternatives; node `needsReview` / `reviewFlags` aggregate them. A strong
   representative path does not cancel absent, unverified or refuted alternatives. Refuted paths stay
   visible as pending-review candidates, not established dependency facts.
3. Exploration is capped at **10,000 candidate paths per direction**. Paths are enumerated hop by
   hop, so the cap costs the farthest layers first: direct neighbours are enumerated before deeper
   alternatives, and `completeThroughDepth` reports the deepest exhaustive hop when
   `coverage.complete=false`. Truncation still means the result is an explored candidate lower
   bound, not full scope. Even true completeness applies only to the supplied graph at selected
   depth, never all real-world dependencies. Full path arrays can be large for dense graphs; no
   runtime-condition/interface-field analysis is performed.
4. `trust` and `summary.total` use unique upstream ∪ downstream nodes, excluding focus. The two
   direction lists may overlap and must not simply be added. Cycles/self-loops do not repeat nodes
   within a path or manufacture focus trust.
5. Flow matching is step-node intersection. Despite the field name, `process.systems` is currently
   **node IDs**, without expansion from system registry membership. Repository `systems` entries
   and owner counts likewise describe nodes, not deduplicated business systems.
6. The API now includes path confidence, weakest edge, evidence annotations, alternatives and
   coverage. Contracts still cover only focus's direct relations, not every transitive node. The API
   reads the server source; the browser impact view uses its current in-memory source, including
   file-preview. Calling the API does not analyze a preview or upload it.

**Operate safely:** review candidate teams, flows, contracts and tests together with actual change diffs.
Inspect every relevant path, references and coverage. Never infer “no dependency” from absent results or
turn `trustCommittable` into a release-safety claim.

The old **relation-order-dependent first arrival**, **ignored evidence verdicts**, **duplicate directional
trust counts** and **omitted API path annotations** are changed in this Unreleased implementation.
Regression suites and local integration acceptance cover these semantics; see the
[acceptance report](<WORKBENCH-ACCEPTANCE.md>) for actual scope. This neither preserves resolved
failures as current defects nor claims that all safeguards or external verification are complete.

Sources: [shared impact](<../src/lib/impact.ts>), [API mapping](<../src/app/api/impact/route.ts>),
[impact UI](<../src/app/impact/page.tsx>), [review export](<../src/lib/impactReport.ts>),
[impact regressions](<../test/impact.test.mjs>), [API regressions](<../test/impact-api.test.mjs>).

## Browser previews and load errors

`file-preview` is **read-only current-tab application memory**, not a persisted import: no upload, PUT,
server write, `localStorage` or `IndexedDB`. Internal client navigation preserves it; refresh/full reload,
closing the tab or reopening loses it. Other tabs do not share it. Input is capped at 5 MiB UTF-8.
Failed validation keeps previous data and source; preview does not extend server history/snapshot features.

Discard/reset requires confirmation. Ordinary refresh keeps a preview and does not request the server.
Confirmed reset discards it, then loads the server (or bundled static demo); load failure is explicit and
requires manual retry. Error state sets `loading=false`, not an infinite loading/retry loop. The hook's
empty fallback object before successful loading must not be interpreted as a healthy empty graph.

Static demo, server demo fallback and file-preview reject client saves. **These guards are not HTTP
authentication**: normal-server write/restore endpoints still need external access controls. Other UI
features may read server-owned history; they are not histories of the preview.

Sources: [store](<../src/services/topology.ts>), [hook](<../src/hooks/useTopology.ts>),
[connect page](<../src/app/connect/page.tsx>), [preview parsing](<../src/lib/onboarding.ts>),
[getting started](<GETTING-STARTED.md>).

## Saving, Git audit and concurrent edits

**Current behavior**

- Default instance data is ignored by the code repository. Saving normally succeeds without an audit
  commit unless a separate private data repository is initialized. Outside-Git directories behave similarly.
- The version token is the last Git commit affecting the writable file, not a current-content hash.
  Uncommitted edits and snapshot restore need not change it. Client headers/save responses missing
  a version now clear the old token; stale-token caching is no longer an open store defect.
- Conflict rejection requires both supplied `baseVersion` and a truthy current Git version. Legacy writes
  and missing history bypass it. No shared lock encloses compare → write → commit; topology PUT is
  a direct write, not atomic temporary-file replacement.
- Git helper errors do not propagate through PUT: file save may return `success:true,committed:false`
  with an older hash. An unchanged save can also fail a commit attempt. **Save feedback still uses
  `version` instead of `committed`**, so UI wording can overstate audit success.
- Snapshot/index operations are not a cross-file transaction; millisecond IDs and unlocked index updates
  are not collision-proof. Snapshots do not replace independent backups or Git audit.

**Operate safely:** coordinate writers, use a maintenance window, keep independent backups and inspect
`committed` plus actual data-repository history. Git setup enables conditional auditing/conflict checking,
not atomic multi-user protection. Never force-add real ignored data to the public code repository.

**Remaining improvement:** shared write serialization, content-version comparison, atomic data/index
updates, propagated commit errors and feedback based on `committed`.

Sources: [Git helper](<../src/lib/gitStore.ts>), [topology PUT](<../src/app/api/topology/route.ts>),
[feedback mismatch](<../src/utils/saveFeedback.tsx>), [client version handling](<../src/services/topology.ts>),
[snapshot create/index](<../src/app/api/versions/route.ts>).

### Restore bypasses normal save safeguards

Restore checks the snapshot path and parses JSON before backup/replacement. It still does **not** run
`validateTopology` or full schema validation, check `baseVersion`, lock writers or create a Git commit.
A later 500 can follow partial backup/index writes. Snapshot diff covers only nodes/relations, so “no
changes” can hide modified systems, flows, processes or vocabularies.

Inspect the full document, pause other writers, keep an independent backup, then validate the restored
instance and deliberately make any required audit commit. Treat restore as an administrative replacement,
not a protected ordinary save. The new preview shape guard does not retrofit this restore endpoint.

Sources: [restore sequence](<../src/app/api/versions/[id]/restore/route.ts>),
[limited diff](<../src/app/api/versions/diff/route.ts>).

## Data-path, container and CLI boundaries

Explicit missing paths do not silently fall back. Topology GET returns safe **503** for missing,
unreadable, malformed or structurally invalid data, without a healthy empty graph or filesystem details.
The default missing instance may instead read bundled demo, which the client now marks read-only.

The container initializes fictional data only in an **empty default `/data` volume**, never overwrites
content (including corruption), and never initializes custom explicit paths. Health checks inspect usable
JSON, unique IDs and relation endpoints. Linux mounts need UID 1001 write access; the runtime image
still has no explicit Git installation. Tests/helpers are not proof that an image or deployment was tested.

`data:init` does not load `.env`, unlike status/validation/report scripts. From the repository root, pass
the same explicit path to initialization and serving:

```bash
TOPOLOGY_DATA_DIR=../my-topology-data npm run data:init
TOPOLOGY_DATA_DIR=../my-topology-data npm run dev
```

Initialization does not create Git history or verify real metadata. Prefer one path setting; conflicting
`TOPOLOGY_DATA` / `TOPOLOGY_DATA_DIR` settings can select different data and snapshot directories.

Sources: [path resolver](<../src/lib/dataPath.ts>), [topology GET](<../src/app/api/topology/route.ts>),
[entrypoint](<../scripts/docker-entrypoint.mjs>), [health check](<../scripts/healthcheck.mjs>),
[Docker recipe](<../Dockerfile>), [Compose](<../docker-compose.yml>), [commands](<../package.json>).

## Reports and demo availability

### Dataset-specific report assumptions

`docs:numbers` still directly interpolates absent tally keys, may print `undefined`, assumes optional
flow/process structures, and uses fixed probes for `mysql` and legacy `cost-control`. The shared impact
calculation now explicitly returns invalid focus and empty candidates for unknown IDs; the reporter
still needs dataset-appropriate IDs and explicit reporting of invalid probes. Do not treat an empty
probe as evidence that a real system has no dependencies.

Label outputs with source and coverage, inspect missing values and only publish meaningful probes.
Zero-default tallies and caller-selected, validated probe IDs remain improvements.
Source: [report assumptions](<../scripts/docs-numbers.mjs>).

### Public demo and verification status

The Pages demo URL (`https://skyzhao1223.github.io/toposky/`) returned HTTP 404 on 2026-11-17
because Pages deployment is not enabled; the workflow builds the demo but does not deploy without manual opt-in.
It is written as text rather than a link so the link check does not report an address we have not published.
This dated observation is not a fresh availability check; no online demo or deployment is claimed here.
The banner and older topic screenshots are retained. New workbench/mobile/review-scope/connect
screenshots use fictional data from this local run; [local acceptance](<WORKBENCH-ACCEPTANCE.md>)
records independent review and follow-up checks, not hosted availability or universal visual guarantees.

Static demo builds use an isolated temporary workspace and public-source allow-list, exclude API/private
instance/environment files and preserve source/development caches. They bundle fictional data with
client saves disabled; JSON preview is local memory only. Successful local builds/resource checks are
not access controls for a normal server or proof of hosted availability.

**Local acceptance is recorded** in the [acceptance report](<WORKBENCH-ACCEPTANCE.md>): engineering
checks, isolated production/static builds at root and project subpath, real browser tasks, and independent
visual/UX review followed by corrections and retesting. Coverage and residual tool limits are explicit:
the independent reset walkthrough does not rewrite the earlier incomplete CDP helper result, CSS
reading zoom is not native browser zoom, and no higher post-fix visual score was claimed. Hosted CI,
the Docker build and smoke test, and the Pages demo build have passed on the current `main` commit;
that is not evidence of correctness, release or deployment success. Test totals are recorded in the
report rather than repeated here.

A `v*` tag push triggers [Release](<../.github/workflows/release.yml>) to validate, publish GHCR images
and create a GitHub Release. This round publishes **no tag, image or deployment**; later publishing
requires explicit authorization, not an implicit consequence of editing docs.

Sources: [demo builder](<../scripts/build-demo.mjs>), [checker](<../scripts/check-demo.mjs>),
[client guards](<../src/services/topology.ts>), [Pages workflow](<../.github/workflows/pages.yml>).

## Access control and presentation

API handlers have no built-in authentication or role checks. Caller-supplied author/email are not proof
of identity. Protect reads as well as writes/restore before using sensitive metadata remotely; successful
read headers can reveal data-file locations. Read-only demo/preview guards do not authorize HTTP access.

UI and many response strings are Chinese; English docs do not imply an English interface. Share only
fictional samples publicly and distinguish recorded data, evidence verdicts and actual change effects.
Use proportionate security/release checks for this personal open-source project, not an assumed
organisation-specific approval process.

Sources: [API](<API.md>), [security policy](<../SECURITY.md>), [release guidance](<RELEASING.md>).
