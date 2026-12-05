// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {Hashes} from "@openzeppelin/contracts/utils/cryptography/Hashes.sol";
import {Launchpad} from "../src/Launchpad.sol";
import {LaunchpadV2, ILaunchpadV1} from "../src/LaunchpadV2.sol";
import {IProcessor, ISiteRegistry, IContainerOpener} from "../src/interfaces/ITapeOut.sol";
import {MockProcessor, MockOpener, MockSiteRegistry} from "./mocks/Mocks.sol";

/// v1's full test suite, run against v2 (nothing that worked may break), plus Pro, payments and v1 records.
contract LaunchpadV2Test is Test {
    uint256 constant ID = 7;
    MockProcessor cpu;
    MockSiteRegistry sites;
    MockOpener opener;
    LaunchpadV2 lp;
    address payable treasury = payable(makeAddr("treasury"));
    uint256 constant PRICE = 0.05 ether;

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
        lp = deployV2(address(0));
        vm.prank(admin);
        cpu.safeTransferFrom(admin, address(lp), ID); // the contract becomes the holder
    }

    // ------------------------------------------------------------ helpers
    function deployV2(address previous) internal returns (LaunchpadV2) {
        return new LaunchpadV2(
            IProcessor(address(cpu)), ID, ISiteRegistry(address(sites)), IContainerOpener(address(opener)),
            10, 5, 500_000, ILaunchpadV1(previous), treasury, PRICE, 1_000_000, 10
        );
    }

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
        returns (LaunchpadV2.Request memory r)
    {
        r = LaunchpadV2.Request(action, user, folder, root, total, ++nonce, block.timestamp + 1 hours);
    }

    function sign(uint256 pk, LaunchpadV2.Request memory r) internal view returns (bytes memory) {
        (uint8 v, bytes32 rr, bytes32 s) = vm.sign(pk, lp.requestDigest(r));
        return abi.encodePacked(rr, s, v);
    }

    function submitAs(uint256 pk, uint8 action, string memory folder) internal returns (bool allow, uint8 reason) {
        (bytes32 root,,) = twoFileRoot();
        LaunchpadV2.Request memory r =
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
        lp.writeFile(folder, LaunchpadV2.FileMeta("index.html", "text/html", sha256(indexHtml), uint32(indexHtml.length)), p0, indexHtml);
        lp.writeFile(folder, LaunchpadV2.FileMeta("css/style.css", "text/css", sha256(styleCss), uint32(styleCss.length)), p1, styleCss);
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
        LaunchpadV2.Request memory r = req(0, toluAddr, "tolu", root, 100);
        vm.prank(relayer);
        (bool allow, uint8 reason) = lp.submit(r, sign(ada, r)); // Ada signs for Tolu
        assertFalse(allow);
        assertEq(reason, 1);
    }

    function test_replay_isNo1() public {
        (bytes32 root,,) = twoFileRoot();
        LaunchpadV2.Request memory r = req(0, toluAddr, "tolu", root, 100);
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
        emit LaunchpadV2.Decision(2, toluAddr, "tolu-two", 0, false, 2, bytes1(uint8(0x06)));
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
        vm.expectRevert(LaunchpadV2.NotInManifest.selector);
        lp.writeFile("tolu", LaunchpadV2.FileMeta("index.html", "text/html", evilHash, uint32(evil.length)), noProof, evil);
    }

    function test_upload_withoutYes_reverts() public {
        vm.prank(relayer);
        vm.expectRevert(LaunchpadV2.NoSession.selector);
        lp.writeFile("tolu", LaunchpadV2.FileMeta("index.html", "text/html", bytes32(0), 1), new bytes32[](0), "x");
    }

    function test_upload_afterSessionExpiry_reverts() public {
        submitAs(tolu, 0, "tolu");
        vm.warp(block.timestamp + 2 hours);
        vm.expectRevert(LaunchpadV2.NoSession.selector);
        lp.finish("tolu");
    }

    function test_finish_incomplete_reverts() public {
        submitAs(tolu, 0, "tolu");
        vm.expectRevert(LaunchpadV2.Incomplete.selector);
        lp.finish("tolu");
    }

    function test_bigFile_chunked() public {
        bytes memory big = new bytes(30_000);
        for (uint256 i; i < big.length; ++i) big[i] = bytes1(uint8(i));
        bytes32 l = leaf("app.js", "text/javascript", big);
        LaunchpadV2.Request memory r = req(0, toluAddr, "tolu", l, 30_000);
        vm.startPrank(relayer);
        lp.submit(r, sign(tolu, r));
        bytes memory c0 = new bytes(24_000);
        bytes memory c1 = new bytes(6_000);
        for (uint256 i; i < 24_000; ++i) c0[i] = big[i];
        for (uint256 i; i < 6_000; ++i) c1[i] = big[24_000 + i];
        lp.writeFile("tolu", LaunchpadV2.FileMeta("app.js", "text/javascript", sha256(big), 30_000), new bytes32[](0), c0);
        lp.appendChunk("tolu", "app.js", 1, c1);
        lp.finish("tolu");
        vm.stopPrank();
        assertEq(sites.read(MockOpener(opener).CONTAINER(), "tolu/app.js"), big);
    }

    function test_badFolderNames_revert() public {
        string[5] memory bad = ["ab", "Tolu", "-tolu", "to/lu", "tolu.html"];
        for (uint256 i; i < bad.length; ++i) {
            (bytes32 root,,) = twoFileRoot();
            LaunchpadV2.Request memory r = req(0, toluAddr, bad[i], root, 100);
            bytes memory sig = sign(tolu, r);
            vm.expectRevert(LaunchpadV2.BadFolderName.selector);
            lp.submit(r, sig);
        }
    }

    function test_pathEscapes_revert() public {
        submitAs(tolu, 0, "tolu");
        string[6] memory bad = ["../ada/index.html", "/index.html", "a//b.html", "dir/", ".hidden", "a b.html"];
        for (uint256 i; i < bad.length; ++i) {
            vm.expectRevert(LaunchpadV2.BadPath.selector);
            lp.writeFile("tolu", LaunchpadV2.FileMeta(bad[i], "text/html", bytes32(0), 1), new bytes32[](0), "x");
        }
    }

    function test_siteTooBig_reverts() public {
        LaunchpadV2.Request memory r = req(0, toluAddr, "tolu", bytes32(0), 500_001);
        bytes memory sig = sign(tolu, r);
        vm.expectRevert(LaunchpadV2.SiteTooBig.selector);
        lp.submit(r, sig);
    }

    // ------------------------------------------------------------ admin
    function test_handBack_onlyAdmin_andRenounce() public {
        vm.prank(relayer);
        vm.expectRevert(LaunchpadV2.NotAdmin.selector);
        lp.handBack(relayer);

        vm.prank(admin);
        lp.renounceAdmin();
        vm.prank(admin);
        vm.expectRevert(LaunchpadV2.NotAdmin.selector);
        lp.handBack(admin);
        assertEq(cpu.ownerOf(ID), address(lp));
    }

    function test_handBack_returnsNFT() public {
        vm.prank(admin);
        lp.handBack(admin);
        assertEq(cpu.ownerOf(ID), admin);
    }

    function test_rejectsOtherNFTs() public {
        vm.expectRevert(LaunchpadV2.UnexpectedNFT.selector);
        lp.onERC721Received(address(0), address(0), ID + 1, "");
    }

    function test_preview_matchesSubmit() public {
        (bytes32 root,,) = twoFileRoot();
        LaunchpadV2.Request memory r = req(0, toluAddr, "tolu", root, 100);
        bytes memory sig = sign(tolu, r);
        (bool pAllow, uint8 pReason,) = lp.preview(r, sig);
        vm.prank(relayer);
        (bool allow, uint8 reason) = lp.submit(r, sig);
        assertEq(pAllow, allow);
        assertEq(pReason, reason);
    }

    // ============================================================ v2: Pro
    function submitSized(uint256 pk, uint8 action, string memory folder, uint32 total) internal returns (bool, uint8) {
        LaunchpadV2.Request memory r = req(action, vm.addr(pk), folder, keccak256("any root"), total);
        vm.prank(relayer);
        return lp.submit(r, sign(pk, r));
    }

    /// Signs first, then expects the submit itself to revert as too big.
    function expectTooBig(uint256 pk, uint8 action, string memory folder, uint32 total) internal {
        LaunchpadV2.Request memory r = req(action, vm.addr(pk), folder, keccak256("any root"), total);
        bytes memory sig = sign(pk, r);
        vm.prank(relayer);
        vm.expectRevert(LaunchpadV2.SiteTooBig.selector);
        lp.submit(r, sig);
    }

    function test_pro_buy_setsAndExtends() public {
        vm.deal(adaAddr, 1 ether);
        vm.prank(adaAddr);
        uint64 until = lp.buyPro{value: PRICE}(toluAddr, 1); // anyone may pay for anyone
        assertEq(until, block.timestamp + 30 days);
        assertTrue(lp.isPro(toluAddr));
        vm.prank(adaAddr);
        until = lp.buyPro{value: PRICE * 2}(toluAddr, 2); // buying again extends from the current end
        assertEq(until, block.timestamp + 90 days);
        assertEq(address(lp).balance, PRICE * 3);
    }

    function test_pro_wrongPaymentAndPeriods_revert() public {
        vm.deal(adaAddr, 1 ether);
        vm.startPrank(adaAddr);
        vm.expectRevert(LaunchpadV2.WrongPayment.selector);
        lp.buyPro{value: PRICE - 1}(toluAddr, 1);
        vm.expectRevert(LaunchpadV2.WrongPayment.selector);
        lp.buyPro{value: PRICE * 2}(toluAddr, 1);
        vm.expectRevert(LaunchpadV2.BadPeriods.selector);
        lp.buyPro{value: 0}(toluAddr, 0);
        vm.expectRevert(LaunchpadV2.BadPeriods.selector);
        lp.buyPro{value: PRICE * 13}(toluAddr, 13);
        vm.expectRevert(LaunchpadV2.BadAddress.selector);
        lp.buyPro{value: PRICE}(address(0), 1);
        vm.stopPrank();
    }

    function test_pro_biggerSite() public {
        expectTooBig(tolu, 0, "tolu", 600_000); // Free: 500,000 bytes
        vm.deal(toluAddr, 1 ether);
        vm.prank(toluAddr);
        lp.buyPro{value: PRICE}(toluAddr, 1);
        (bool allow,) = submitSized(tolu, 0, "tolu", 1_000_000); // Pro: 1,000,000 bytes
        assertTrue(allow);
        expectTooBig(tolu, 1, "tolu", 1_000_001);
        assertEq(lp.maxBytesOf(toluAddr), 1_000_000);
        assertEq(lp.maxBytesOf(adaAddr), 500_000);
    }

    function test_pro_moreUpdates_thenExpires() public {
        submitAs(tolu, 0, "tolu");
        for (uint256 i; i < 5; ++i) {
            (bool ok,) = submitAs(tolu, 1, "tolu");
            assertTrue(ok);
        }
        (bool allow, uint8 reason) = submitAs(tolu, 1, "tolu");
        assertFalse(allow); // Free: 5 a day
        assertEq(reason, 6);

        vm.deal(toluAddr, 1 ether);
        vm.prank(toluAddr);
        lp.buyPro{value: PRICE}(toluAddr, 1);
        for (uint256 i; i < 5; ++i) {
            (bool ok,) = submitAs(tolu, 1, "tolu");
            assertTrue(ok); // Pro: 10 a day
        }
        (allow, reason) = submitAs(tolu, 1, "tolu");
        assertFalse(allow);
        assertEq(reason, 6);

        vm.warp(block.timestamp + 31 days); // Pro ended: back to Free limits
        assertFalse(lp.isPro(toluAddr));
        assertEq(lp.updateCapOf(toluAddr), 5);
        expectTooBig(tolu, 1, "tolu", 600_000);
    }

    function test_withdraw_alwaysPaysTreasury() public {
        vm.deal(adaAddr, 1 ether);
        vm.prank(adaAddr);
        lp.buyPro{value: PRICE * 3}(adaAddr, 3);
        vm.prank(makeAddr("stranger")); // anyone may trigger it; the money still goes to the treasury
        lp.withdraw();
        assertEq(treasury.balance, PRICE * 3);
        assertEq(address(lp).balance, 0);
    }

    function test_plainTransfer_rejected() public {
        vm.deal(adaAddr, 1 ether);
        vm.prank(adaAddr);
        (bool ok,) = address(lp).call{value: 1}("");
        assertFalse(ok); // money only comes in through buyPro
    }

    function test_constructor_checks() public {
        vm.expectRevert(LaunchpadV2.BadAddress.selector);
        new LaunchpadV2(IProcessor(address(cpu)), ID, ISiteRegistry(address(sites)), IContainerOpener(address(opener)), 10, 5, 500_000, ILaunchpadV1(address(0)), payable(address(0)), PRICE, 1_000_000, 10);
        vm.expectRevert(LaunchpadV2.BadLimits.selector);
        new LaunchpadV2(IProcessor(address(cpu)), ID, ISiteRegistry(address(sites)), IContainerOpener(address(opener)), 10, 5, 500_000, ILaunchpadV1(address(0)), treasury, PRICE, 400_000, 10);
        vm.expectRevert(LaunchpadV2.BadLimits.selector);
        new LaunchpadV2(IProcessor(address(cpu)), ID, ISiteRegistry(address(sites)), IContainerOpener(address(opener)), 10, 5, 500_000, ILaunchpadV1(address(0)), treasury, 0, 1_000_000, 10);
    }

    // ============================================================ v2: v1's records stay valid
    function v1WithToluSite() internal returns (Launchpad v1) {
        v1 = new Launchpad(IProcessor(address(cpu)), ID, ISiteRegistry(address(sites)), IContainerOpener(address(opener)), 10, 5, 500_000);
        (bytes32 root,,) = twoFileRoot();
        Launchpad.Request memory r = Launchpad.Request(0, toluAddr, "tolu", root, uint32(indexHtml.length + styleCss.length), 1, block.timestamp + 1 hours);
        (uint8 v, bytes32 rr, bytes32 s) = vm.sign(tolu, v1.requestDigest(r));
        (bool allow,) = v1.submit(r, abi.encodePacked(rr, s, v));
        assertTrue(allow);
    }

    function test_v1Records_ownersAndSitesCarryOver() public {
        Launchpad v1 = v1WithToluSite();
        lp = deployV2(address(v1));
        assertEq(lp.ownerOfFolder("tolu"), toluAddr);
        assertEq(lp.siteOf(toluAddr), "tolu");

        (bool allow, uint8 reason) = submitAs(tolu, 0, "tolu-two");
        assertFalse(allow); // tolu already has a site (on v1)
        assertEq(reason, 2);
        (allow, reason) = submitAs(ada, 0, "tolu");
        assertFalse(allow); // the folder is taken (on v1)
        assertEq(reason, 3);
        (allow, reason) = submitAs(tolu, 1, "tolu");
        assertTrue(allow); // and its owner can still update it on v2
        (allow, reason) = submitAs(ada, 1, "tolu");
        assertFalse(allow); // nobody else can
        assertEq(reason, 5);
    }

    function test_v1Signatures_doNotWorkOnV2() public {
        Launchpad v1 = new Launchpad(IProcessor(address(cpu)), ID, ISiteRegistry(address(sites)), IContainerOpener(address(opener)), 10, 5, 500_000);
        (bytes32 root,,) = twoFileRoot();
        LaunchpadV2.Request memory r = req(0, toluAddr, "tolu", root, uint32(indexHtml.length + styleCss.length));
        Launchpad.Request memory r1 = Launchpad.Request(r.action, r.user, r.folder, r.manifestRoot, r.totalBytes, r.nonce, r.deadline);
        (uint8 v, bytes32 rr, bytes32 s) = vm.sign(tolu, v1.requestDigest(r1)); // signed for v1's domain
        vm.prank(relayer);
        (bool allow, uint8 reason) = lp.submit(r, abi.encodePacked(rr, s, v));
        assertFalse(allow); // EIP-712 version "2" and v2's address: a v1 signature is not valid here
        assertEq(reason, 1);
    }
}
