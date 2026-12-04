// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {XLayer, IProcessorFull, IOpenerFull} from "./XLayer.sol";
import {Launchpad} from "../src/Launchpad.sol";
import {IProcessor, ISiteRegistry, IContainerOpener} from "../src/interfaces/ITapeOut.sol";

/// Deploys the Launchpad contract for our circuit. Gas only, no fee.
/// The deployer becomes its admin (emergency handBack only; renounceAdmin() removes it for good).
/// It does NOT move the circuit NFT: that is a separate, later step.
/// Limits are fixed forever at deploy: 10 new sites a day, 5 updates per site a day, 500 KB per site.
/// Dry run: CIRCUIT_ID=10 forge script script/DeployLaunchpad.s.sol --rpc-url xlayer --account launcher --sender <LAUNCHER>
/// Real run: add --broadcast
contract DeployLaunchpad is Script {
    uint32 constant DAILY_LAUNCH_CAP = 10;
    uint32 constant DAILY_UPDATE_CAP = 5;
    uint32 constant MAX_SITE_BYTES = 500_000;

    function run() external returns (Launchpad lp) {
        require(block.chainid == XLayer.CHAIN_ID, "not X Layer");
        uint256 id = vm.envUint("CIRCUIT_ID");
        address me = msg.sender;
        require(IProcessorFull(XLayer.PROCESSOR).ownerOf(id) == me, "you do not hold this circuit");
        require(IOpenerFull(XLayer.OPENER).isOpened(XLayer.PROCESSOR, id), "container not opened");

        vm.startBroadcast(me);
        lp = new Launchpad(
            IProcessor(XLayer.PROCESSOR),
            id,
            ISiteRegistry(XLayer.SITE_REGISTRY),
            IContainerOpener(XLayer.OPENER),
            DAILY_LAUNCH_CAP,
            DAILY_UPDATE_CAP,
            MAX_SITE_BYTES
        );
        vm.stopBroadcast();

        // Read the new contract back and check every setting.
        require(address(lp.cpu()) == XLayer.PROCESSOR && lp.circuitId() == id, "wrong circuit");
        require(address(lp.sites()) == XLayer.SITE_REGISTRY, "wrong SiteRegistry");
        require(lp.container() == IOpenerFull(XLayer.OPENER).accountOf(XLayer.PROCESSOR, id), "wrong container");
        require(lp.admin() == me, "admin is not you");
        require(
            lp.dailyLaunchCap() == DAILY_LAUNCH_CAP && lp.dailyUpdateCap() == DAILY_UPDATE_CAP
                && lp.maxSiteBytes() == MAX_SITE_BYTES,
            "limits differ"
        );

        console2.log("LAUNCHPAD ADDRESS:", address(lp));
        console2.log("circuit id:", lp.circuitId());
        console2.log("container:", lp.container());
        console2.log("admin:", lp.admin());
        console2.log("limits (launches/day, updates/site/day, max bytes):", DAILY_LAUNCH_CAP, DAILY_UPDATE_CAP, MAX_SITE_BYTES);
        console2.log("the circuit NFT has NOT moved; it is still in your wallet");
    }
}
