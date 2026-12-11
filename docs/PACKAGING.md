# Source-only release packaging

ARTEX Web3 0.2.0 ships as a deterministic USTAR archive inside one gzip member. The packager and unpacker use only Node.js builtins; Node 24.x or 26.x is required. They do not call tar, npm, external binaries, Docker, WSL, models, network services or lifecycle hooks. The root [package metadata](<../package.json>) remains private; this is a source distribution, not an npm publish workflow.

## Create a release

Run the [packager](<../scripts/package-addon.mjs>) from a complete, reviewed checkout:


```sh
node scripts/package-addon.mjs --out /absolute/releases/artex-web3-0.2.0.tar.gz
```

The output parent must already exist. The archive leaf must not exist, even as a directory or symlink. Every parent component is checked with lstat; symlinks and Windows junctions are refused. The source root is derived from the script location, not the shell's current directory. Existing output is never overwritten, and there is no force option. Success prints JSON with the absolute output path, version, entry count, byte length and full compressed-file SHA-256. Errors go to stderr and exit nonzero; no archive is left when validation fails before writing.

The fixed archive root is artex-web3-0.2.0/. Paths use portable ASCII names and USTAR name/prefix fields; paths that require PAX/GNU extensions are rejected. Entries are sorted by byte order; UID, GID and mtime are zero, owner names are empty, directory modes are 0755 and regular-file modes are 0644. The gzip timestamp is zero and its OS field is 255. Identical source bytes and paths produce identical archives with the same Node/zlib implementation, regardless of source timestamps or permission bits. Reproducibility across different zlib versions is not promised. Build from a quiescent checkout; the tool checks individual file identity/changes but does not take an atomic repository snapshot.

## Included source and exclusions

The explicit root-directory allowlist is bin, lib, runtime, gateway, modules, skills, integrations, config, schemas, scripts, test, docs, toolchains, presets, prompts, provenance and examples. The examples directory includes the offline-text fixtures consumed by the packaged smoke command. The required root files are [package.json](<../package.json>), [LICENSE](<../LICENSE>), [NOTICE](<../NOTICE>), [README.md](<../README.md>), [README.en.md](<../README.en.md>), [manifest.json](<../manifest.json>), [CHANGELOG.md](<../CHANGELOG.md>), [CONTRIBUTING.md](<../CONTRIBUTING.md>) and [.gitignore](<../.gitignore>). Missing required metadata or a name/version other than artex-web3 0.2.0 fails the build.

Files are discovered from the filesystem, including new files that have not been git added. Git is not required and the tracked-file list is not used. Root directories outside the allowlist, including CI configuration, are excluded. At every depth, exclusions remove .git, .github, .artifacts, .runtime, .state, node_modules, dist, build, target, coverage, __pycache__, .cache, log/logs, tmp/temp, .env and .env.*, *.local.json, logs, temporary/backup files, Python bytecode, archives and common compiled/native binary extensions. Known ELF/PE/Mach-O/WASM signatures under other extensions are rejected. Symlinks, junctions and special source files are rejected rather than followed. This filter is not a secret scanner: the release author must review the allowlisted source before distribution.

The package contains configuration examples and the configuration generator. It does not contain a generated host registry/MCP configuration with machine-specific absolute paths, private installation state, tokens, model credentials, runtime state or bundled optional native dependencies. Generate the registry and host MCP configuration after unpacking, on the machine where ARTEX executes. Optional native dependencies and browser/toolchain prerequisites must be installed and configured separately; see [dependencies](<DEPENDENCIES.md>), [host compatibility](<HOST-COMPATIBILITY.md>) and [ARTEX integration](<INSTALL-ARTEX.md>).

## Verify and unpack

Use the [unpacker](<../bin/unpack-addon.mjs>) obtained from a trusted local checkout to validate a received archive. Extracting with a general-purpose archive tool does not perform this release format's exact-manifest verification.

```sh
node bin/unpack-addon.mjs --archive /absolute/releases/artex-web3-0.2.0.tar.gz --out /absolute/addons/NEW-DIRECTORY
```

NEW-DIRECTORY must not exist, including an empty directory, regular file, dangling symlink or junction; its parent must already exist and have no symlink/junction ancestors. The single archive root is removed, so the extracted source files sit directly inside NEW-DIRECTORY. Output paths may be relative to the working directory, while the packager's output archive path must be absolute. Windows callers must use Windows paths with a drive letter rather than the POSIX placeholders shown above.

When a complete archive SHA-256 has been obtained through a separately trusted channel, optionally pin it before decompression:

