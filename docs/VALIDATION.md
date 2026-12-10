# Validation record / 验证记录

Date: 2026-12-11, Asia/Shanghai. This record describes checks executed for this repository, not inherited deployment claims.

## Native Windows Node

- Node.js v24.21.0, native Windows, no Docker/WSL/VM.
- `node scripts/test.mjs`: 187 tests, 186 pass, 0 fail, 1 skip. The skip is the gateway POSIX SIGTERM case; Windows EOF child/descendant cleanup tests ran. Counts include subtests and must not be added to overlapping package runs.
- `node scripts/smoke-offline.mjs`: passed using a generated default registry, gateway MCP initialize/catalog, actual describe schemas for all nine default offline modules, and synthetic supplied-text extraction. No example URL fetch or model invocation.
- `node --test test/installer/installer.test.mjs`: 20/20 pass in the final installer branch. Includes independent source-transcribed host scaffold fixture and actual three repository skills through a loopback HTTP mock.
- Configuration/browser-wrapper tests: 17/17 pass; launch lifecycle is mocked, not a real Chromium session.
- Retained module package tests: 128/128 pass. This overlaps the root run.
- Static checks cover local Markdown links, JSON, JS syntax and selected deployment-secret/path patterns. A clean static result is not security certification.

## Clean-copy / native Linux status

- A clean archive of Git-staged source was extracted without parent workspace files, dependencies, runtime state or credentials.
- Clean native Windows copy: static checker, 187 tests (186 pass / 0 fail / 1 POSIX skip), and generated-registry nine-module offline smoke all passed.
- Clean native Linux x86_64 copy: Node v24.21.0; static checker, 187 tests (186 pass / 0 fail / 1 non-Linux-only test skip), and the same nine-module smoke all passed. The POSIX SIGTERM test ran on Linux.
- Linux Node was provisioned only in a separate validation directory using the official HTTPS release archive and exact SHASUMS256 entry. Archive SHA-256: fd8e59d5a511510f6a298afb548f18c7d2b1be404d8b4a27d94fbe49f56cb2d6. It is not bundled into this repository or installed into the production ARTEX service.
- The first Linux run exposed too-short injected mock deadlines on a loaded host (8 failures). Tests were corrected to wait for actual protocol-stage PID markers and use bounded scheduling headroom. Error-code, deadline, no-replay and process-cleanup assertions remain; production 12/60/90-second limits and gateway source did not change. The corrected full Linux run passed.
- The source archive tested on Linux had SHA-256 6cbdeb28c2832fd8ead21dbe4e98cc03d439034bedb02fa2933ef35b982f850a. Subsequent edits only add bilingual navigation/install wording and this validation record; use Git for final content identity.
- Validation services completed and no user audit, online browser, RPC request or real model call was started. Native toolchain or browser execution is not implied by these Node-only tests.

## Explicit exclusions

No production ARTEX management mutation, live model call, real-target audit, transaction signing/broadcast, live RPC chain verification, native Solidity/Forge/Medusa execution, browser download or real Chromium launch is part of this repository verification. Test API endpoints are loopback mocks. Original host model profiles, prompts, tasks, uploads and database state are not copied into the repository.

A native Linux source-only validation, when recorded, checks repository portability and tests only. It does not establish namespace isolation, sandbox effectiveness, external executable versions, archive RPC availability, authorization scope or actual auditing completeness. Optional dependencies remain independently provisioned and reviewed by the operator.

See [security](SECURITY.md), [dependencies](DEPENDENCIES.md), [references](REFERENCES.md) and [installation](INSTALL-ARTEX.md) for boundaries and prerequisites.
