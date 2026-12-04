// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

// Only the TapeOut functions this project calls. Each signature is taken from the
// TapeOut specs: TAP-02 section 6 (processor) and TAP-10 Appendix A (SiteRegistry,
// container opener), cross-checked against Signet's X Layer measurements.

/// Processor contract (TAP-02 §6). Also the ERC-721 of its circuits.
interface IProcessor {
    /// Combinational circuits only. Inputs and outputs are packed LSB-first (TAP-02 §5).
    function eval(uint256 id, bytes calldata inputs) external view returns (bytes memory);
    function circuitInfo(uint256 id) external view returns (uint32 nIn, uint32 nOut, uint32 nState, uint32 gateCount);
    function ownerOf(uint256 id) external view returns (address);
    function safeTransferFrom(address from, address to, uint256 id) external;
}

/// SiteRegistry (TAP-10 Appendix A). Writes are allowed for the circuit holder or its operator.
interface ISiteRegistry {
    function putFile(address container, string calldata path, string calldata contentType, bytes32 sha256Hash, bytes calldata data)
        external;
    function appendChunk(address container, string calldata path, uint256 expectIndex, bytes calldata data) external;
    function fileInfo(address container, string calldata path)
        external
        view
        returns (uint32 size, string memory contentType, bytes32 sha256Hash, uint40 updatedAt, uint256 chunkCount);
}

/// Container opener (TAP-10 Appendix A).
interface IContainerOpener {
    function accountOf(address circuits, uint256 tokenId) external view returns (address);
}
