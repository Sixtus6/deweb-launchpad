// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {XLayer, IOpenerFull} from "./XLayer.sol";
import {LaunchpadV2, ILaunchpadV1} from "../src/LaunchpadV2.sol";
import {IProcessor, ISiteRegistry, IContainerOpener} from "../src/interfaces/ITapeOut.sol";

/// Deploys Launchpad v2 for the same circuit (#10) and container as v1. Gas only, no fee.
/// The deployer becomes its admin (emergency handBack only; renounceAdmin() removes it for good).
/// It does NOT move the circuit NFT: the migration (v1.handBack, then HandOverCircuit to v2) is a separate step.
/// Fixed forever at deploy:
///   Free: 10 new sites a day (everyone), 5 updates per site a day, 500,000 bytes per site
///   Pro:  1,000,000 bytes per site, 10 updates a day, 0.05 OKB per 30 days, paid to TREASURY
///   v1's folder owners and sites stay valid (read from PREVIOUS)
/// Dry run: forge script script/DeployLaunchpadV2.s.sol --rpc-url xlayer --account launcher --sender <LAUNCHER>
/// Real run: add --broadcast
contract DeployLaunchpadV2 is Script {
    uint256 constant CIRCUIT_ID = 10;
    address constant PREVIOUS = 0x4F30F16cAd309Ba59dCfF3971A8e43B9A2F8C16b; // Launchpad v1
    address payable constant TREASURY = payable(0x4b1c417C9C615dC1123B9aDB8143364A17F8A18E); // receives Pro payments

    uint32 constant DAILY_LAUNCH_CAP = 10;
    uint32 constant DAILY_UPDATE_CAP = 5;
    uint32 constant MAX_SITE_BYTES = 500_000;
    uint256 constant PRO_PRICE = 0.05 ether; // OKB per 30 days (X Layer's native coin has 18 decimals)
    uint32 constant PRO_MAX_SITE_BYTES = 1_000_000;
    uint32 constant PRO_DAILY_UPDATE_CAP = 10;

    function run() external returns (LaunchpadV2 lp) {
        require(block.chainid == XLayer.CHAIN_ID, "not X Layer");
        address me = msg.sender;
        require(IOpenerFull(XLayer.OPENER).isOpened(XLayer.PROCESSOR, CIRCUIT_ID), "container not opened");
        // v1 must be the Launchpad for the same circuit and container, and still answer the record calls
        ILaunchpadV1 v1 = ILaunchpadV1(PREVIOUS);
        require(PREVIOUS.code.length > 0, "v1 has no code");
        (bool ok, bytes memory ret) = PREVIOUS.staticcall(abi.encodeWithSignature("circuitId()"));
        require(ok && abi.decode(ret, (uint256)) == CIRCUIT_ID, "v1 is for another circuit");
        v1.siteOf(me); // reverts if the record call does not work

        vm.startBroadcast(me);
        lp = new LaunchpadV2(
            IProcessor(XLayer.PROCESSOR),
            CIRCUIT_ID,
            ISiteRegistry(XLayer.SITE_REGISTRY),
            IContainerOpener(XLayer.OPENER),
            DAILY_LAUNCH_CAP,
            DAILY_UPDATE_CAP,
            MAX_SITE_BYTES,
            v1,
            TREASURY,
            PRO_PRICE,
            PRO_MAX_SITE_BYTES,
            PRO_DAILY_UPDATE_CAP
        );
        vm.stopBroadcast();

        // Read the new contract back and check every setting.
        require(address(lp.cpu()) == XLayer.PROCESSOR && lp.circuitId() == CIRCUIT_ID, "wrong circuit");
        require(address(lp.sites()) == XLayer.SITE_REGISTRY, "wrong SiteRegistry");
        require(lp.container() == IOpenerFull(XLayer.OPENER).accountOf(XLayer.PROCESSOR, CIRCUIT_ID), "wrong container");
        require(lp.admin() == me, "admin is not you");
        require(address(lp.previous()) == PREVIOUS && lp.treasury() == TREASURY, "wrong v1 or treasury");
        require(
            lp.dailyLaunchCap() == DAILY_LAUNCH_CAP && lp.dailyUpdateCap() == DAILY_UPDATE_CAP && lp.maxSiteBytes() == MAX_SITE_BYTES
                && lp.proPrice() == PRO_PRICE && lp.proMaxSiteBytes() == PRO_MAX_SITE_BYTES && lp.proDailyUpdateCap() == PRO_DAILY_UPDATE_CAP,
            "limits differ"
        );
        // v1's records are visible through v2
        require(lp.ownerOfFolder("launchpad") == me, "v1 record for launchpad/ not visible");

        console2.log("LAUNCHPAD V2 ADDRESS:", address(lp));
        console2.log("circuit id / container:", lp.circuitId(), lp.container());
        console2.log("admin:", lp.admin());
        console2.log("previous (v1):", address(lp.previous()));
        console2.log("treasury:", lp.treasury());
        console2.log("free: launches/day, updates/day, max bytes:", DAILY_LAUNCH_CAP, DAILY_UPDATE_CAP, MAX_SITE_BYTES);
        console2.log("pro: price (wei per 30 days), max bytes, updates/day:", PRO_PRICE, PRO_MAX_SITE_BYTES, PRO_DAILY_UPDATE_CAP);
        console2.log("owner of launchpad/ seen through v2:", lp.ownerOfFolder("launchpad"));
        console2.log("the circuit NFT has NOT moved; v1 still holds it");
    }
}
