# HTTP API reference

This documents the current **Unreleased branch**, not a promised transactional or authenticated API. The [package](<../package.json>) remains `0.1.0`; local acceptance is recorded in the [acceptance report](<WORKBENCH-ACCEPTANCE.md>), including its coverage and limitations. This is not hosted CI, release or deployment verification. The normal Next.js server exposes the routes below; the static demo does not contain API routes. Error messages are currently mostly Chinese. See [current limitations](<LIMITATIONS.md>) before exposing an instance or automating writes, and [upgrade notes](<UPGRADING.md>) for changed impact semantics.

**Operational boundary:** use a trusted local instance or an access-controlled deployment. These handlers do not authenticate callers or verify the supplied author identity. Read responses can include organisation metadata and the data-file location. Keep real data and credentials out of public examples.

## Identifiers and storage

- A **node ID** is `nodes[].id`. Relations connect node IDs. `GET /api/impact?id=...` accepts a node ID, **not** a business-system registry ID (`systems[].id` / `nodes[].systemId`), unless that string also happens to be a node ID. It does not expand all members of a system.
- A **Git version** is the latest commit hash affecting the *writable instance data file*. It is not a content hash of the current JSON and is not a snapshot ID.
- A **snapshot ID** is generated as `v-${Date.now()}` and used by the versions routes. Only `v-` followed by 1–20 digits is accepted; path separators, encoded traversal variants, control characters and linked snapshot/index paths are rejected with 400. Use IDs returned by the API rather than constructing file paths. `current` is a special token only for diff.
- Read resolution and write targets can differ: a fresh instance may read the bundled example, while saves and snapshots target the instance location. Explicit missing read paths fail inside the resolver, but individual API handlers handle that failure differently.
- `TOPOLOGY_DATA` selects the data file; `TOPOLOGY_DATA_DIR` selects the instance directory. If both are set, the data file uses `TOPOLOGY_DATA`, but the snapshot directory uses `TOPOLOGY_DATA_DIR`. Prefer one consistent setting.

