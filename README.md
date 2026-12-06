# DeWEB Launchpad

Free static-site hosting on **X Layer DeWEB**. Pick a folder, sign one message with your wallet (free), and your site is written 100% on chain at `https://10-2-101.tapekit.org/<your-name>/`. A **TapeOut circuit** decides every launch and update; a relayer pays the gas.

Need more? **Pro** (0.05 OKB per 30 days, paid on chain) gives sites up to 1 MB and 10 updates a day. **Dedicated** gives a customer their own circuit and container. The main page also has a **Contact us** form whose messages are encrypted in the browser and delivered on chain through **TapeSend**, so only the owner can read them.

**What you can do on the Launchpad page**

- **Preview your site before launching.** Pick a folder and see it running in a sealed frame, on desktop or phone width. Nothing is uploaded or signed until you launch.
- **Launch or update for free.** One wallet signature (no gas); the relayer pays and the circuit decides.
- **Upgrade to Pro** from the same page, paid in OKB from your wallet.
- **Share on X** after a launch: a ready-made post with your link and the on-chain proof.
- **Collect to treasury** (owner only): sweep Pro payments from the contract to the treasury wallet in one click.

Built for **X Layer TapeOut Accelerate** (OKX Build X Series).

## Live links

| What | Link |
|---|---|
| Launchpad (the app) | https://10-2-101.tapekit.org/launchpad/ |
| Main page (plans and Contact us) | https://10-2-101.tapekit.org/ |
| Example sites | https://10-2-101.tapekit.org/freshdiet/ · a game: https://10-2-101.tapekit.org/stacker/ · a 740 KB Pro site: https://10-2-101.tapekit.org/pro-gallery/ |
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
| Launchpad contract (live, v2 with Pro) | [`0x8385eA7f8040636Df7A112365b95C38D1880e903`](https://www.oklink.com/x-layer/address/0x8385eA7f8040636Df7A112365b95C38D1880e903) |
| Launchpad v1 (retired; v2 still reads its records) | [`0x4F30F16cAd309Ba59dCfF3971A8e43B9A2F8C16b`](https://www.oklink.com/x-layer/address/0x4F30F16cAd309Ba59dCfF3971A8e43B9A2F8C16b) |
| DeWEB container (circuit #10's ERC-6551 account) | [`0x985221C6757805a67DA97b727D3d62de02fBDD79`](https://www.oklink.com/x-layer/address/0x985221C6757805a67DA97b727D3d62de02fBDD79) |
| Contact us circuits | inbox **#11**, mailroom **#12** (1 NAND each, on processor #101) |
| TapeOut and ecosystem features used | NAND transistors (ERC-1155), `tapeout` to an ERC-721 circuit, on-chain `eval`, ERC-6551 containers, DeWEB SiteRegistry, DomainBinding (`.tape` name), TapeKit gateway (`tapekit.org`), **TapeSend** (DeWEB Hub, TAP-10 sealed messages) |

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
  Launchpad contract v2  0x8385...e903
     |  4. verifies the signature, builds 7 input bits
     |  5. asks circuit #10:  processor.eval(10, inputs)  -> YES / NO + reason
     |  6. writes each file only if it matches the signed Merkle root (24,000-byte chunks)
     v
  SiteRegistry -> container 0x9852...DD79 -> https://10-2-101.tapekit.org/<folder>/
```

**The relayer cannot cheat.** It can only deliver what the user signed: the contract checks the signature, the circuit's decision, and every file against the signed Merkle root. It cannot change a file, pick another folder, or skip the circuit. After the upload, the relayer reads every file back from the chain and compares it with the signed fingerprint (`"verified": true`).

**Every decision is public.** The contract emits a `Decision` event for every YES and NO, with the reason.

**Big sites keep going.** A 1 MB site is about 40 transactions. The public X Layer RPC is served by several nodes, and one can be a block behind the node that confirmed the last chunk; a check there sees old state. The relayer therefore waits until its node has the last block, and retries a failed check (1 to 5 seconds) before it gives up. Nothing is sent until a check passes, so retries cost no gas.

## Plans

| Plan | What you get | Status |
|---|---|---|
| **Free** (default) | One site per wallet, up to 500 KB, 5 updates a day, at `10-2-101.tapekit.org/your-name/`. We pay the gas. | Live |
| **Pro** | Sites up to 1 MB and 10 updates a day, same link. **0.05 OKB per 30 days**, paid from your wallet on the Launchpad page; we still pay the gas. Back to Free limits when it ends. | Live |
| **Dedicated** | Your own circuit, container and `.tape` name: nothing shared, so wallet apps are fine, plus your own TapeSend inbox. We set it up with the scripts in `contracts/script/` and hand you the NFT. | Available on request: 0.08 OKB container fee + setup |

**How Pro works on chain.** `buyPro(user, periods)` on the v2 contract takes exactly 0.05 OKB per 30-day period (up to 12) and extends from the current expiry. For a Pro wallet the contract only changes the size limit and the update limit it feeds the circuit; circuit #10 still makes every decision.

**Where the money goes.** Payments stay in the contract until `withdraw()` is called. Anyone may call it, but it always pays the fixed treasury [`0x4b1c417C9C615dC1123B9aDB8143364A17F8A18E`](https://www.oklink.com/x-layer/address/0x4b1c417C9C615dC1123B9aDB8143364A17F8A18E) (set at deploy, cannot change). The treasury wallet sees a **Collect to treasury** button on the Launchpad page. Collecting in one step, instead of forwarding each payment, means a purchase can never fail because a transfer did.

## Contact us (TapeSend)

Visitors write on the main page. No wallet or OKB is needed, and nobody on the way can read the message.

```
  main page (on chain)        the browser seals the message to the inbox key (TapeSend: X25519 + XChaCha20-Poly1305)
     |  POST /v2/contact      the relayer checks only the outside: TapeSend v2, sealed, size, spam limits
     v
  relayer --send()--> DeWEB Hub 0xe61A...25ee    from the mailroom container (circuit #12, held by the relayer)
                         |                        to the inbox container   (circuit #11, held by the owner)
                         v
  inbox page (runs only on the owner's computer): wallet signature -> key -> open and read
```

- **Two containers, on purpose.** The Hub only lets a container's *holder* send, and only lets an ordinary *wallet* publish an inbox key, which then works only while that wallet holds the inbox. So the inbox stays with the owner's wallet, and the relayer sends from its own mailroom.
- **The relayer cannot read messages.** It never has the key; it only delivers sealed bytes and pays the gas.
- **Official code.** Sealing and opening use the TapeSend reference module `@tapekit/send` (MIT), copied unmodified into `web/src/vendor/tapesend/` and tested against TapeSend's official test vectors (`web/test/`).
- **Replies** go through the contact the visitor leaves (Telegram, X or email), because visitors have no container to receive on.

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
| 6 | `updateCapHit`: today's update limit for this site is reached (5 a day, 10 for a Pro wallet) |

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
| Launchpad contract v2 (live: holds circuit #10, sells Pro) | [`0x8385eA7f8040636Df7A112365b95C38D1880e903`](https://www.oklink.com/x-layer/address/0x8385eA7f8040636Df7A112365b95C38D1880e903) |
| Launchpad contract v1 (retired) | [`0x4F30F16cAd309Ba59dCfF3971A8e43B9A2F8C16b`](https://www.oklink.com/x-layer/address/0x4F30F16cAd309Ba59dCfF3971A8e43B9A2F8C16b) |
| Treasury (receives Pro payments; the owner's OKX wallet) | [`0x4b1c417C9C615dC1123B9aDB8143364A17F8A18E`](https://www.oklink.com/x-layer/address/0x4b1c417C9C615dC1123B9aDB8143364A17F8A18E) |
| Circuit | ID `10` on processor #101 |
| Container (ERC-6551) | [`0x985221C6757805a67DA97b727D3d62de02fBDD79`](https://www.oklink.com/x-layer/address/0x985221C6757805a67DA97b727D3d62de02fBDD79) |
| Relayer wallet (pays gas) | [`0xA289Fe0f01f72ed9De9A14C6487C8fc50ABc3114`](https://www.oklink.com/x-layer/address/0xA289Fe0f01f72ed9De9A14C6487C8fc50ABc3114) |
| Launcher wallet (deployer, Launchpad admin, owns `launchpad/`) | [`0x2ff3a4b08c4ccfa0a26933cfee30c0b12ac49b22`](https://www.oklink.com/x-layer/address/0x2ff3a4b08c4ccfa0a26933cfee30c0b12ac49b22) |
| Inbox: circuit #11, its container | [`0xC2144D8d0b5127E409793aEA2be156DC5ab94845`](https://www.oklink.com/x-layer/address/0xC2144D8d0b5127E409793aEA2be156DC5ab94845) |
| Inbox holder (the owner's wallet; reads Contact us messages) | [`0x4b1c417C9C615dC1123B9aDB8143364A17F8A18E`](https://www.oklink.com/x-layer/address/0x4b1c417C9C615dC1123B9aDB8143364A17F8A18E) |
| Mailroom: circuit #12, its container (held by the relayer wallet) | [`0x90727D06DA0D576F79a4e958360097F4358D7428`](https://www.oklink.com/x-layer/address/0x90727D06DA0D576F79a4e958360097F4358D7428) |

**TapeOut and DeWEB contracts we use**

| | Address |
|---|---|
| Processor #101 | [`0x73153e5fd2Acac604D49d6ca9fea27b750718F22`](https://www.oklink.com/x-layer/address/0x73153e5fd2Acac604D49d6ca9fea27b750718F22) |
| Processor #101 transistors (NAND, ERC-1155) | [`0xBf0B72e195Ea4FC40E8d474dA1B579601100ae54`](https://www.oklink.com/x-layer/address/0xBf0B72e195Ea4FC40E8d474dA1B579601100ae54) |
| TapeOut factory | [`0x1f09DAeFA827f02CBb40967cc91b259763760761`](https://www.oklink.com/x-layer/address/0x1f09DAeFA827f02CBb40967cc91b259763760761) |
| Container opener | [`0x536adD8F30f03b69f6fbF29d425A816A0dC50106`](https://www.oklink.com/x-layer/address/0x536adD8F30f03b69f6fbF29d425A816A0dC50106) |
| DeWEB SiteRegistry | [`0xd6EFb7adCc9c83dC4924Ad56f6a8E4e969b9ADB6`](https://www.oklink.com/x-layer/address/0xd6EFb7adCc9c83dC4924Ad56f6a8E4e969b9ADB6) |
| DeWEB DomainBinding | [`0x68809Fd2fb343aA57D0aeB7f33Defe477c9666f9`](https://www.oklink.com/x-layer/address/0x68809Fd2fb343aA57D0aeB7f33Defe477c9666f9) |
| DeWEB Hub (TapeSend) | [`0xe61A9C7213a6Aa616C246a2B569e555B417b25ee`](https://www.oklink.com/x-layer/address/0xe61A9C7213a6Aa616C246a2B569e555B417b25ee) |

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
| `launchpad/` update (main page code `home.js`) | circuit decision | [`0x15944f4b…fa0e62`](https://www.oklink.com/x-layer/tx/0x15944f4b9d36b7a8e7b67cdd5d9b843cfbcfa8f42832564442bee9fc7dfa0e62) |
| | publish (`finish`, sent by hand after the relayer stopped before it) | [`0x9e878d7a…f2dc26`](https://www.oklink.com/x-layer/tx/0x9e878d7a039afb7f00c2515252ed5c46871446aec0cf573b6ede6645ccf2dc26) |

**Contact us setup** (launcher wallet with the Foundry scripts, then two transfers)

| Step | Transaction |
|---|---|
| Inbox: mint 1 NAND | [`0x840635a5…201bd2`](https://www.oklink.com/x-layer/tx/0x840635a5bf986c892c3e3e67c8ec6b367ea5fd50fcd21f6c65e6299616201bd2) |
| Inbox: tape out circuit #11 | [`0x8432be38…96d7d6`](https://www.oklink.com/x-layer/tx/0x8432be3833e633b360da2919e6f082a04bb4e1192616e58fa26687fb4196d7d6) |
| Mailroom: mint 1 NAND | [`0x3ce14fae…ca411d`](https://www.oklink.com/x-layer/tx/0x3ce14faeb09d418d9967097ab371c475a50929ce62769cf4c8b17a95d3ca411d) |
| Mailroom: tape out circuit #12 | [`0x085dd02c…d7d610`](https://www.oklink.com/x-layer/tx/0x085dd02c966d2fff4b7ed08fb0b46ecf6a9fdee44dd68a73b587f23f1cd7d610) |
| Open the inbox container (0.08 OKB) | [`0x440ff9ac…bdc8a5`](https://www.oklink.com/x-layer/tx/0x440ff9ac6578814c5e2e54f3fda2bd0d3162cd166ad06aa64c5d1c9697bdc8a5) |
| Open the mailroom container (0.08 OKB) | [`0xe7a804eb…775f89`](https://www.oklink.com/x-layer/tx/0xe7a804eb47dacc0ce12db12bd622aa793af2d96e634692b4a9888ba7d1775f89) |
| Mailroom #12 to the relayer wallet | [`0x10119824…172279`](https://www.oklink.com/x-layer/tx/0x10119824060d2533f93c775225e30ea0b012eaa17ffcaa58d845612bed172279) |
| Inbox #11 to the owner's wallet | [`0xe790847e…41896f`](https://www.oklink.com/x-layer/tx/0xe790847ecdd9c0e40d7d10ab35a15e805cdb600e1cc83dbd5e9f90c05441896f) |
| Inbox key published | from the owner's wallet on the inbox page (`publishKey`, key version 1) |
| First Contact us message | inbox index 0, block 77682007, sealed, digest verified |

**New main page** (the root page can only be written by circuit #10's holder, so the Launchpad hands it back for a few minutes)

| Step | Transaction |
|---|---|
| `handBack`: circuit #10 to the launcher | [`0x6e4f97ea…b6b1ed`](https://www.oklink.com/x-layer/tx/0x6e4f97ea35ba7460060af5f1f0d0380635b0d7df9849c59d9b46eb9872b6b1ed) |
| `PublishRoot`: main page with plans and Contact us (22,693 bytes, read back identical) | [`0x4af15321…cffacb`](https://www.oklink.com/x-layer/tx/0x4af153217e4049842e65d4c8fdc6963957e6fe806d9575df81c17c599ccffacb) |
| `HandOverCircuit`: circuit #10 back to the Launchpad | [`0x9840ad7f…b11dec`](https://www.oklink.com/x-layer/tx/0x9840ad7fe6876d8d4c0c3705046209eafbdbe620bb2d0553dd2cbab96db11dec) |

**Launchpad v2 with Pro** (careful live migration: same circuit, same container, every site stays at its link)

| Step | Transaction |
|---|---|
| Deploy Launchpad v2 (`DeployLaunchpadV2.s.sol`) | [`0x96564ae5…e284c2`](https://www.oklink.com/x-layer/tx/0x96564ae5493f3a71b84f35c026de4b5e6a0407119785b623cdf318b12de284c2) |
| v1 `handBack`: circuit #10 to the launcher (after checking no upload was open) | [`0x5bd5bbbc…b43f12`](https://www.oklink.com/x-layer/tx/0x5bd5bbbc263356b95880552472d8d37b3c8c43e026dcfc32e6947babdfb43f12) |
| `PublishRoot`: main page with the live Pro plan | [`0x61ccd4e1…b840e2`](https://www.oklink.com/x-layer/tx/0x61ccd4e13f9288e41855a9844b64cdf8e1779b27e55256257865f5eeeab840e2) |
| `HandOverCircuit`: circuit #10 to v2 | [`0xef3c9b88…dd3cb0`](https://www.oklink.com/x-layer/tx/0xef3c9b8863c593b323889e91f5e9534be6c8290f62d0e146b8a977c9f0dd3cb0) |
| First `launchpad/` update through v2 | submit [`0x841858f7…c5faf8`](https://www.oklink.com/x-layer/tx/0x841858f7c0de5d8594771890d1e4496e1fc3d00f41dc612a44f4ec909bc5faf8), finish [`0x8c5b7955…ce7877`](https://www.oklink.com/x-layer/tx/0x8c5b79554b1de5c008a9211d8ace52d3c0e8ac895e8a18913bcccd5fe8ce7877) |
| Main page with the logo: `handBack`, `PublishRoot`, handover | [`0xf9da50f6…6aa78e`](https://www.oklink.com/x-layer/tx/0xf9da50f63e7ac9bc91f24615c2c0b4bdacd9f33f5c2251f0e8372e4aff6aa78e), [`0xdcd05aa4…81985c`](https://www.oklink.com/x-layer/tx/0xdcd05aa4f0af3ac12c64b28555bdfb2a85fbb68b01babef372939f960381985c), [`0x9a4972e6…79aeb9`](https://www.oklink.com/x-layer/tx/0x9a4972e698f0853e75eb1d26178ea61a8135bce57f95bbde818091809a79aeb9) |
| `launchpad/` update: Preview your site | submit [`0x41b5dddc…7fbbcc`](https://www.oklink.com/x-layer/tx/0x41b5dddc4d6a074e1e5bf11b3d4f084ed8bd8a193b28c3d5afa76ec66e7fbbcc), finish [`0x1c252da6…95d8c2`](https://www.oklink.com/x-layer/tx/0x1c252da616c3360ae4b551364e5552cc0a1e38e0a039ef031e985b9b9195d8c2) |
| `launchpad/` update: Collect to treasury | submit [`0x52d89339…5d250f`](https://www.oklink.com/x-layer/tx/0x52d8933971b279f2ea0c84b993bef530f451aebc6b1cfcc484325f8bc95d250f), finish [`0xb3d78ea2…eb316f`](https://www.oklink.com/x-layer/tx/0xb3d78ea20f0703a592c743d7980108a7f4e159c3f0e50828d79f9f5bb8eb316f) |

Pro was then tested end to end on mainnet: a wallet bought Pro from the website, launched the 740 KB `pro-gallery/` (refused on Free), and the treasury collected the payment with the website button. Check it with `cast call 0x8385eA7f8040636Df7A112365b95C38D1880e903 "isPro(address)(bool)" <wallet>` and the contract's `ProPurchased` and `Withdrawn` events.

Fees paid during setup, as read from the contracts on mainnet before sending: container opening 0.08 OKB, tapeout 0.0013 OKB, protocol fee 0.00066 OKB, NAND 0.000001 OKB each, name binding free. Gas price on every setup transaction: 0.02 gwei.

## Limits

| Limit | Value | Enforced by |
|---|---|---|
| Sites per wallet | 1 (free) | circuit (reason 2) |
| New launches per day (all users) | 10, resets 00:00 UTC | circuit (reason 4) |
| Updates per site per day | 5 (Pro: 10) | circuit (reason 6) |
| Site size | 500,000 bytes (Pro: 1,000,000) | website, relayer, and the contract at `submit` and during upload |
| Pro price | 0.05 OKB per 30 days, exact amount, up to 12 periods at once | contract (`buyPro`) |
| Files per site | 100 | website and relayer |
| File content | no scripts, styles, fonts or images loaded from other servers (TapeKit purity rules) | website and relayer |
| Relayer requests | 30 per 10 minutes per IP | relayer |
| Contact us messages | 3 per hour per IP, 50 per day in total, sealed only, at most 16,000 bytes | relayer (and the Hub's size limit) |

## Safety: read before use

- **Not audited.** Nothing here has had a security review. Do not treat it as production-safe.
- **The TapeOut factory is upgradeable,** so the base contracts can change outside our control.
- **Admin role:** the launcher wallet can call `handBack` (return the circuit NFT, and with it the container) or `renounceAdmin` (give up the role for good). It cannot write files without the circuit, and it cannot take Pro payments: `withdraw()` only pays the treasury.
- **Launchpad v2 cannot be changed.** Prices, limits and the treasury are fixed in the contract; changing them means deploying a new version and moving the circuit again, as was done from v1 to v2.
- **One shared web address:** every site lives under `10-2-101.tapekit.org`, so sites share a browser origin. Public pages only: never publish pages that ask for wallets, passwords or secrets.
- **The DeWEB Hub (TapeSend) is upgradeable and not sealed.** On 2026-12-04 the X Layer Hub ran implementation `0xf6b86f44bD039bACc8D3670971D556202d579261`, which TapeKit and the TAP-10 spec do not list yet (they list `0xdcc57797…`). It was installed by the owner the spec documents (`0x571d447f…aF15`), and its code size is close to the listed one, so we accept it; the relayer stops Contact us on any other implementation. Change the accepted list with `HUB_IMPLEMENTATIONS`.
- **The relayer is the one off-chain part.** If it is down or out of OKB, nobody can launch, but every published site stays live on chain.

## Built with

| Part | Tools |
|---|---|
| Circuit and contracts (`contracts/`) | Solidity 0.8.24 (`evm_version = cancun`), Foundry, OpenZeppelin `MerkleProof`, forge-std; 57 Foundry tests (v1, v2 with Pro and v1-record carry-over, scripts) |
| Relayer (`relayer/`) | Node 20, TypeScript, Express, viem, Vitest (68 tests); Docker, deployed with Coolify; HTTPS domain from DuckDNS |
| Website (`web/`) | TypeScript, esbuild (bundles with no outside scripts or fonts), EIP-1193 wallets (OKX Wallet first), EIP-712 signing, sandboxed site preview; 4 TapeSend tests (`node --test`) |
| Logo | Letters traced from Barlow Condensed (SIL Open Font License); no font file is shipped |
| TapeOut / DeWEB | processor #101, `tapeout`, `eval`, ERC-6551 containers, SiteRegistry, DomainBinding, TapeKit gateway, DeWEB Hub (TapeSend) |
| Reused code (MIT) | TapeKit purity rules, deweb-cli content-type table, the TapeSend module `@tapekit/send`, the `@noble` crypto libraries. See `relayer/THIRD_PARTY_NOTICES.md` and `web/THIRD_PARTY_NOTICES.md` |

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

The mainnet scripts run in this order: `CheckNetwork` → `TapeOutCircuit` → `VerifyCircuit` → `OpenContainer` → `BindName` → `PublishRoot` → `DeployLaunchpad` → `HandOverCircuit` → `PublishSite`. Upgrading to v2: `DeployLaunchpadV2`, then v1 `handBack`, then `HandOverCircuit` with `LAUNCHPAD=<v2>`.

**Relayer**

```bash
cd relayer
cp .env.sample .env          # add RELAYER_PRIVATE_KEY (a dedicated wallet with a little OKB)
npm install
npm test
npm run dev                  # http://localhost:8000/v2/status
```

Contact us settings (optional): `CONTACT_PER_IP_PER_HOUR` (default 3), `CONTACT_DAILY_CAP` (default 50), `HUB_IMPLEMENTATIONS` (accepted Hub code, comma-separated).

In production it runs from `relayer/Dockerfile`. Keep `RELAYER_PRIVATE_KEY` a runtime-only secret, and run a single copy: one queue keeps the wallet's transactions in order.

**Website**

```bash
cd web
npm install
npm test                                                      # the TapeSend module against the official vectors
npm run dev                                                   # http://localhost:5173 and the inbox page /inbox.html
rm -rf dist && RELAYER_URL=https://your-relayer/v2 npm run build   # production build: app.js and home.js in web/dist
```

The inbox page is never part of a production build: it handles a decryption key, so it must not live in the shared container. Run it with `npm run dev` next to a local relayer (`npm run dev` in `relayer/`).

The Contact us circuits (and a Dedicated customer's container) use the same scripts with another netlist:

```bash
NETLIST=circuit/inbox.netlist.hex N_IN=2 N_OUT=1 forge script script/TapeOutCircuit.s.sol --rpc-url xlayer --account launcher --sender <LAUNCHER>
CIRCUIT_ID=<id> forge script script/OpenContainer.s.sol --rpc-url xlayer --account launcher --sender <LAUNCHER>
```

**Launch a folder from Terminal** (signs with a Foundry keystore account)

```bash
cd relayer
npx tsx scripts/launch-folder.ts --dir <folder> --folder <name> --user <address> --sign-with <foundry-account> --relayer https://deweb-relayer.duckdns.org/v2
```

## Repository layout

```
contracts/   Launchpad.sol (v1), LaunchpadV2.sol (Pro), the circuit builder, Foundry scripts and tests
  circuit/     rule.netlist.hex (67 gates), truth-table.csv (128 rows), inbox and mailroom netlists (1 gate each)
  site-root/   the main page published at 10-2-101.tapekit.org/ (plans and Contact us)
relayer/     Express + TypeScript service that pays gas; site checks in src/lib/site/, TapeSend Hub code in src/lib/contact/
web/         the Launchpad page (app.js, preview.ts, logo.svg) and the main page's contact code (home.js), published at /launchpad/;
             the owner's inbox page (local only); the TapeSend module in src/vendor/tapesend/
test-sites/  ready-made sites to try: ballast-gym (landing page), mountains (scroll effect), block-stacker (a game),
             simple-page, and big-gallery (740 KB: refused on Free, fine on Pro)
```

## License

MIT. See [`LICENSE`](LICENSE). Third-party notices: [`relayer/THIRD_PARTY_NOTICES.md`](relayer/THIRD_PARTY_NOTICES.md), [`web/THIRD_PARTY_NOTICES.md`](web/THIRD_PARTY_NOTICES.md).
