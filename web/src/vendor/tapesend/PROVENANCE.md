# Provenance

Unmodified copies of the TapeSend (TAP-10) reference module `@tapekit/send`:

- Source: https://github.com/TapeOutProtocol/TapeKit/tree/ebf861bced437b99f20b71deb1445340ea018206/send/module/src
- Files: bytes.js, content.js, index.js, keys.js, payload.js (chain.js is not included: it needs TapeKit's kernel, and our pages read the chain through the relayer)
- License: MIT, Copyright (c) 2026 TapeOutProtocol (see LICENSE in this folder)
- Dependencies, pinned to the versions the module declares: @noble/ciphers 2.4.0, @noble/curves 2.4.0, @noble/hashes 2.4.0
- Test vectors: web/test/tapesend-vectors.json is the module's test/vectors.json from the same revision

`index.d.ts` (types for TypeScript) is ours, not part of the upstream module.
