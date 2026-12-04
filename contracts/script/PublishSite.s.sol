// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {XLayer} from "./XLayer.sol";
import {Launchpad} from "../src/Launchpad.sol";

/// SiteRegistry reads used to check the result (TAP-10 Appendix A).
interface ISiteRegistryRead {
    function read(address container, string calldata path) external view returns (bytes memory);
}

/// Publishes ONE file (test-site/index.html) as <FOLDER>/index.html through the Launchpad contract,
/// the way the relayer will later do it automatically:
///   the user signs (free) -> circuit #10 decides -> the launcher wallet sends and pays the gas.
///
/// Two runs:
///   1. Without USER_SIG: prints the message the user must sign, sends nothing.
///   2. With USER_SIG: checks the circuit says YES, then submits, uploads, finishes and reads back.
///
/// Env: LAUNCHPAD, USER (the user's address), FOLDER, NONCE, DEADLINE (unix time), ACTION (0 launch, 1 update; default 0),
///      USER_SIG (optional, from: cast wallet sign --no-hash --account <user> <DIGEST>)
/// forge script script/PublishSite.s.sol --rpc-url xlayer --account launcher --sender <LAUNCHER> [--broadcast]
contract PublishSite is Script {
    string constant SITE_FILE = "test-site/index.html";
    string constant PATH = "index.html";
    string constant CONTENT_TYPE = "text/html; charset=utf-8";
    uint256 constant CHUNK = 24_000;

    function run() external {
        require(block.chainid == XLayer.CHAIN_ID, "not X Layer");
        Launchpad lp = Launchpad(vm.envAddress("LAUNCHPAD"));
        address user = vm.envAddress("USER");
        string memory folder = vm.envString("FOLDER");
        uint8 action = uint8(vm.envOr("ACTION", uint256(0)));

        bytes memory data = vm.readFileBinary(SITE_FILE);
        require(data.length > 0, "empty file");
        bytes32 hash = sha256(data);
        uint32 size = uint32(data.length);
        // One file, so the manifest root is that file's leaf and the proof is empty.
        bytes32 root = keccak256(bytes.concat(keccak256(abi.encode(PATH, CONTENT_TYPE, hash, size))));

        Launchpad.Request memory r =
            Launchpad.Request(action, user, folder, root, size, vm.envUint("NONCE"), vm.envUint("DEADLINE"));
        bytes32 digest = lp.requestDigest(r);
        console2.log("folder:", folder);
        console2.log("user:", user);
        console2.log("file bytes:", data.length);
        console2.log("message to sign (DIGEST):", vm.toString(digest));

        bytes memory sig = vm.envOr("USER_SIG", bytes(""));
        if (sig.length == 0) {
            console2.log("no USER_SIG yet: sign the DIGEST with the user's wallet, then run again with USER_SIG");
            return;
        }

        (bool allow, uint8 reason,) = lp.preview(r, sig);
        console2.log("circuit #10 says allow:", allow);
        console2.log("reason code:", reason);
        require(allow, "circuit said NO: nothing sent (see reason code)");

        vm.startBroadcast(msg.sender);
        lp.submit(r, sig);
        _upload(lp, folder, data, Launchpad.FileMeta(PATH, CONTENT_TYPE, hash, size));
        lp.finish(folder);
        vm.stopBroadcast();

        _check(lp, folder, user, data);
    }

    /// First chunk with writeFile, the rest with appendChunk (24,000 bytes each).
    function _upload(Launchpad lp, string memory folder, bytes memory data, Launchpad.FileMeta memory meta) internal {
        uint256 first = data.length < CHUNK ? data.length : CHUNK;
        lp.writeFile(folder, meta, new bytes32[](0), _slice(data, 0, first));
        for (uint256 off = first; off < data.length; off += CHUNK) {
            uint256 end = off + CHUNK < data.length ? off + CHUNK : data.length;
            lp.appendChunk(folder, PATH, off / CHUNK, _slice(data, off, end));
        }
    }

    function _check(Launchpad lp, string memory folder, address user, bytes memory data) internal view {
        string memory full = string.concat(folder, "/", PATH);
        require(keccak256(ISiteRegistryRead(XLayer.SITE_REGISTRY).read(lp.container(), full)) == keccak256(data), "read-back differs");
        require(lp.ownerOfFolder(folder) == user, "folder owner is not the user");
        console2.log("published and read back: identical");
        console2.log("open: https://10-2-101.tapekit.org/", string.concat(folder, "/"));
    }

    function _slice(bytes memory b, uint256 from, uint256 to) internal pure returns (bytes memory out) {
        out = new bytes(to - from);
        for (uint256 i; i < out.length; ++i) out[i] = b[from + i];
    }
}
