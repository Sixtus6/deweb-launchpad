// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {RuleCircuit} from "./RuleCircuit.sol";
import {Rule} from "./Rule.sol";

/// Builds the rule circuit, checks it on all 128 inputs, and writes:
///   circuit/rule.netlist.hex   the gates, as sent to tapeout()
///   circuit/truth-table.csv    every input and the answer it gives
/// No network, sends nothing:  forge script script/BuildCircuit.s.sol
contract BuildCircuit is Script {
    function run() external {
        bytes memory net = RuleCircuit.build();
        require(net.length % 7 == 0, "not whole NAND records");
        uint256 gates = net.length / 7;

        string memory csv = "n,inputHex,isUpdate,sigValid,hasSite,folderTaken,ownsFolder,dailyCapHit,updateCapHit,allow,reason\n";
        uint256 mismatches;
        for (uint256 n; n < 128; ++n) {
            uint8 out = simulate(net, uint8(n));
            if (out != Rule.expected(n)) mismatches++;
            csv = string.concat(csv, row(n, out));
        }
        require(mismatches == 0, "circuit differs from the rule");

        vm.writeFile("circuit/rule.netlist.hex", string.concat(vm.toString(net), "\n"));
        vm.writeFile("circuit/truth-table.csv", csv);
        console2.log("gates:", gates);
        console2.log("netlist bytes:", net.length);
        console2.log("combinations tested: 128, mismatches:", mismatches);
        console2.log("wrote circuit/rule.netlist.hex and circuit/truth-table.csv");
    }

    /// Runs the gates exactly as TAP-02 §4 describes. Returns the packed output byte.
    function simulate(bytes memory net, uint8 inputs) internal pure returns (uint8 out) {
        uint256 total = 2 + RuleCircuit.N_IN + net.length / 7;
        bytes memory s = new bytes(total);
        s[1] = 0x01;
        for (uint256 i; i < RuleCircuit.N_IN; ++i) s[2 + i] = bytes1((inputs >> i) & 1);
        uint256 next = 2 + RuleCircuit.N_IN;
        for (uint256 k; k < net.length; k += 7) {
            uint256 a = (uint256(uint8(net[k + 1])) << 16) | (uint256(uint8(net[k + 2])) << 8) | uint8(net[k + 3]);
            uint256 b = (uint256(uint8(net[k + 4])) << 16) | (uint256(uint8(net[k + 5])) << 8) | uint8(net[k + 6]);
            require(a < next && b < next, "future signal");
            s[next++] = (s[a] == 0x01 && s[b] == 0x01) ? bytes1(0x00) : bytes1(0x01);
        }
        for (uint256 j; j < RuleCircuit.N_OUT; ++j) {
            if (s[total - RuleCircuit.N_OUT + j] == 0x01) out |= uint8(1 << j);
        }
    }

    function row(uint256 n, uint8 out) internal pure returns (string memory r) {
        r = string.concat(vm.toString(n), ",", vm.toString(abi.encodePacked(uint8(n))));
        for (uint256 i; i < 7; ++i) r = string.concat(r, ",", vm.toString((n >> i) & 1));
        r = string.concat(r, ",", vm.toString(out & 1), ",", vm.toString((out >> 1) & 7), "\n");
    }
}
