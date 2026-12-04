// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {XLayer, IProcessorFull, ITransistors, IFactory, IOpenerFull, IDomainBinding} from "./XLayer.sol";

/// Read-only check of every address and fee before we spend anything. Sends nothing.
/// forge script script/CheckNetwork.s.sol --rpc-url xlayer
contract CheckNetwork is Script {
    uint256 failures;

    function check(string memory what, bool ok) internal {
        console2.log(ok ? "  OK  " : "  FAIL", what);
        if (!ok) failures++;
    }

    function run() external {
        console2.log("chain id:", block.chainid);
        check("chain is X Layer (196)", block.chainid == XLayer.CHAIN_ID);

        address[6] memory addrs = [XLayer.FACTORY, XLayer.OPENER, XLayer.SITE_REGISTRY, XLayer.DOMAIN_BINDING, XLayer.DEWEB_HUB, XLayer.PROCESSOR];
        string[6] memory names = ["factory", "container opener", "SiteRegistry", "DomainBinding", "DeWEB hub", "processor #101"];
        for (uint256 i; i < 6; ++i) check(string.concat(names[i], " has code"), addrs[i].code.length > 0);

        IFactory f = IFactory(XLayer.FACTORY);
        uint256 n = f.cpuCount();
        console2.log("processors registered:", n);
        bool found;
        for (uint256 i = 99; i <= 102 && i < n; ++i) {
            if (f.cpuAt(i) == XLayer.PROCESSOR) {
                found = true;
                console2.log("processor found at cpuAt index", i);
            }
        }
        check("processor is registered in the factory", found);
        console2.log("factory isSealed:", f.isSealed());

        IProcessorFull p = IProcessorFull(XLayer.PROCESSOR);
        ITransistors t = ITransistors(p.transistors());
        console2.log("transistors:", address(t));
        check("transistors belong to this processor", t.circuits() == XLayer.PROCESSOR);

        uint256 tf = p.TAPEOUT_FEE();
        uint256 mp = t.mintPrice();
        uint256 pf = t.protocolFee();
        uint256 openFee = IOpenerFull(XLayer.OPENER).FEE();
        uint256 mf = IDomainBinding(XLayer.DOMAIN_BINDING).monthlyFee();
        console2.log("TAPEOUT_FEE (wei):", tf);
        console2.log("NAND mintPrice (wei):", mp);
        console2.log("protocolFee per mint call (wei):", pf);
        console2.log("container open FEE (wei):", openFee);
        console2.log("name monthlyFee (wei):", mf);
        console2.log("NAND supply left:", t.supplyCap() - t.minted());
        check("tapeout fee = 0.0013 OKB", tf == XLayer.EXPECTED_TAPEOUT_FEE);
        check("NAND price = 1e12 wei", mp == XLayer.EXPECTED_MINT_PRICE);
        check("protocol fee = 0.00066 OKB", pf == XLayer.EXPECTED_PROTOCOL_FEE);
        check("container fee = 0.08 OKB", openFee == XLayer.EXPECTED_OPEN_FEE);
        check("name binding is free", mf == 0);

        uint256 total = 67 * mp + pf + tf + openFee;
        console2.log("fees for our plan (wei, before gas):", total);

        if (failures == 0) console2.log("ALL CHECKS PASSED");
        else revert("some checks FAILED: do not spend anything, send the output to Claude");
    }
}
