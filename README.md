# DeWEB Launchpad

Free static-site hosting on **X Layer DeWEB**. Pick a folder, sign one message with your wallet (free), and your site is written 100% on chain at `https://10-2-101.tapekit.org/<your-name>/`. A **TapeOut circuit** decides every launch and update; a relayer pays the gas.

Built for **X Layer TapeOut Accelerate** (OKX Build X Series).

## Live links

| What | Link |
|---|---|
| Launchpad (the app) | https://10-2-101.tapekit.org/launchpad/ |
| Front page | https://10-2-101.tapekit.org/ |
| Example site | https://10-2-101.tapekit.org/freshdiet/ |
| Relayer status (live JSON) | https://deweb-relayer.duckdns.org/v2/status |
| DeWEB name | `10.2.101.tape` |
| Source code | https://github.com/Sixtus6/deweb-launchpad |

The Launchpad website itself (`launchpad/`) was launched **through the Launchpad**, like any user's site.

## Submission facts

| | |
|---|---|
| Network | X Layer mainnet, chain ID `196` |
| Processor | [`0x73153e5fd2Acac604D49d6ca9fea27b750718F22`](https://www.oklink.com/x-layer/address/0x73153e5fd2Acac604D49d6ca9fea27b750718F22) (processor #101) |
| Circuit ID | **`10`** |
| Launchpad contract | [`0x4F30F16cAd309Ba59dCfF3971A8e43B9A2F8C16b`](https://www.oklink.com/x-layer/address/0x4F30F16cAd309Ba59dCfF3971A8e43B9A2F8C16b) |
| DeWEB container (circuit #10's ERC-6551 account) | [`0x985221C6757805a67DA97b727D3d62de02fBDD79`](https://www.oklink.com/x-layer/address/0x985221C6757805a67DA97b727D3d62de02fBDD79) |
| TapeOut and ecosystem features used | NAND transistors (ERC-1155), `tapeout` to an ERC-721 circuit, on-chain `eval`, ERC-6551 container, DeWEB SiteRegistry, DomainBinding (`.tape` name), TapeKit gateway (`tapekit.org`) |

## The problem

Putting a site on DeWEB needs an opened container (**0.08 OKB**), OKB for gas on every write, and a wallet that can sign many transactions. Most people have none of that.

## How it works

One shared container holds every site, one folder per wallet. The Launchpad contract owns the circuit NFT, and with it the container, so only the contract can write files, and only after the circuit says YES.

```
  website (on chain, /launchpad/)
     |  1. checks the files, builds a Merkle root of them
     v
  user's wallet  -- 2. signs an EIP-712 message: folder name + Merkle root (free, no gas)
     |
     v
  relayer (off chain, pays gas)  -- 3. re-checks everything, then sends:
     |
     v
  Launchpad contract  0x4F30...C16b
     |  4. verifies the signature, builds 7 input bits
     |  5. asks circuit #10:  processor.eval(10, inputs)  -> YES / NO + reason
     |  6. writes each file only if it matches the signed Merkle root (24,000-byte chunks)
     v
  SiteRegistry -> container 0x9852...DD79 -> https://10-2-101.tapekit.org/<folder>/
```

**The relayer cannot cheat.** It can only deliver what the user signed: the contract checks the signature, the circuit's decision, and every file against the signed Merkle root. It cannot change a file, pick another folder, or skip the circuit. After the upload, the relayer reads every file back from the chain and compares it with the signed fingerprint (`"verified": true`).

**Every decision is public.** The contract emits a `Decision` event for every YES and NO, with the reason.

## The circuit (ID 10)

The launch rule is a circuit of **67 NAND gates**, built in Solidity (`contracts/script/RuleCircuit.sol`) and taped out on processor #101.

**7 inputs** (one byte; the contract fills them in from on-chain state):

| Bit | Input |
|---|---|
| 0 | `isUpdate`: 1 = update an existing site, 0 = new launch |
| 1 | `sigValid`: the EIP-712 signature is from the user |
| 2 | `hasSite`: this wallet already has a site |
| 3 | `folderTaken`: someone else owns this folder name |
| 4 | `ownsFolder`: this wallet owns this folder |
| 5 | `dailyCapHit`: today's launch limit is reached |
| 6 | `updateCapHit`: today's update limit for this site is reached |

**4 outputs:** bit 0 = allow, bits 1–3 = reason.

| Reason | Meaning |
|---|---|
| 0 | allowed |
| 1 | bad signature |
| 2 | this wallet already has a site (one free site per wallet) |
| 3 | folder name taken |
| 4 | daily launch limit reached |
| 5 | update: wallet does not own this folder |
| 6 | update: daily update limit reached |

All 128 input combinations are listed in [`contracts/circuit/truth-table.csv`](contracts/circuit/truth-table.csv), and `contracts/script/VerifyCircuit.s.sol` checks every one of them against the on-chain circuit. The plain-Solidity reference rule is in `contracts/script/Rule.sol`.

**Check it yourself** (needs [Foundry](https://book.getfoundry.sh/)):

```bash
# a valid launch from a wallet with no site: allowed -> 0x01
cast call 0x73153e5fd2Acac604D49d6ca9fea27b750718F22 "eval(uint256,bytes)(bytes)" 10 0x02 --rpc-url https://rpc.xlayer.tech

# a "cheater": valid signature, but the wallet already has a site -> 0x04 (NO, reason 2)
cast call 0x73153e5fd2Acac604D49d6ca9fea27b750718F22 "eval(uint256,bytes)(bytes)" 10 0x06 --rpc-url https://rpc.xlayer.tech

# the Launchpad contract owns circuit #10 (and with it the container)
cast call 0x73153e5fd2Acac604D49d6ca9fea27b750718F22 "ownerOf(uint256)(address)" 10 --rpc-url https://rpc.xlayer.tech
```

## On-chain addresses (X Layer mainnet, chain 196)

**Ours**

| | Address |
|---|---|
| Launchpad contract | [`0x4F30F16cAd309Ba59dCfF3971A8e43B9A2F8C16b`](https://www.oklink.com/x-layer/address/0x4F30F16cAd309Ba59dCfF3971A8e43B9A2F8C16b) |
| Circuit | ID `10` on processor #101 |
| Container (ERC-6551) | [`0x985221C6757805a67DA97b727D3d62de02fBDD79`](https://www.oklink.com/x-layer/address/0x985221C6757805a67DA97b727D3d62de02fBDD79) |
| Relayer wallet (pays gas) | [`0xA289Fe0f01f72ed9De9A14C6487C8fc50ABc3114`](https://www.oklink.com/x-layer/address/0xA289Fe0f01f72ed9De9A14C6487C8fc50ABc3114) |
| Launcher wallet (deployer, Launchpad admin, owns `launchpad/`) | [`0x2ff3a4b08c4ccfa0a26933cfee30c0b12ac49b22`](https://www.oklink.com/x-layer/address/0x2ff3a4b08c4ccfa0a26933cfee30c0b12ac49b22) |

**TapeOut and DeWEB contracts we use**

| | Address |
|---|---|
| Processor #101 | [`0x73153e5fd2Acac604D49d6ca9fea27b750718F22`](https://www.oklink.com/x-layer/address/0x73153e5fd2Acac604D49d6ca9fea27b750718F22) |
| Processor #101 transistors (NAND, ERC-1155) | [`0xBf0B72e195Ea4FC40E8d474dA1B579601100ae54`](https://www.oklink.com/x-layer/address/0xBf0B72e195Ea4FC40E8d474dA1B579601100ae54) |
| TapeOut factory | [`0x1f09DAeFA827f02CBb40967cc91b259763760761`](https://www.oklink.com/x-layer/address/0x1f09DAeFA827f02CBb40967cc91b259763760761) |
| Container opener | [`0x536adD8F30f03b69f6fbF29d425A816A0dC50106`](https://www.oklink.com/x-layer/address/0x536adD8F30f03b69f6fbF29d425A816A0dC50106) |
| DeWEB SiteRegistry | [`0xd6EFb7adCc9c83dC4924Ad56f6a8E4e969b9ADB6`](https://www.oklink.com/x-layer/address/0xd6EFb7adCc9c83dC4924Ad56f6a8E4e969b9ADB6) |
| DeWEB DomainBinding | [`0x68809Fd2fb343aA57D0aeB7f33Defe477c9666f9`](https://www.oklink.com/x-layer/address/0x68809Fd2fb343aA57D0aeB7f33Defe477c9666f9) |
| DeWEB hub | [`0xe61A9C7213a6Aa616C246a2B569e555B417b25ee`](https://www.oklink.com/x-layer/address/0xe61A9C7213a6Aa616C246a2B569e555B417b25ee) |

## Mainnet transactions

**Setup** (sent by the launcher wallet with the Foundry scripts in `contracts/script/`)

| Step | Script | Transaction |
|---|---|---|
| Mint 67 NAND transistors | `TapeOutCircuit.s.sol` | [`0x2ece364e…a760ee`](https://www.oklink.com/x-layer/tx/0x2ece364ece39a4bd55dd6dfa9a1edce95afa7dd4d7a625354cb9e41f15a760ee) |
| Tape out the circuit (circuit #10) | `TapeOutCircuit.s.sol` | [`0x481d88fc…585154`](https://www.oklink.com/x-layer/tx/0x481d88fc50b335ed443b28c3248e4b435ddccd379f4f248fc167e5f677585154) |
| Open the container (0.08 OKB) | `OpenContainer.s.sol` | [`0x1d0f81ff…3b97e3`](https://www.oklink.com/x-layer/tx/0x1d0f81ffb969b859dd049da67d0984ff4458b70494d449d00b99ac81f63b97e3) |
| Bind the name `10.2.101.tape` | `BindName.s.sol` | [`0xf239506b…17ca8d`](https://www.oklink.com/x-layer/tx/0xf239506b8d090f2dd53e2b8aee7d05cbf47eac47afbf2e570edc0d45aa17ca8d) |
| Publish the front page (`index.html`) | `PublishRoot.s.sol` | [`0x94ac4d01…71fea6`](https://www.oklink.com/x-layer/tx/0x94ac4d0150e3aa5e8cada0a937b90f900b19bed3f4cc7f1890a673c63c71fea6) |
| Deploy the Launchpad contract | `DeployLaunchpad.s.sol` | [`0x266f3b93…f05dc1`](https://www.oklink.com/x-layer/tx/0x266f3b9316bb341916d9627216b59f4260b726e1af06f2abd8dfdad854f05dc1) |
| Hand circuit #10 to the Launchpad | `HandOverCircuit.s.sol` | [`0x00df1c4a…11c723`](https://www.oklink.com/x-layer/tx/0x00df1c4a4db88b4f0f1a956f14178e779318162c0e2e553a2e939468da11c723) |

**Sites launched through the Launchpad**

| Site | Step | Transaction |
|---|---|---|
| `hello/` (first site, sent with `PublishSite.s.sol`) | circuit decision (`submit`) | [`0x5d48d131…7e6fc2`](https://www.oklink.com/x-layer/tx/0x5d48d131abaf4b1960d9054a0c20b63f232141c8167e9a8f9162eeb4127e6fc2) |
| | write `index.html` | [`0x282f0c06…be2cb03`](https://www.oklink.com/x-layer/tx/0x282f0c0635bbcd2244d968f29882dd7a13a1d4d8f44cbeac6fc96fbb8be2cb03) |
| | publish (`finish`) | [`0x0850fcbc…0409ab`](https://www.oklink.com/x-layer/tx/0x0850fcbcda0f08214a04d7f0185cf56c8144651dac5bb1ae2237c480b20409ab) |
| `hello/` update through the relayer | circuit decision | [`0x660a6a4c…73d002b`](https://www.oklink.com/x-layer/tx/0x660a6a4c3bf884a476726a24486ec02ff71aff3886cefb89319ca396673d002b) |
| `launchpad/` (this app, launched through itself) | circuit decision | [`0x09e6f5a2…eb49f302`](https://www.oklink.com/x-layer/tx/0x09e6f5a208fff798488a2f4d37c9b80269939434e255be6ff77353d0eb49f302) |
| | write `app.js` (4 chunks) | [`0xeceb61bb…`](https://www.oklink.com/x-layer/tx/0xeceb61bb364d3f06bc4979c44d1c7e04c0df0cb21d8dd3053690da24a7496d39), [`0x603133f7…`](https://www.oklink.com/x-layer/tx/0x603133f7176f704a8f26d4b768bd7fcc749c240fda142b36e005e8326a1756eb), [`0xf2526a55…`](https://www.oklink.com/x-layer/tx/0xf2526a55943791cf7dd6ac482300ee4ae2949e4a0ba8295805a58ef3c52f7f7f), [`0xe7eb113a…`](https://www.oklink.com/x-layer/tx/0xe7eb113ac1973b69b13497d7d654522aed9ee0349a3ea058dee5375db1a80b29) |
| | write `index.html`, `style.css` | [`0x64de7ab7…`](https://www.oklink.com/x-layer/tx/0x64de7ab72e1f80ce65816f9aa69f934e5248278b84529213c77ba55f42d8a4b2), [`0xbd9c27fe…`](https://www.oklink.com/x-layer/tx/0xbd9c27fef955c5f6c54b824a64a3c11138663f514fb374513845d1d363763803) |
| | publish (`finish`) | [`0xab42f605…3c1e6bdb`](https://www.oklink.com/x-layer/tx/0xab42f60509fc606513701f44e68148fe4f643635f40eab779fb9077a3c1e6bdb) |
| `launchpad/` update (Disconnect button) | circuit decision | [`0xf8900517…0a84e98`](https://www.oklink.com/x-layer/tx/0xf89005175a5e24877e07cfb5acfe3450d26c95b4136b556188f84a88a0a84e98) |
| | publish (`finish`) | [`0x368094f6…07a91802`](https://www.oklink.com/x-layer/tx/0x368094f627e2b378472038203c971d27cbd67c1019a315900d773f0807a91802) |

Fees paid during setup, as read from the contracts on mainnet before sending: container opening 0.08 OKB, tapeout 0.0013 OKB, protocol fee 0.00066 OKB, NAND 0.000001 OKB each, name binding free. Gas price on every setup transaction: 0.02 gwei.

## Limits

| Limit | Value | Enforced by |
|---|---|---|
| Sites per wallet | 1 (free) | circuit (reason 2) |
| New launches per day (all users) | 10, resets 00:00 UTC | circuit (reason 4) |
| Updates per site per day | 5 | circuit (reason 6) |
| Site size | 500,000 bytes | website, relayer, and the contract at `submit` and during upload |
| Files per site | 100 | website and relayer |
| File content | no scripts, styles, fonts or images loaded from other servers (TapeKit purity rules) | website and relayer |
| Relayer requests | 30 per 10 minutes per IP | relayer |

## Safety: read before use

- **Not audited.** Nothing here has had a security review. Do not treat it as production-safe.
- **The TapeOut factory is upgradeable,** so the base contracts can change outside our control.
- **Admin role:** the launcher wallet can call `handBack` (return the circuit NFT, and with it the container) or `renounceAdmin` (give up the role for good). It cannot write files without the circuit.
- **One shared web address:** every site lives under `10-2-101.tapekit.org`, so sites share a browser origin. Public pages only: never publish pages that ask for wallets, passwords or secrets.
- **The relayer is the one off-chain part.** If it is down or out of OKB, nobody can launch, but every published site stays live on chain.

## Built with

| Part | Tools |
|---|---|
| Circuit and contracts (`contracts/`) | Solidity 0.8.24 (`evm_version = cancun`), Foundry, OpenZeppelin `MerkleProof`, forge-std; 25 Foundry tests |
| Relayer (`relayer/`) | Node 20, TypeScript, Express, viem, Vitest (48 tests); Docker, deployed with Coolify; HTTPS domain from DuckDNS |
| Website (`web/`) | TypeScript, esbuild (one bundle, no outside scripts or fonts), EIP-1193 wallets (OKX Wallet first), EIP-712 signing |
| TapeOut / DeWEB | processor #101, `tapeout`, `eval`, ERC-6551 container, SiteRegistry, DomainBinding, TapeKit gateway |
| Reused code (MIT) | TapeKit purity rules, deweb-cli content-type table. See `relayer/THIRD_PARTY_NOTICES.md` and `web/THIRD_PARTY_NOTICES.md` |

## Run it yourself

```bash
git clone https://github.com/Sixtus6/deweb-launchpad.git
cd deweb-launchpad
```

**Contracts**

```bash
cd contracts
forge build
forge test
forge script script/BuildCircuit.s.sol      # rebuilds circuit/rule.netlist.hex and circuit/truth-table.csv
```

The mainnet scripts run in this order: `CheckNetwork` → `TapeOutCircuit` → `VerifyCircuit` → `OpenContainer` → `BindName` → `PublishRoot` → `DeployLaunchpad` → `HandOverCircuit` → `PublishSite`.

**Relayer**

```bash
cd relayer
cp .env.sample .env          # add RELAYER_PRIVATE_KEY (a dedicated wallet with a little OKB)
npm install
npm test
npm run dev                  # http://localhost:8000/v2/status
```

In production it runs from `relayer/Dockerfile`. Keep `RELAYER_PRIVATE_KEY` a runtime-only secret, and run a single copy: one queue keeps the wallet's transactions in order.

**Website**

```bash
cd web
npm install
npm run dev                                                   # http://localhost:5173, uses a local relayer
rm -rf dist && RELAYER_URL=https://your-relayer/v2 npm run build   # production build in web/dist
```

**Launch a folder from Terminal** (signs with a Foundry keystore account)

```bash
cd relayer
npx tsx scripts/launch-folder.ts --dir <folder> --folder <name> --user <address> --sign-with <foundry-account> --relayer https://deweb-relayer.duckdns.org/v2
```

## Repository layout

```
contracts/   Launchpad.sol, the circuit builder, Foundry scripts and tests
  circuit/     rule.netlist.hex (67 gates), truth-table.csv (128 rows)
  site-root/   the front page published at 10-2-101.tapekit.org/
relayer/     Express + TypeScript service that pays gas; shared site checks in src/lib/site/
web/         the Launchpad website (bundled with esbuild, published on chain at /launchpad/)
```

## License

MIT. See [`LICENSE`](LICENSE). Third-party notices: [`relayer/THIRD_PARTY_NOTICES.md`](relayer/THIRD_PARTY_NOTICES.md), [`web/THIRD_PARTY_NOTICES.md`](web/THIRD_PARTY_NOTICES.md).
