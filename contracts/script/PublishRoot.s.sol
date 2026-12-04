// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {XLayer, IProcessorFull, IOpenerFull} from "./XLayer.sol";

/// SiteRegistry functions used here (TAP-10 Appendix A; selectors measured by Signet).
interface ISiteRegistryWrite {
    /// Holder or operator only. Writes the first (or only) chunk, up to 24,000 bytes; replaces an existing file.
    function putFile(address container, string calldata path, string calldata contentType, bytes32 sha256Hash, bytes calldata data)
        external;
    function canEdit(address container, address account) external view returns (bool);
    /// Reverts NoSuchFile() if the file does not exist.
    function read(address container, string calldata path) external view returns (bytes memory);
}

/// Writes the container's front page (site-root/index.html) as "index.html" at the root.
/// Must run while the launcher wallet still holds the circuit NFT: after the handover,
/// only the Launchpad contract can write, and only inside user folders. Gas only, no fee.
/// Dry run: CIRCUIT_ID=10 forge script script/PublishRoot.s.sol --rpc-url xlayer --account launcher --sender <LAUNCHER>
/// Real run: add --broadcast
contract PublishRoot is Script {
    string constant PAGE_FILE = "site-root/index.html";
    string constant PATH = "index.html";
    string constant CONTENT_TYPE = "text/html; charset=utf-8"; // as deweb-cli uses
    uint256 constant CHUNK_MAX = 24_000;

    function run() external {
        require(block.chainid == XLayer.CHAIN_ID, "not X Layer");
        uint256 id = vm.envUint("CIRCUIT_ID");
        address me = msg.sender;
        require(IProcessorFull(XLayer.PROCESSOR).ownerOf(id) == me, "you do not hold this circuit");

        address container = IOpenerFull(XLayer.OPENER).accountOf(XLayer.PROCESSOR, id);
        ISiteRegistryWrite sites = ISiteRegistryWrite(XLayer.SITE_REGISTRY);
        require(sites.canEdit(container, me), "you cannot edit this container");

        bytes memory page = vm.readFileBinary(PAGE_FILE);
        require(page.length > 0 && page.length <= CHUNK_MAX, "page must fit in one 24,000-byte chunk");
        bytes32 hash = sha256(page);
        console2.log("container:", container);
        console2.log("path:", PATH);
        console2.log("page bytes:", page.length);
        console2.log("sha256:", vm.toString(hash));

        vm.startBroadcast(me);
        sites.putFile(container, PATH, CONTENT_TYPE, hash, page);
        vm.stopBroadcast();

        require(keccak256(sites.read(container, PATH)) == keccak256(page), "read-back differs from the file");
        console2.log("front page written and read back: identical");
    }
}
