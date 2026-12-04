// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {XLayer, IProcessorFull, ITransistors} from "./XLayer.sol";

/// Mint the NANDs we need and tape out the rule circuit on processor #101.
/// Dry run (sends nothing):  forge script script/TapeOutCircuit.s.sol --rpc-url xlayer --account launcher --sender <LAUNCHER>
/// Real run: add --broadcast
contract TapeOutCircuit is Script {
    uint32 constant N_IN = 7;
    uint32 constant N_OUT = 4;
    uint256 constant MAX_SPEND = 0.003 ether; // refuse to send more than this in fees

    function run() external returns (uint256 id) {
        require(block.chainid == XLayer.CHAIN_ID, "not X Layer");
        bytes memory net = vm.parseBytes(vm.trim(vm.readFile("circuit/rule.netlist.hex")));
        require(net.length % 7 == 0, "netlist is not whole NAND records");
        uint256 gates = net.length / 7;
        console2.log("gates in our circuit:", gates);

        IProcessorFull p = IProcessorFull(XLayer.PROCESSOR);
        ITransistors t = ITransistors(p.transistors());
        address me = msg.sender;
        uint256 have = t.balanceOf(me, 0);
        uint256 need = have >= gates ? 0 : gates - have;
        uint256 mintValue = need == 0 ? 0 : need * t.mintPrice() + t.protocolFee();
        uint256 tf = p.TAPEOUT_FEE();
        console2.log("launcher:", me);
        console2.log("NANDs held / to mint:", have, need);
        console2.log("mint value (wei):", mintValue);
        console2.log("tapeout fee (wei):", tf);
        require(mintValue + tf <= MAX_SPEND, "fees above 0.003 OKB: stop and check");
        require(me.balance >= mintValue + tf + 0.001 ether, "launcher needs more OKB");

        vm.startBroadcast(me);
        if (need > 0) t.mint{value: mintValue}(0, need); // exact amount: overpayment is NOT refunded
        id = p.tapeout{value: tf}(net, N_IN, N_OUT);
        vm.stopBroadcast();

        console2.log("CIRCUIT ID (simulated, confirm with VerifyCircuit.s.sol):", id);
        console2.log("site name will be:", string.concat(vm.toString(id), ".2.101.tape"));
    }
}