Sources: [data-path resolver](<../src/lib/dataPath.ts#L46-L129>), [Git version implementation](<../src/lib/gitStore.ts#L60-L65>), [impact ID check](<../src/app/api/impact/route.ts#L30-L47>).

## Topology

### `GET /api/topology`

Returns the topology object directly, not an envelope, after runtime topology validation. This validates stored structure and references, not the truth of the declared evidence.

On a successful read, response headers are:

| Header | When present | Meaning |
|---|---|---|
| `X-Topology-Version` | Only when a non-empty Git version is available | Last commit affecting the writable instance file; use as `baseVersion` when saving |
| `X-Topology-Source` | Successful read | Display path of the file read; outside-repository files can expose an absolute path |
| `X-Topology-Demo: 1` | Successful read of the bundled example | The selected read source is demo data; absence does not certify that data is real or verified |

**Failure behavior:** missing, unreadable, malformed or structurally invalid data returns HTTP **503** with `{error,code:"TOPOLOGY_DATA_UNAVAILABLE"}`, without source/version headers or filesystem details. It is not converted to a successful empty graph. The container health check also validates usable JSON, unique node/relation IDs and relation references; HTTP success alone is insufficient.

The client maps `X-Topology-Demo: 1` to `source.kind="demo"` and `readonly=true`, including a normal server's bundled fallback. A regular instance maps to `server`; the missing version header becomes `version=null`, not a retained old token. These client source guards are not server authorization: directly calling write endpoints is still possible in an unprotected normal deployment.

Source: [topology GET](<../src/app/api/topology/route.ts>), [client source mapping](<../src/services/topology.ts>).

### `PUT /api/topology`

Replaces the full topology; it is not a patch endpoint. Send `Content-Type: application/json`.

Preferred body shape:

```json
{
  "data": { "nodes": [], "relations": [] },
  "author": "Example maintainer",
  "email": "maintainer@example.invalid",
  "message": "Update topology metadata",
  "baseVersion": "<X-Topology-Version from the preceding GET, if available>"
}
```

The empty graph above illustrates the envelope only; **do not send it to an instance you want to keep**. Fetch and edit your own complete topology object. `author`, `email` and `message` are optional and fall back to local defaults. They are caller-provided Git metadata, not authenticated identity. The legacy body consisting of the topology object itself is also accepted when `nodes` is an array; it has no `baseVersion` check.

Processing order is: parse body → run `validateTopology` → compare Git versions conditionally → write the JSON directly to the instance file → attempt a Git commit.

| Status | Condition / response |
|---|---|
| `200` | File save succeeded: `{success:true,warnings,version,committed,commitSkipped?}`. `version` may be null or an older hash. `committed:false` is possible even when `success:true`. |
| `400` | Missing `data`, JSON parsing failure, write failure, or another caught exception: `{success:false,error}`. |
| `422` | Validator returns `ok:false`: `{success:false,error,errors}`; at most the first 50 validation errors are returned. |
| `409` | **Both** supplied `baseVersion` and current Git version are truthy and differ: `{success:false,conflict:true,error,version}`. |

Warnings do not block saving, including missing evidence or evidence/confidence inconsistencies. Runtime and CLI validation first share a basic shape/container guard, then apply business checks for references and enums. Invalid known-field types, malformed containers and unsafe node/environment URL or link protocols are rejected; addresses are not fetched. This is **not full execution of the published JSON Schema**, proof of evidence truth, or a security/legal certification. Parsing and other caught exceptions can still become 400 responses.

**Saving is not the same as committing.** If the instance file is ignored by Git or outside a Git repository, the response includes a `commitSkipped` reason. A failed `git add` / `git commit` returns `committed:false` from the helper, but its `error` is **not forwarded by this endpoint**. No-change commit attempts take that same failure path. Check `committed`, not just `success` or a non-null `version`.

**The version check is conditional, not atomic multi-user protection.** No token means no check; missing Git history means no check. The compare/write/commit sequence has no encompassing lock. A file edited outside Git, or restored from a snapshot, need not change the version token.

Sources: [PUT body, validation, conditional conflict check and response](<../src/app/api/topology/route.ts>), [Git helper](<../src/lib/gitStore.ts>), [runtime validation](<../src/lib/validateTopology.ts>), [shape guard](<../src/lib/topologyShape.ts>).

## Git history

### `GET /api/history`

Returns `{enabled,history}`. History entries contain `hash`, `author`, `date` (Git ISO committer date) and `message` (subject). The current limit is the latest 50 commits affecting the writable instance file.

`enabled` means the helper found an ancestor Git repository and considers the file not ignored. It does not prove a usable Git executable, existing commits, or that the current on-disk data was committed. Git log failures can simply produce an empty history. A caught endpoint exception returns HTTP 200 with `{enabled:false,history:[],error}`.

Sources: [history handler](<../src/app/api/history/route.ts#L5-L14>), [Git detection and log](<../src/lib/gitStore.ts#L23-L65>), [history parsing](<../src/lib/gitStore.ts#L101-L125>).

## Named snapshots

Snapshots are filesystem copies plus a JSON index, separate from Git history. They do not establish Git audit coverage. All routes below return 400 for invalid IDs or unsafe linked storage paths before reading/writing them; the other status codes in the table apply to valid paths.

| Route | Request | Success response | Failure behavior |
|---|---|---|---|
| `GET /api/versions` | None | `{versions:[...]}` | `500` with `{error}` for caught errors; listing creates the directory and empty index if absent |
| `POST /api/versions` | `{name,description?}`; `name` must be a non-empty string (whitespace-only is not rejected) | `{success:true,version:<metadata>}` | Invalid name: `400`; read/parse/write errors: `500` |
| `GET /api/versions/{id}` | Snapshot ID | Parsed snapshot topology directly | Missing file: `404`; caught errors: `500` |
| `DELETE /api/versions/{id}` | Snapshot ID | `{success:true}` | ID absent from index: `404`; missing/corrupt index or other caught errors: `500` |
| `POST /api/versions/{id}/restore` | Snapshot ID; request body ignored | `{success:true,data:<restored topology>,backupVersion:<metadata>}` | Missing snapshot: `404`; caught errors: `500` |

Metadata contains `id`, `name`, optional `description`, `createdAt`, `nodeCount`, `relationCount` and `size` (UTF-8 bytes). Creation reads the selected current topology and writes its raw JSON to a snapshot; it does not validate it or make a Git commit. The snapshot file uses temporary-file rename, but index changes are plain read/modify/write operations. Simultaneous requests are not a transaction; millisecond IDs and shared temporary paths are not collision-proof.

**Restore is a destructive replacement, not the normal save pipeline.** It validates the snapshot path and parses the selected JSON first, obtains/initializes the writable instance file, snapshots the previous content, updates the index, then replaces the instance file through a temporary-file rename. It does **not** run topology schema validation, check `baseVersion`, acquire a shared write lock, or create a Git commit. A later error can still leave partial backup/index changes; this is not a cross-file transaction. Back up outside this snapshot mechanism and use a maintenance window / single writer when restoring. Inspect and validate the resulting data and deliberately record any required audit commit afterward.

Sources: [list and create](<../src/app/api/versions/route.ts>), [get and delete](<../src/app/api/versions/[id]/route.ts>), [restore order and safeguards actually present](<../src/app/api/versions/[id]/restore/route.ts>).

### `GET /api/versions/diff?from={id}&to={id|current}`

`from` is required; `to` defaults to `current`. Either side may use `current` to read the currently selected topology. Both IDs are checked before any data read. Missing `from`, invalid IDs or unsafe linked paths return 400; missing valid snapshot files and other caught errors return 500, not 404.

Response fields are `addedNodes`, `removedNodes`, `modifiedNodes`, `addedRelations`, `removedRelations`, `modifiedRelations` and a human-readable Chinese `summary`. Modified records give changed **top-level field names**, not before/after values. Comparisons use `JSON.stringify` on each field.

This diff only compares `nodes` and `relations` by their IDs. Changes solely to `systems`, vocabularies, `businessFlows`, `entryRoutes` or `processCatalog` are not included; a “no changes” summary is not proof that the complete documents match.

Source: [snapshot diff implementation](<../src/app/api/versions/diff/route.ts#L9-L100>).

## Metadata-level impact

### `GET /api/impact?id={node-id}&depth={1..3}`

`id` is trimmed and must match `nodes[].id`. Missing/blank ID returns 400; an unknown node returns 404. Data-read, parse or calculation exceptions return a sanitized 500 `{error,code:"IMPACT_DATA_ERROR"}` without filesystem details. Missing/empty/non-finite depth defaults to 2. Numeric depth is truncated and clamped to 1–3, not rejected.

The endpoint always analyzes the **server-selected data**, not a browser's file-preview. The impact UI computes locally from its active source; preview content is never sent to this endpoint. Static demos have no HTTP route.

The existing response envelope remains, with additive path/evidence/coverage fields:

| Field | Current meaning |
|---|---|
| `level` | Always `"metadata"` |
| `generatedAt` | Calculation timestamp, **not** dependency observation or live production status |
| `focus`, `depth` | Node reference and normalized exploration depth |
| `summary` | Numeric summary, including `validFocus` and `coverage`; not the entire response |
| `coverage` | Top-level exploration coverage, also present in `summary.coverage` |
| `upstream`, `downstream` | Node references plus the path and evidence fields below; `distance` is retained |
| `businessFlows` | Flows whose steps touch the affected set; includes `hitSteps` |
| `processes` | Matched process references (`id`, `name`, `domainId`, `groupName`, optional `host`) |
| `repos`, `owners` | Aggregates for upstream ∪ downstream ∪ focus; repository `systems` entries are node references |
| `contracts` | Focus node's direct valid relations: existing direction/endpoints/label/contract plus `relationId` and shared `evidence` view; not all transitive contracts |
| `caveats` | Metadata-level cautions, currently Chinese |

Each directional node includes:

| Field | Meaning |
|---|---|
| `depth`, `distance` | Length of the selected representative path; **not necessarily shortest graph distance** |
| `via`, `nodeIds`, `relationIds` | Representative path labels and ordered IDs; node IDs start at focus, including when walking upstream |
| `confidence`, `weakestRelationId` | Effective weakest-edge strength and stable weakest-edge ID on that path |
| `evidenceState` | Most review-relevant state on the representative path: `missing`, `unverified`, `supports`, `weak`, `absent` or `refutes` |
| `verified` | Every edge has a recorded verdict; **not** re-verification by TopoSky |
| `supported`, `committable` | Every edge has `supports`; every edge has effective `high` + `supports`, respectively; neither is release approval |
| `refuted`, `hasLocator` | At least one representative-path edge has `refutes`; every edge has a nonblank evidence reference, respectively |
| `paths` | All explored simple paths to this node, sorted by the selection rule; index 0 is representative |
| `needsReview`, `reviewFlags` | Aggregated across explored paths, not merely the representative path |

API `nodeIds` remains in exploration order, starting at focus. When displaying dependency arrows,
the UI and Markdown report reverse upstream node order (and upstream relationship order in the
report) to show the registered caller → dependency direction; downstream order is unchanged.
This display rule does not change API array order or path confidence.

Each `paths[]` entry contains the same path annotations, with its own `needsReview` / `reviewFlags`.
Flags include `missing-confidence`, `doubtful-confidence`, `missing-evidence`, `unverified`, `weak`,
`absent`, `refutes`; node aggregation can add `alternative-needs-review`, `conflicting-path-evidence`
and `exploration-incomplete`. A strong representative path can coexist with refuted alternatives.
Do not combine one path's strength with another's evidence to manufacture a supported path.

**Effective strength and selection:** missing confidence is `doubtful`. `supports` retains the declared
strength without upgrading it. Missing evidence, missing verdict, `weak` or `absent` caps strength at
`low`; `refutes` forces `doubtful` and remains a pending-review candidate. Path strength is the weakest
effective edge. Selection prefers stronger paths, then shorter at equal strength, then stable relation
ID sequences and node IDs. Input array order is not the tie-breaker. Self-loops/cycles do not repeat
nodes within a simple path or add focus to trust.

`summary` retains `upstream`, `downstream`, `total`, `businessFlows`, `processes`, `repos`, `owners`,
`contracts`, `trust`, `trustCommittable`, `trustIndicative`. `total` and `trust` use **unique upstream ∪
downstream nodes, excluding focus**; trust selects the best path across directions. Direction lists can
overlap, so their lengths must not simply be added. `trustCommittable` retains its compatibility name
for unique nodes with an all-`high` + `supports` path; `trustIndicative` is `low + doubtful`, excluding
medium. **These are recorded-evidence tiers, not correctness, safety or approval guarantees.**

`coverage` contains `complete`, `exploredPaths`, `limit`, `up` / `down`
(`complete`, `exploredPaths`, `completeThroughDepth`), and `ignoredDanglingRelations`. The default
limit is **10,000 explored candidate paths per direction**. Enumeration is layered by depth, so the
cap is spent on shallower hops first: direct neighbours are always enumerated before deeper
alternatives, and `completeThroughDepth` states the deepest hop that is still exhaustive when
`complete=false`. `complete=true` means only that the supplied graph was explored at the chosen depth
within the cap; it does not mean all real dependencies were collected. When false, output is an
**explored candidate lower bound**; missing results cannot establish absence, and even a found strong
path cannot hide unexplored alternatives. Dangling relations are ignored rather than generating
invented nodes.

Process matching still consumes `process.systems` as **node IDs**, without expanding registry system
membership. This and persistence caveats remain in [limitations](<LIMITATIONS.md>).

Read-only example against a **local server explicitly using the fictional example dataset**:

```bash
curl --fail-with-body 'http://127.0.0.1:3000/api/impact?id=approval-api&depth=3' \
  | python3 -c 'import json,sys; print(json.dumps(json.load(sys.stdin)["summary"], indent=2))'
```

No fixed output counts are contractual. Clients must tolerate new fields and update assumptions about
confidence, distance and trust counts; see [upgrade notes](<UPGRADING.md>).

Sources: [impact route](<../src/app/api/impact/route.ts>), [shared impact calculation](<../src/lib/impact.ts>),
[effective evidence semantics](<../src/lib/evidence.ts>), [impact UI](<../src/app/impact/page.tsx>).

## Browser source/store contract (not an HTTP upload API)

The [getting-started guide](<GETTING-STARTED.md>) documents `useTopology({autoLoad?:boolean})`,
`loadTopologyPreview(text,display?)` and `resetTopologyPreview({confirmed:true})`. Source metadata is
`{kind:"demo"|"server"|"file-preview",display,readonly,version:string|null}`; loading states are
`idle/loading/ready/error`. Errors end loading and do not trigger automatic retry loops.

Preview accepts at most 5 MiB of UTF-8 JSON, validates synchronously and replaces the in-memory
snapshot only on success. It performs no network request or persistent write. The current tab retains
it across internal client navigation, not refresh/full reload/tab closure. `refresh()` preserves previews;
reset requires confirmation before discarding them and loading the server or static demo.

`fetchTopology(force?)`, `loadTopology(force?)`, `saveTopology(data,opts?)` keep their signatures.
Saving a preview, static demo or server demo fallback returns `success=false` **without PUT**.
Missing version headers/save versions clear old client versions; older in-flight responses cannot
replace a newly loaded preview. Stable store snapshot getters now return the complete snapshot,
not raw data/null; this is an internal interface change, not an HTTP schema change.

These read-only guards apply to the client source, not authorization of normal-server HTTP endpoints.
Preview data does not become server snapshot/history data; some other UI features may still read the
server's own history. Sources: [store](<../src/services/topology.ts>), [hook](<../src/hooks/useTopology.ts>),
[preview input](<../src/lib/onboarding.ts>), [shape guard](<../src/lib/topologyShape.ts>).
