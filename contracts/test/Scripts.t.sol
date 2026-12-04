// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {XLayer} from "../script/XLayer.sol";
import {RuleCircuit} from "../script/RuleCircuit.sol";
import {TapeOutCircuit} from "../script/TapeOutCircuit.s.sol";
import {VerifyCircuit} from "../script/VerifyCircuit.s.sol";
import {MockProcessor, MockTransistors} from "./mocks/Mocks.sol";

/// Runs the real deploy scripts against stand-in contracts placed at the mainnet addresses.
contract ScriptsTest is Test {
    MockProcessor p;
    MockTransistors t;

    function setUp() public {
        vm.chainId(196);
        vm.etch(XLayer.PROCESSOR, address(new MockProcessor()).code);
        p = MockProcessor(XLayer.PROCESSOR);
        t = new MockTransistors();
        p.setTransistors(t);
        t.setCircuits(XLayer.PROCESSOR);
        vm.deal(address(this), 0.1 ether);
    }

    function test_tapeOutThenVerify() public {
        uint256 before = address(this).balance;
        uint256 id = new TapeOutCircuit().run();
        assertEq(id, 1);
        assertEq(p.ownerOf(id), address(this));
        // exact fees only: 67 NAND * 1e12 + 0.00066 + 0.0013 OKB
        assertEq(before - address(this).balance, 67 * 1e12 + 0.00066 ether + 0.0013 ether);
        assertEq(t.balanceOf(address(this), 0), 0, "all 67 NANDs burned");

        vm.setEnv("CIRCUIT_ID", "1");
        vm.setEnv("LAUNCHER", vm.toString(address(this)));
        new VerifyCircuit().run();
    }

    function test_savedNetlistMatchesBuilder() public view {
        bytes memory saved = vm.parseBytes(vm.trim(vm.readFile("circuit/rule.netlist.hex")));
        assertEq(saved, RuleCircuit.build(), "circuit/rule.netlist.hex is out of date: run BuildCircuit.s.sol");
        assertEq(saved.length, 67 * 7);
    }
}
