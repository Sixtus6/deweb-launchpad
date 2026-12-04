// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {XLayer, IProcessorFull} from "./XLayer.sol";
import {Rule} from "./Rule.sol";

/// Read the taped-out circuit back from mainnet and run eval() on all 128 inputs.
/// Read-only, sends nothing.
/// CIRCUIT_ID=<id> LAUNCHER=<address> forge script script/VerifyCircuit.s.sol --rpc-url xlayer
contract VerifyCircuit is Script {
    function run() external view {
        uint256 id = vm.envUint("CIRCUIT_ID");
        address launcher = vm.envAddress("LAUNCHER");
        IProcessorFull p = IProcessorFull(XLayer.PROCESSOR);

        require(p.ownerOf(id) == launcher, "circuit NFT is not held by the launcher");
        (uint32 nIn, uint32 nOut, uint32 nState, uint32 gateCount) = p.circuitInfo(id);
        console2.log("nIn, nOut:", nIn, nOut);
        console2.log("nState, gateCount:", nState, gateCount);
        require(nIn == 7 && nOut == 4 && nState == 0 && gateCount == 67, "circuit shape differs");

        bytes memory local = vm.parseBytes(vm.trim(vm.readFile("circuit/rule.netlist.hex")));
        require(keccak256(p.netlist(id)) == keccak256(local), "on-chain netlist differs from ours");
        console2.log("on-chain netlist matches circuit/rule.netlist.hex");

        for (uint256 n; n < 128; ++n) {
            bytes memory out = p.eval(id, abi.encodePacked(bytes1(uint8(n))));
            require(out.length == 1 && uint8(out[0]) == Rule.expected(n), "eval differs from the rule");
        }
        console2.log("eval() on mainnet matches the rule for all 128 inputs");
        console2.log("processor:", XLayer.PROCESSOR);
        console2.log("circuit id:", id);
    }
}
