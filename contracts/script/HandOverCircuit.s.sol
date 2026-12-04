// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {XLayer, IProcessorFull, IOpenerFull} from "./XLayer.sol";
import {Launchpad} from "../src/Launchpad.sol";

/// The few extra TapeOut functions this script reads (TAP-10 Appendix A; selectors measured by Signet).
interface IHandOverChecks {
    function isLive(string calldata name, address container) external view returns (bool); // DomainBinding
    function read(address container, string calldata path) external view returns (bytes memory); // SiteRegistry
    function canEdit(address container, address account) external view returns (bool); // SiteRegistry
}

interface IERC721Transfer {
    function safeTransferFrom(address from, address to, uint256 id) external;
}

/// Moves the circuit NFT from the launcher wallet into the Launchpad contract.
/// After this, only the contract can write to the container, only inside user folders,
/// and only when the circuit says YES. Undo: Launchpad.handBack(to), admin only, while the admin role exists.
/// Every precondition is checked first; if anything is missing, nothing moves.
/// Dry run: CIRCUIT_ID=10 LAUNCHPAD=<address> forge script script/HandOverCircuit.s.sol --rpc-url xlayer --account launcher --sender <LAUNCHER>
/// Real run: add --broadcast
contract HandOverCircuit is Script {
    function run() external {
        require(block.chainid == XLayer.CHAIN_ID, "not X Layer");
        uint256 id = vm.envUint("CIRCUIT_ID");
        Launchpad lp = Launchpad(vm.envAddress("LAUNCHPAD"));
        address me = msg.sender;
        IProcessorFull p = IProcessorFull(XLayer.PROCESSOR);
        IOpenerFull opener = IOpenerFull(XLayer.OPENER);
        address container = opener.accountOf(XLayer.PROCESSOR, id);
        string memory name = string.concat(vm.toString(id), ".2.", vm.toString(XLayer.PROCESSOR_NUMBER), ".tape");

        // ---- checks before anything moves ----
        require(p.ownerOf(id) == me, "you do not hold this circuit");
        require(address(lp).code.length > 0, "LAUNCHPAD has no code");
        require(address(lp.cpu()) == XLayer.PROCESSOR && lp.circuitId() == id, "Launchpad is for another circuit");
        require(lp.container() == container, "Launchpad points at another container");
        require(lp.admin() == me, "you are not the Launchpad admin: no emergency handBack");
        require(opener.isOpened(XLayer.PROCESSOR, id), "container not opened");
        require(IHandOverChecks(XLayer.DOMAIN_BINDING).isLive(name, container), "name not bound");
        require(IHandOverChecks(XLayer.SITE_REGISTRY).read(container, "index.html").length > 0, "front page missing");
        console2.log("all checks passed");
        console2.log("circuit:", id);
        console2.log("from (you):", me);
        console2.log("to (Launchpad):", address(lp));

        // ---- the move ----
        vm.startBroadcast(me);
        IERC721Transfer(XLayer.PROCESSOR).safeTransferFrom(me, address(lp), id);
        vm.stopBroadcast();

        // ---- checks after ----
        require(p.ownerOf(id) == address(lp), "transfer did not happen");
        require(IHandOverChecks(XLayer.SITE_REGISTRY).canEdit(container, address(lp)), "SiteRegistry does not let the contract edit: use handBack");
        require(!IHandOverChecks(XLayer.SITE_REGISTRY).canEdit(container, me), "your wallet can still edit");
        console2.log("done: the Launchpad contract holds the circuit and is the only editor of the container");
    }
}
