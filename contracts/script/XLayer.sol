// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

// X Layer mainnet (chain 196) addresses and the extra TapeOut functions the scripts use.
// Sources: TapeKit kernel/src/config.js (X Layer section), TAP-02 §6, TAP-10 Appendix A,
// and Signet's measured X Layer selectors (docs/tapeout-interfaces.md).

library XLayer {
    uint256 internal constant CHAIN_ID = 196;
    address internal constant FACTORY = 0x1f09DAeFA827f02CBb40967cc91b259763760761;
    address internal constant OPENER = 0x536adD8F30f03b69f6fbF29d425A816A0dC50106;
    address internal constant SITE_REGISTRY = 0xd6EFb7adCc9c83dC4924Ad56f6a8E4e969b9ADB6;
    address internal constant DOMAIN_BINDING = 0x68809Fd2fb343aA57D0aeB7f33Defe477c9666f9;
    address internal constant DEWEB_HUB = 0xe61A9C7213a6Aa616C246a2B569e555B417b25ee;

    // Processor #101 (used and measured by Signet on mainnet, 2026-11-16).
    uint256 internal constant PROCESSOR_NUMBER = 101;
    address internal constant PROCESSOR = 0x73153e5fd2Acac604D49d6ca9fea27b750718F22;

    // Values Signet/Atropyle read on chain in Nov 2026. CheckNetwork compares the live chain to these.
    uint256 internal constant EXPECTED_OPEN_FEE = 0.08 ether; // 8e16 wei
    uint256 internal constant EXPECTED_TAPEOUT_FEE = 0.0013 ether; // 1.3e15 wei
    uint256 internal constant EXPECTED_PROTOCOL_FEE = 0.00066 ether; // 6.6e14 wei, flat per mint call
    uint256 internal constant EXPECTED_MINT_PRICE = 1e12; // wei per NAND on #101
}

interface IProcessorFull {
    function tapeout(bytes calldata netlist, uint32 nIn, uint32 nOut) external payable returns (uint256 id);
    function TAPEOUT_FEE() external view returns (uint256);
    function transistors() external view returns (address);
    function netlist(uint256 id) external view returns (bytes memory);
    function nextId() external view returns (uint256); // NOTE: returns the LAST id assigned (Signet, measured)
    function circuitInfo(uint256 id) external view returns (uint32 nIn, uint32 nOut, uint32 nState, uint32 gateCount);
    function eval(uint256 id, bytes calldata inputs) external view returns (bytes memory);
    function ownerOf(uint256 id) external view returns (address);
}

interface ITransistors {
    function mint(uint256 id, uint256 amount) external payable; // msg.value >= amount*mintPrice + protocolFee; overpay is KEPT
    function mintPrice() external view returns (uint256);
    function protocolFee() external view returns (uint256);
    function balanceOf(address account, uint256 id) external view returns (uint256);
    function supplyCap() external view returns (uint256);
    function minted() external view returns (uint256);
    function circuits() external view returns (address);
}

interface IFactory {
    function cpuCount() external view returns (uint256);
    function cpuAt(uint256 i) external view returns (address);
    function isSealed() external view returns (uint256);
}

interface IOpenerFull {
    function FEE() external view returns (uint256);
    function open(address circuits, uint256 tokenId) external payable;
    function isOpened(address circuits, uint256 tokenId) external view returns (bool);
    function accountOf(address circuits, uint256 tokenId) external view returns (address);
}

interface IDomainBinding {
    function monthlyFee() external view returns (uint256);
    function bind(string calldata name, address container, uint256 months) external payable;
}
