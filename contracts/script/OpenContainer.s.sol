// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {XLayer, IProcessorFull, IOpenerFull} from "./XLayer.sol";

/// SiteRegistry check used after opening (TAP-10; selector 0xbcfe519c measured by Signet).
interface ISiteRegistryEdit {
    function canEdit(address container, address account) external view returns (bool);
}

/// Opens circuit's container (its ERC-6551 account), the shared space that will hold every site.
/// One-time fee FEE() = 0.08 OKB, sent exactly (no refund is promised for overpaying).
/// Only the circuit holder (the launcher wallet) can run it.
/// Dry run: CIRCUIT_ID=10 forge script script/OpenContainer.s.sol --rpc-url xlayer --account launcher --sender <LAUNCHER>
/// Real run: add --broadcast
contract OpenContainer is Script {
    uint256 constant MAX_FEE = 0.08 ether; // stop if the fee has gone up

    function run() external returns (address container) {
        require(block.chainid == XLayer.CHAIN_ID, "not X Layer");
        uint256 id = vm.envUint("CIRCUIT_ID");
        address me = msg.sender;
        IOpenerFull opener = IOpenerFull(XLayer.OPENER);

        require(IProcessorFull(XLayer.PROCESSOR).ownerOf(id) == me, "you do not hold this circuit");
        container = opener.accountOf(XLayer.PROCESSOR, id);
        console2.log("circuit id:", id);
        console2.log("container address:", container);

        if (opener.isOpened(XLayer.PROCESSOR, id)) {
            console2.log("already opened: nothing to do");
            return container;
        }

        uint256 fee = opener.FEE();
        console2.log("open fee (wei):", fee);
        require(fee <= MAX_FEE, "fee above 0.08 OKB: stop and check");
        require(me.balance >= fee + 0.001 ether, "launcher needs more OKB");

        vm.startBroadcast(me);
        opener.open{value: fee}(XLayer.PROCESSOR, id);
        vm.stopBroadcast();

        require(opener.isOpened(XLayer.PROCESSOR, id), "container did not open");
        require(ISiteRegistryEdit(XLayer.SITE_REGISTRY).canEdit(container, me), "SiteRegistry does not let you edit");
        console2.log("container opened; you can now write files to it");
    }
}
