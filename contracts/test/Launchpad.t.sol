// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {Hashes} from "@openzeppelin/contracts/utils/cryptography/Hashes.sol";
import {Launchpad} from "../src/Launchpad.sol";
import {IProcessor, ISiteRegistry, IContainerOpener} from "../src/interfaces/ITapeOut.sol";
import {MockProcessor, MockOpener, MockSiteRegistry} from "./mocks/Mocks.sol";

contract LaunchpadTest is Test {
    uint256 constant ID = 7;
    MockProcessor cpu;
    MockSiteRegistry sites;
    MockOpener opener;
    Launchpad lp;

    uint256 tolu = 0xA11CE;
    uint256 ada = 0xB0B;
    address toluAddr;
    address adaAddr;
    address relayer = makeAddr("relayer");
    address admin = makeAddr("admin");
    uint256 nonce;

    bytes indexHtml = bytes("<!doctype html><title>Tolu</title><a href=\"about.html\">About</a>");
    bytes styleCss = bytes("body{font-family:sans-serif}");

    function setUp() public {
        vm.warp(1_765_000_000);
        toluAddr = vm.addr(tolu);
        adaAddr = vm.addr(ada);
        cpu = new MockProcessor();
        bytes memory netlist = vm.parseBytes(vm.trim(vm.readFile("circuit/rule.netlist.hex")));
        cpu.tapeout(netlist, 7, 4, ID, admin);
        sites = new MockSiteRegistry(cpu, ID);
        opener = new MockOpener();
        vm.prank(admin);
        lp = new Launchpad(IProcessor(address(cpu)), ID, ISiteRegistry(address(sites)), IContainerOpener(address(opener)), 10, 5, 500_000);
        vm.prank(admin);
        cpu.safeTransferFrom(admin, address(lp), ID); // the contract becomes the holder
    }

    // ------------------------------------------------------------ helpers
    function leaf(string memory path, string memory ct, bytes memory data) internal pure returns (bytes32) {
        return keccak256(bytes.concat(keccak256(abi.encode(path, ct, sha256(data), uint32(data.length)))));
    }

    function twoFileRoot() internal view returns (bytes32 root, bytes32 l0, bytes32 l1) {
        l0 = leaf("index.html", "text/html", indexHtml);
        l1 = leaf("css/style.css", "text/css", styleCss);
        root = Hashes.commutativeKeccak256(l0, l1);
    }

    function req(uint8 action, address user, string memory folder, bytes32 root, uint32 total)
        internal
        returns (Launchpad.Request memory r)
    {
        r = Launchpad.Request(action, user, folder, root, total, ++nonce, block.timestamp + 1 hours);
    }

    function sign(uint256 pk, Launchpad.Request memory r) internal view returns (bytes memory) {
        (uint8 v, bytes32 rr, bytes32 s) = vm.sign(pk, lp.requestDigest(r));
        return abi.encodePacked(rr, s, v);
    }

    function submitAs(uint256 pk, uint8 action, string memory folder) internal returns (bool allow, uint8 reason) {
        (bytes32 root,,) = twoFileRoot();
        Launchpad.Request memory r =
            req(action, vm.addr(pk), folder, root, uint32(indexHtml.length + styleCss.length));
        vm.prank(relayer);
        return lp.submit(r, sign(pk, r));
    }

    function uploadTwo(string memory folder) internal {
        (, bytes32 l0, bytes32 l1) = twoFileRoot();
        bytes32[] memory p0 = new bytes32[](1);
        p0[0] = l1;
        bytes32[] memory p1 = new bytes32[](1);
        p1[0] = l0;
        vm.startPrank(relayer);
        lp.writeFile(folder, Launchpad.FileMeta("index.html", "text/html", sha256(indexHtml), uint32(indexHtml.length)), p0, indexHtml);
        lp.writeFile(folder, Launchpad.FileMeta("css/style.css", "text/css", sha256(styleCss), uint32(styleCss.length)), p1, styleCss);
        lp.finish(folder);
        vm.stopPrank();
    }

    function ruleReference(uint256 n) internal pure returns (uint8 out) {
        bool u = n & 1 != 0;
        bool sig = n & 2 != 0;
        bool has = n & 4 != 0;
        bool taken = n & 8 != 0;
        bool owns = n & 16 != 0;
        bool cap = n & 32 != 0;
        bool ucap = n & 64 != 0;
        uint8 reason;
        if (!sig) reason = 1;
        else if (!u) reason = has ? 2 : taken ? 3 : cap ? 4 : 0;
        else reason = !owns ? 5 : ucap ? 6 : 0;
        return (reason == 0 ? 1 : 0) | (reason << 1);
    }

    // ------------------------------------------------------------ circuit
    function test_circuit_all128Inputs() public view {
        for (uint256 n; n < 128; ++n) {
            bytes memory out = cpu.eval(ID, abi.encodePacked(bytes1(uint8(n))));
            assertEq(out.length, 1);
            assertEq(uint8(out[0]), ruleReference(n), "circuit differs from rule");
        }
    }

    // ------------------------------------------------------------ launch
    function test_launch_yes_writesFilesUnderFolder() public {
        (bool allow, uint8 reason) = submitAs(tolu, 0, "tolu");
        assertTrue(allow);
        assertEq(reason, 0);
        uploadTwo("tolu");
        assertEq(sites.read(MockOpener(opener).CONTAINER(), "tolu/index.html"), indexHtml);
        assertEq(sites.read(MockOpener(opener).CONTAINER(), "tolu/css/style.css"), styleCss);
        assertEq(lp.ownerOfFolder("tolu"), toluAddr);
        assertEq(lp.siteOf(toluAddr), "tolu");
    }

    function test_launch_secondSiteSameWallet_no2() public {
        submitAs(tolu, 0, "tolu");
        (bool allow, uint8 reason) = submitAs(tolu, 0, "tolu-two");
        assertFalse(allow);
        assertEq(reason, 2);
    }

    function test_launch_folderTaken_no3() public {
        submitAs(tolu, 0, "tolu");
        (bool allow, uint8 reason) = submitAs(ada, 0, "tolu");
        assertFalse(allow);
        assertEq(reason, 3);
    }

    function test_launch_dailyCap_no4_thenNextDayYes() public {
        for (uint256 i; i < 10; ++i) {
            (bool ok,) = submitAs(1000 + i, 0, string.concat("site-", vm.toString(i)));
            assertTrue(ok);
        }
        (bool allow, uint8 reason) = submitAs(ada, 0, "ada");
        assertFalse(allow);
        assertEq(reason, 4);
        vm.warp(block.timestamp + 1 days);
        (allow,) = submitAs(ada, 0, "ada");
        assertTrue(allow);
    }

    function test_badSignature_no1() public {
        (bytes32 root,,) = twoFileRoot();
        Launchpad.Request memory r = req(0, toluAddr, "tolu", root, 100);
        vm.prank(relayer);
        (bool allow, uint8 reason) = lp.submit(r, sign(ada, r)); // Ada signs for Tolu
        assertFalse(allow);
        assertEq(reason, 1);
    }

    function test_replay_isNo1() public {
        (bytes32 root,,) = twoFileRoot();
        Launchpad.Request memory r = req(0, toluAddr, "tolu", root, 100);
        bytes memory sig = sign(tolu, r);
        vm.prank(relayer);
        lp.submit(r, sig);
        vm.prank(relayer);
        (bool allow, uint8 reason) = lp.submit(r, sig);
        assertFalse(allow);
        assertEq(reason, 1);
    }

    function test_decisionEventsRecordNo() public {
        submitAs(tolu, 0, "tolu");
        vm.expectEmit(true, true, false, true);
        emit Launchpad.Decision(2, toluAddr, "tolu-two", 0, false, 2, bytes1(uint8(0x06)));
        submitAs(tolu, 0, "tolu-two");
    }

    // ------------------------------------------------------------ update
    function test_update_ownerReplacesFiles() public {
        submitAs(tolu, 0, "tolu");
        uploadTwo("tolu");
        indexHtml = bytes("<!doctype html><title>Tolu v2</title>");
        (bool allow,) = submitAs(tolu, 1, "tolu");
        assertTrue(allow);
        uploadTwo("tolu");
        assertEq(sites.read(MockOpener(opener).CONTAINER(), "tolu/index.html"), indexHtml);
    }

    function test_update_stranger_no5() public {
        submitAs(tolu, 0, "tolu");
        (bool allow, uint8 reason) = submitAs(ada, 1, "tolu");
        assertFalse(allow);
        assertEq(reason, 5);
    }

    function test_update_cap_no6() public {
        submitAs(tolu, 0, "tolu");
        for (uint256 i; i < 5; ++i) {
            (bool ok,) = submitAs(tolu, 1, "tolu");
            assertTrue(ok);
        }
        (bool allow, uint8 reason) = submitAs(tolu, 1, "tolu");
        assertFalse(allow);
        assertEq(reason, 6);
    }

    // ------------------------------------------------------------ upload guards
    function test_upload_fileNotInManifest_reverts() public {
        submitAs(tolu, 0, "tolu");
        bytes memory evil = bytes("<script>steal()</script>");
        bytes32 evilHash = sha256(evil); // precompile call: do it before expectRevert
        bytes32[] memory noProof = new bytes32[](0);
        vm.prank(relayer);
        vm.expectRevert(Launchpad.NotInManifest.selector);
        lp.writeFile("tolu", Launchpad.FileMeta("index.html", "text/html", evilHash, uint32(evil.length)), noProof, evil);
    }

    function test_upload_withoutYes_reverts() public {
        vm.prank(relayer);
        vm.expectRevert(Launchpad.NoSession.selector);
        lp.writeFile("tolu", Launchpad.FileMeta("index.html", "text/html", bytes32(0), 1), new bytes32[](0), "x");
    }

    function test_upload_afterSessionExpiry_reverts() public {
        submitAs(tolu, 0, "tolu");
        vm.warp(block.timestamp + 2 hours);
        vm.expectRevert(Launchpad.NoSession.selector);
        lp.finish("tolu");
    }

    function test_finish_incomplete_reverts() public {
        submitAs(tolu, 0, "tolu");
        vm.expectRevert(Launchpad.Incomplete.selector);
        lp.finish("tolu");
    }

    function test_bigFile_chunked() public {
        bytes memory big = new bytes(30_000);
        for (uint256 i; i < big.length; ++i) big[i] = bytes1(uint8(i));
        bytes32 l = leaf("app.js", "text/javascript", big);
        Launchpad.Request memory r = req(0, toluAddr, "tolu", l, 30_000);
        vm.startPrank(relayer);
        lp.submit(r, sign(tolu, r));
        bytes memory c0 = new bytes(24_000);
        bytes memory c1 = new bytes(6_000);
        for (uint256 i; i < 24_000; ++i) c0[i] = big[i];
        for (uint256 i; i < 6_000; ++i) c1[i] = big[24_000 + i];
        lp.writeFile("tolu", Launchpad.FileMeta("app.js", "text/javascript", sha256(big), 30_000), new bytes32[](0), c0);
        lp.appendChunk("tolu", "app.js", 1, c1);
        lp.finish("tolu");
        vm.stopPrank();
        assertEq(sites.read(MockOpener(opener).CONTAINER(), "tolu/app.js"), big);
    }

    function test_badFolderNames_revert() public {
        string[5] memory bad = ["ab", "Tolu", "-tolu", "to/lu", "tolu.html"];
        for (uint256 i; i < bad.length; ++i) {
            (bytes32 root,,) = twoFileRoot();
            Launchpad.Request memory r = req(0, toluAddr, bad[i], root, 100);
            bytes memory sig = sign(tolu, r);
            vm.expectRevert(Launchpad.BadFolderName.selector);
            lp.submit(r, sig);
        }
    }

    function test_pathEscapes_revert() public {
        submitAs(tolu, 0, "tolu");
        string[6] memory bad = ["../ada/index.html", "/index.html", "a//b.html", "dir/", ".hidden", "a b.html"];
        for (uint256 i; i < bad.length; ++i) {
            vm.expectRevert(Launchpad.BadPath.selector);
            lp.writeFile("tolu", Launchpad.FileMeta(bad[i], "text/html", bytes32(0), 1), new bytes32[](0), "x");
        }
    }

    function test_siteTooBig_reverts() public {
        Launchpad.Request memory r = req(0, toluAddr, "tolu", bytes32(0), 500_001);
        bytes memory sig = sign(tolu, r);
        vm.expectRevert(Launchpad.SiteTooBig.selector);
        lp.submit(r, sig);
    }

    // ------------------------------------------------------------ admin
    function test_handBack_onlyAdmin_andRenounce() public {
        vm.prank(relayer);
        vm.expectRevert(Launchpad.NotAdmin.selector);
        lp.handBack(relayer);

        vm.prank(admin);
        lp.renounceAdmin();
        vm.prank(admin);
        vm.expectRevert(Launchpad.NotAdmin.selector);
        lp.handBack(admin);
        assertEq(cpu.ownerOf(ID), address(lp));
    }

    function test_handBack_returnsNFT() public {
        vm.prank(admin);
        lp.handBack(admin);
        assertEq(cpu.ownerOf(ID), admin);
    }

    function test_rejectsOtherNFTs() public {
        vm.expectRevert(Launchpad.UnexpectedNFT.selector);
        lp.onERC721Received(address(0), address(0), ID + 1, "");
    }

    function test_preview_matchesSubmit() public {
        (bytes32 root,,) = twoFileRoot();
        Launchpad.Request memory r = req(0, toluAddr, "tolu", root, 100);
        bytes memory sig = sign(tolu, r);
        (bool pAllow, uint8 pReason,) = lp.preview(r, sig);
        vm.prank(relayer);
        (bool allow, uint8 reason) = lp.submit(r, sig);
        assertEq(pAllow, allow);
        assertEq(pReason, reason);
    }
}