```sh
node bin/unpack-addon.mjs --archive /absolute/releases/artex-web3-0.2.0.tar.gz --out /absolute/addons/NEW-DIRECTORY --sha256 TRUSTED_64_HEX_DIGEST
```

The hash must contain exactly 64 hexadecimal characters. Omitting it still checks gzip CRC, every USTAR header checksum and the complete per-entry manifest. The JSON unpack receipt states whether the external digest was supplied and verified. A digest mismatch leaves the output leaf absent.

Before creating the output leaf, the unpacker fully validates:

- The compressed file, complete decompressed tar and each entry are bounded by 100,000,000 bytes; tar headers, manifest and padding count toward the decompressed limit. At most 10,000 tar entries are accepted, including the release root and checksum manifest.
- Exactly one canonical gzip member is accepted, including CRC/size trailer verification. Concatenated gzip members, optional gzip header fields, trailing data, truncated streams and oversized decompression are rejected.
- USTAR checksums, magic/version, octal fields, zero UID/GID/mtime/device fields, 0755/0644 modes, empty owner/link/extension fields, zero file padding and exactly two terminal zero blocks are required. This is deliberately a strict release-format reader, not a generic tar extractor.
- Only regular files and directories are accepted. Hardlinks, symlinks, devices, FIFOs, GNU/PAX extension types and unknown types are rejected.
- All paths must be under the fixed release root, with explicit parent directories. Absolute paths, dot or dot-dot components, empty components, backslashes, embedded NULs/nonzero bytes after tar text terminators, non-ASCII names, Windows device names, colons/alternate streams, trailing dots/spaces, invalid characters, duplicate paths and Windows case collisions are rejected.
- The generated package-checksums.json must byte-match the canonical manifest for the exact payload path/type/size/SHA-256 set. The manifest lists every source file and directory; directories use size zero and SHA-256 of empty bytes. The fixed root and manifest itself are excluded to avoid self-reference. Missing, extra or modified entries fail; the required root metadata, README files, version and private-package flag are checked independently.

The unpacker creates directories and files exclusively, normalizes their modes and never executes package hooks, installs dependencies or registers MCPs. A write failure removes only entries created by the current attempt, checking their identities and refusing recursive deletion of replacement paths. If cleanup finds a changed or nonempty path, it retains it and reports manual review is needed. Work in a parent directory controlled by your user: Node's portable path-based APIs do not provide an OS-level lock against a hostile process changing parent directories between checks, and sudden termination may leave partial output.

After reviewing the source, run configuration on the target execution host, for example:

```sh
cd /absolute/addons/NEW-DIRECTORY
node bin/artex-web3.mjs configure --config config/offline.example.json --out /absolute/private/NEW-CONFIG-DIRECTORY
```

Use the target host's native absolute paths for the registry, Node executable and source root. Package/unpack checks establish neither ARTEX API compatibility nor successful real-host installation. Installation remains a separate plan/review/apply action.

## Repeatable distribution check

Run `node scripts/verify-distribution.mjs` or `npm run verify:distribution` from the checkout. It creates only an owned temporary directory, packages the actual source, unpacks a fresh copy, runs static checks, generates the default private config, runs the stat-only doctor and performs actual offline MCP discovery/calls. It removes its own temporary directory afterward. It does not use management credentials, mutate ARTEX, contact RPC endpoints, start native analyzers or run models. Run the root tests separately with `npm test`; CI runs both commands. A checked-in workflow is not proof that hosted CI has run.

## Integrity boundary and regression tests

Release SHA-256 values, USTAR checksums, gzip CRC and the bundled per-path hashes establish integrity only. They are not signatures, publisher identity, trusted provenance, an SBOM or supply-chain authentication. Someone who can replace both the payload and bundled manifest can recompute all of them. An external full-file digest is useful only when the expected digest and the verifier were obtained from a trusted source. The extracted code and optional dependencies still require review before execution.

The [package tests](<../test/package/package.test.mjs>) run entirely with Node builtins:

```sh
node --test test/package/package.test.mjs
```

They cover deterministic byte roundtrips across file-size/padding boundaries, new filesystem source files, USTAR long names, exclusions, an independent USTAR fixture, header/payload/manifest tampering, missing/extra paths, unsafe paths and Windows collisions, links/extensions, gzip framing/CRC/truncation, size and entry caps, overwrite rejection, external hashes, symlink/junction parents, injected extraction write failure cleanup and a real CLI roundtrip without lifecycle execution. POSIX permission readback is checked only on POSIX; Windows verifies encoded tar modes and native junction refusal. These tests do not run optional native dependencies or a real ARTEX host.
