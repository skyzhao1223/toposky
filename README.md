<div align="center">

<img src="docs/assets/brand/banner.png" alt="TopoSky" width="900">

<p align="center"><strong>English</strong> · <a href="README.zh-CN.md">简体中文</a></p>

[![CI](<https://github.com/skyzhao1223/toposky/actions/workflows/ci.yml/badge.svg>)](<https://github.com/skyzhao1223/toposky/actions/workflows/ci.yml>)
[![License](<https://img.shields.io/badge/license-Apache--2.0-blue>)](<LICENSE>)
[![Node](<https://img.shields.io/badge/node-%E2%89%A522.18-brightgreen>)](<package.json>)

</div>

**One JSON file to maintain system relationships, record their evidence, and identify candidates for review.**

TopoSky is a self-hosted dependency workbench. Start with a concrete change, inspect the relationships
around one service, read their recorded sources and verdicts, then scope the upstream/downstream nodes,
business flows and owners to review. Your supplied metadata is the map; evidence remains a human-maintained record.

| Start here | What you get |
|---|---|
| [Try a fictional task](<#1-try-a-fictional-change>) | Approval engine changes its database connection → inspect a relationship → review candidate scope |
| [Connect a minimal JSON](<#2-preview-your-first-json>) | A three-node example, validated and viewed read-only in this browser tab |
| [Self-host your own map](<#3-self-host-a-persistent-instance>) | A private instance file, supported metadata edits and optional Git audit |

The UI is currently **Chinese**; the walkthrough uses its actual labels. No database is required.
This workbench is on the **Unreleased branch**: the [package version](<package.json>) remains `0.1.0`,
with no new release published. Local integration checks and browser review are recorded in the
[acceptance report](<docs/WORKBENCH-ACCEPTANCE.md>); compatibility changes are in the [upgrade notes](<docs/UPGRADING.md>).

## 1. Try a fictional change

Use **Node.js 22.18 or newer** and npm. From a fresh checkout:

```bash
git clone https://github.com/skyzhao1223/toposky.git
cd toposky
npm install
npm run dev
```

Open <http://127.0.0.1:3000>. Without instance data or explicit data-path settings, the server reads the
[bundled fictional sample](<examples/demo/topology.json>) as **demo / read-only**. Check the visible
source and `npm run data:status` before experimenting. Existing data or environment settings take
precedence; do not treat a real instance as a demo. This is a local walkthrough, not an advertised live demo.

**Task: 审批引擎准备调整数据库连接 — the Approval engine is changing its database connection.**

1. On the home workbench (`/`), confirm the source is **虚构数据 · 只读** and click **开始复核**
   (Start review). The optional guide is available only for the bundled task, not lookalike user data.
2. Select **审批引擎 → MySQL** (`approval-api → mysql`) on the graph or **关系列表**
   (Relationship list). Read the endpoints and direction, then **展开完整依据** (Expand evidence)
   to inspect the recorded source, verdict and contract. The sample's records are fictional.
3. Click **查看候选范围** (View candidate scope). The **候选影响复核** page (`/impact`) explores
   two hops initially; depth can be changed within 1–3. Review the unique-node total, directional
   entries, alternative paths, **需复核** (Needs review) filter and weakest-edge evidence.
4. Use **导出复核材料** (Export review material) if useful. The Markdown export is a review aid,
   not a failure forecast, approval record or proof that every dependency was collected.

The guide can be skipped or exited. It changes only local navigation state, never topology data or
an evidence verdict. Strong supporting paths do not cancel other pending or refuted paths.

## 2. Preview your first JSON

Open **JSON 接入** (`/connect`) and click **填入虚构样例** (Fill fictional example), or download the
[three-node minimal example](<examples/minimal/topology.json>). You may choose a local JSON file or
paste JSON; one input is limited to **5 MiB of UTF-8 bytes**. Choosing a file is not an upload and does
not replace the current graph until **校验并预览** (Validate and preview) succeeds.

On success, the source becomes **file-preview / read-only**. Select a node and follow
**查看这个节点的影响** to review the same in-memory graph.

- Preview contents stay in the **current tab's application memory**: no upload, PUT, server write,
  `localStorage` or `IndexedDB`. Internal client navigation retains them; refresh, tab closure or
  a full page reload loses them. Other tabs do not share them.
- Failed validation preserves the previous data and source. Basic shape/container guards and shared
  business validation are **not full JSON Schema validation** or independent evidence verification.
- File previews and demo sources cannot be saved. **丢弃预览，恢复服务器** (Discard preview and
  restore server), or **恢复虚构样例** on a static demo, requires confirmation. Ordinary refresh
  does not silently discard a preview. A failed server load is an explicit error with manual retry.

The minimal example deliberately includes `supports`, `absent` and `refutes` records.
**`absent` means “not found by this method”; only `refutes` records contradicting evidence.**
Even `supports` is a supplied record, not a fresh check by TopoSky.
Follow the [getting-started guide](<docs/GETTING-STARTED.md>) for fields and storage boundaries.

## 3. Self-host a persistent instance

Browser preview and server persistence are separate routes. For persistent data, keep an instance JSON
in the gitignored default data directory or a private directory/repository outside this checkout.
Do not place real systems, domains, teams or repositories in [public samples](<examples/demo/topology.json>),
screenshots, issues or pull requests.

From the **TopoSky repository root**, initialize and serve the same private directory:

```bash
TOPOLOGY_DATA_DIR=../my-topology-data npm run data:init
TOPOLOGY_DATA_DIR=../my-topology-data npm run validate
TOPOLOGY_DATA_DIR=../my-topology-data npm run dev
```

Initialization copies the fictional example and never overwrites an existing file. Replace it deliberately
with your own nodes, relations and business flows using the [data model](<docs/DATA-MODEL.md>) and
[JSON Schema](<topology.schema.json>). Record locatable evidence and observation dates where available;
review validation warnings and the [governance guidance](<docs/GOVERNANCE.md>).

| Input / capability | Current state |
|---|---|
| Local JSON file or pasted JSON | Read-only tab-memory preview; no server import |
| Private instance JSON | Persistent server data; validate after editing |
| Metadata UI | Supported fields editable only with a writable server source; relationship evidence/confidence are read-only |
| Backstage catalog | Existing CLI import/export can be reused; import is a dry run unless `--apply` is supplied; review [mapping and information loss](<docs/BACKSTAGE.md>) |
| CSV import, automatic collection/discovery, cloud synchronization | **Not implemented**; not input options today |

Other views—**系统拓扑** (`/topology`), **业务流程** (`/processes`), **资产目录** (`/assets`) and
**元数据** (`/metadata`)—consume the same map. Environment statuses are supplied metadata, not live probes;
business-flow views do not execute workflows.

### Data source and persistence

The client exposes `source.kind` (`demo`, `server`, `file-preview`), display name, read-only state and
Git version, plus `idle/loading/ready/error` request status. A server source is not proof of real or
verified data; a copied sample in an instance is still fictional. Missing, corrupt or structurally invalid
server topology returns **503**, not a healthy empty graph. A load error ends loading and requires an
explicit retry; it must not be “repaired” by saving an empty replacement.

`TOPOLOGY_DATA` selects one file and takes precedence over `TOPOLOGY_DATA_DIR`. Without either,
the default instance directory is used, then a legacy read fallback or bundled demo if no default file
exists. An explicitly configured missing path does not fall back to demo. Prefer one consistent path
setting for data and snapshots; see [environment settings](<.env.example>). `data:init` does not load
`.env`, so initialization examples explicitly pass the directory.

After changing your instance JSON, run `npm run validate`, `npm run data:status` and
`npm run report:quality` with the same path setting before refreshing. A successful save is not proof
of a Git commit. Optional private Git audit and its conditional version checks are described in
[Engineering](<docs/ENGINEERING.md>) and the [HTTP API](<docs/API.md>).

### Production and container options

```bash
npm run build
npm start

# Default Compose mount: initialize ./data first.
npm run data:init
docker compose up --build
```

The container initializes fictional data only in an empty default `/data` volume; it never overwrites
existing content or initializes explicit custom paths. Linux bind mounts must permit UID 1001 writes.
The current runtime image has no Git installation. npm server commands and Compose host ports bind
loopback by default. **There is no built-in authentication**: protect reads and writes with network
restrictions, authentication and HTTPS before connecting sensitive data or exposing a remote instance.
See [security](<SECURITY.md#data-sensitivity>) and [deployment conventions](<docs/ENGINEERING.md>).

A [local read-only static demo](<docs/ENGINEERING.md#演示构建>) can also be built. It has no HTTP API;
file-preview still works, while server saves, history and snapshots do not. Public demo deployment
remains unverified. No tag, image publication or deployment is part of this Unreleased work.

## Screenshots

**One service, its registered dependencies, and the evidence behind each relationship.**

![Dependency workbench with fictional data](<docs/assets/screenshots/workbench.png>)

| Review candidate scope | Preview a minimal JSON |
|---|---|
| ![Candidate review](<docs/assets/screenshots/review-scope.png>) | ![Local JSON preview](<docs/assets/screenshots/connect.png>) |

[Open the mobile relationship list](<docs/assets/screenshots/workbench-mobile.png>) ·
[System topology view](<docs/assets/screenshots/topology.png>) · [Business process catalog](<docs/assets/screenshots/processes.png>).

New workbench, candidate and connection screenshots were captured from this Unreleased runtime using
[fictional data](<examples/demo/topology.json>). The topology/process assets are older supporting material.
See [local acceptance and its limits](<docs/WORKBENCH-ACCEPTANCE.md>); screenshots are not an online deployment.

## Current boundaries

- **Review candidates, not failure predictions.** Effective path strength uses evidence verdicts and
  confidence. Missing confidence is `doubtful`; without `supports`, strength is at most `low`;
  `refutes` is a pending-review candidate, not an established dependency fact.
- **Bounded multi-path exploration.** Stronger effective paths win; equal strength prefers shorter,
  then stable IDs. Distance is the selected path length, not necessarily shortest graph distance.
  `paths` and `reviewFlags` retain alternatives. `trust` counts unique nodes, excluding focus.
  If `coverage.complete=false`, results are only the explored candidate lower bound.
- **Persistence is not a multi-user transaction.** Conditional Git version checks, commit-failure
  feedback and restore still have limitations. Restore bypasses normal topology validation and
  does not create an audit commit. Back up independently and coordinate writers.
- **You supply and maintain the evidence.** No automatic discovery, source-code verification or live
  monitoring. A successful shape check or confidence label is not a certification of correctness,
  security or legal compliance.

See [limitations](<docs/LIMITATIONS.md>) for remaining gaps and [upgrade notes](<docs/UPGRADING.md>)
for changed semantics. Local verification and hosted CI are recorded separately: the current `main`
commit has passed the hosted CI workflow (secret scan, validation and tests, production build), the
Docker build plus smoke test, and the Pages demo build. Passing CI is evidence about this repository,
not a correctness, security or deployment guarantee. The
[local acceptance record](<docs/WORKBENCH-ACCEPTANCE.md>) covers tested scope and remaining limits.

## Documentation

| Read next | Purpose |
|---|---|
| [Getting started](<docs/GETTING-STARTED.md>) | Minimal JSON and exact preview/storage boundaries |
| [Upgrade notes](<docs/UPGRADING.md>) | Unreleased behavior changes and compatibility |
| [Data model](<docs/DATA-MODEL.md>) | Fields, vocabularies and validation |
| [Governance](<docs/GOVERNANCE.md>) | Evidence semantics and human review |
| [HTTP API](<docs/API.md>) | Response fields and write conditions |
| [Limitations](<docs/LIMITATIONS.md>) | Remaining implementation and operational gaps |
| [Engineering](<docs/ENGINEERING.md>) · [Architecture](<docs/ARCHITECTURE.md>) | Commands, development and deployment |
| [Backstage interoperability](<docs/BACKSTAGE.md>) | Existing catalog import/export |
| [Releasing](<docs/RELEASING.md>) | Separate, explicitly authorized release checks |

Several deeper guides have Chinese bodies with English summaries. See the [documentation index](<docs/README.md>).

## Contributing

Follow [the contribution guide](<CONTRIBUTING.md>) and [engineering conventions](<AGENTS.md>).
Useful contributions include fictional-data reproductions, documentation corrections, edge-case tests
and safer persistence. Use fictional data in public reports; report security issues privately via
[the security policy](<SECURITY.md>). Community conduct is covered by [the code of conduct](<CODE_OF_CONDUCT.md>).
Chinese translations are available for [contributing](<CONTRIBUTING.zh-CN.md>), [security](<SECURITY.zh-CN.md>)
and [conduct](<CODE_OF_CONDUCT.zh-CN.md>). Issue and pull request templates are currently Chinese.

### Contributors

- [@skyzhao1223](<https://github.com/skyzhao1223>) — creator and maintainer

## Next priorities

- Improve atomic persistence, multi-writer conflict checks, restore validation and commit-failure feedback.
- Add automatic evidence-source integration examples and declared-versus-observed review reports.
- Explore multi-instance views and read-only sharing; complete English technical guides and verify public demo deployment.

These are directions, not capabilities already available. Release requirements should be proportionate
to a personal open-source project; an organisation-specific approval process is not a default prerequisite.

## Star history

<a href="https://star-history.com/#skyzhao1223/toposky&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=skyzhao1223/toposky&type=Date&theme=dark" />
    <img alt="Star History Chart" src="https://api.star-history.com/svg?repos=skyzhao1223/toposky&type=Date" width="600" />
  </picture>
</a>

## License

Code and fictional demo data are licensed under [Apache-2.0](<LICENSE>). Third-party attribution is
in [NOTICE](<NOTICE>); the [full production dependency inventory](<THIRD_PARTY_NOTICES.md>) includes
transitive and optional platform packages, including EPL, LGPL, Python-2.0 and CC-BY components.
License notices are bundled with distributable images and demos. Real instance data is not part of
this repository; its licensing and handling are the operator's responsibility.
