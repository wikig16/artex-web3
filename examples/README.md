# Synthetic examples / 合成示例

All examples in this directory are synthetic and are never authorization for a real target.

本目录只包含合成数据，不代表真实项目、链状态或审计结论。

- [Offline text](offline-text.txt): candidates for the offline extractor. The address is deliberately repetitive. A candidate is not proof.
- To expose the pack, generate a local registry using the root configuration CLI and add its gateway command to ARTEX. See [installation](../docs/INSTALL-ARTEX.md).
- Call gateway `catalog`, then `describe` for the required module. Use the returned actual `inputSchema`; do not infer arguments from a tool name.
- No example asks for wallet keys, signing, broadcasting, a real-site scan, a historical fork or an automatic project dependency download.

A full mocked integration smoke test is provided by `node scripts/smoke-offline.mjs`. It starts only the offline extractor and closes the owned gateway afterward; it never fetches the example URL.
