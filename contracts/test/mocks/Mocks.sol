// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {IERC721Receiver} from "@openzeppelin/contracts/token/ERC721/IERC721Receiver.sol";

/// Test processor: stores one NAND-only netlist and evaluates it exactly as TAP-02 §4
/// describes (signals 0/1 constants, inputs from 2, backward refs, outputs = last nOut).
/// Also a minimal ERC-721 for the circuit NFT.
contract MockProcessor {
    bytes public net;
    uint32 public nIn;
    uint32 public nOut;
    mapping(uint256 => address) public ownerOf;

    function tapeout(bytes calldata netlist_, uint32 nIn_, uint32 nOut_, uint256 id, address to) external {
        net = netlist_;
        nIn = nIn_;
        nOut = nOut_;
        ownerOf[id] = to;
    }

    function eval(uint256, bytes calldata inputs) external view returns (bytes memory out) {
        bytes memory n = net;
        uint256 total = 2 + nIn + n.length / 7;
        bytes memory s = new bytes(total);
        s[1] = 0x01;
        for (uint256 i; i < nIn; ++i) {
            uint256 byteI = i / 8;
            uint8 bit = byteI < inputs.length ? (uint8(inputs[byteI]) >> (i % 8)) & 1 : 0;
            s[2 + i] = bytes1(bit);
        }
        uint256 next = 2 + nIn;
        for (uint256 k; k < n.length; k += 7) {
            require(n[k] == 0x00, "bad opcode");
            uint256 a = (uint256(uint8(n[k + 1])) << 16) | (uint256(uint8(n[k + 2])) << 8) | uint8(n[k + 3]);
            uint256 b = (uint256(uint8(n[k + 4])) << 16) | (uint256(uint8(n[k + 5])) << 8) | uint8(n[k + 6]);
            require(a < next && b < next, "NAND: future signal");
            s[next++] = (s[a] == 0x01 && s[b] == 0x01) ? bytes1(0x00) : bytes1(0x01);
        }
        out = new bytes((nOut + 7) / 8);
        for (uint256 j; j < nOut; ++j) {
            if (s[total - nOut + j] == 0x01) out[j / 8] = bytes1(uint8(out[j / 8]) | uint8(1 << (j % 8)));
        }
    }

    // ---- mainnet-shaped tapeout (for the script tests) ----
    MockTransistors public transistors;
    uint256 public nextId; // like X Layer: the LAST id assigned

    function setTransistors(MockTransistors t) external {
        transistors = t;
    }

    function TAPEOUT_FEE() external pure returns (uint256) {
        return 0.0013 ether;
    }

    function tapeout(bytes calldata netlist_, uint32 nIn_, uint32 nOut_) external payable returns (uint256 id) {
        require(msg.value == 0.0013 ether, "tapeout fee");
        transistors.burnFrom(msg.sender, 0, netlist_.length / 7);
        net = netlist_;
        nIn = nIn_;
        nOut = nOut_;
        id = ++nextId;
        ownerOf[id] = msg.sender;
    }

    function netlist(uint256) external view returns (bytes memory) {
        return net;
    }

    function circuitInfo(uint256) external view returns (uint32, uint32, uint32, uint32) {
        return (nIn, nOut, 0, uint32(net.length / 7));
    }

    function safeTransferFrom(address from, address to, uint256 id) external {
        require(ownerOf[id] == from && (msg.sender == from), "not owner");
        ownerOf[id] = to;
        if (to.code.length > 0) {
            require(
                IERC721Receiver(to).onERC721Received(msg.sender, from, id, "") == IERC721Receiver.onERC721Received.selector,
                "receiver rejected"
            );
        }
    }
}

/// Test opener: one fixed container address.
contract MockOpener {
    address public constant CONTAINER = address(0xC0FFEE);

    function accountOf(address, uint256) external pure returns (address) {
        return CONTAINER;
    }
}

/// Test SiteRegistry: only the current circuit holder may write (TAP-10 onlyEditor),
/// putFile replaces, appendChunk needs expectIndex == current chunk count.
contract MockSiteRegistry {
    MockProcessor public cpu;
    uint256 public id;

    struct F {
        bytes data;
        string contentType;
        bytes32 sha;
        uint256 chunks;
    }

    mapping(address => mapping(string => F)) internal store;

    constructor(MockProcessor cpu_, uint256 id_) {
        cpu = cpu_;
        id = id_;
    }

    modifier onlyEditor() {
        require(msg.sender == cpu.ownerOf(id), "not editor");
        _;
    }

    function putFile(address c, string calldata path, string calldata ct, bytes32 sha, bytes calldata data)
        external
        onlyEditor
    {
        require(data.length <= 24_000, "chunk");
        store[c][path] = F(data, ct, sha, 1);
    }

    function appendChunk(address c, string calldata path, uint256 expectIndex, bytes calldata data) external onlyEditor {
        F storage f = store[c][path];
        require(f.chunks > 0 && expectIndex == f.chunks, "bad index");
        f.data = bytes.concat(f.data, data);
        f.chunks += 1;
    }

    function fileInfo(address c, string calldata path)
        external
        view
        returns (uint32, string memory, bytes32, uint40, uint256)
    {
        F storage f = store[c][path];
        return (uint32(f.data.length), f.contentType, f.sha, 0, f.chunks);
    }

    function read(address c, string calldata path) external view returns (bytes memory) {
        return store[c][path].data;
    }
}

/// Test transistor token shaped like X Layer's (mint price per NAND + flat protocol fee).
contract MockTransistors {
    address public circuits;
    mapping(address => mapping(uint256 => uint256)) public balanceOf;
    uint256 public minted;

    function setCircuits(address c) external {
        circuits = c;
    }

    function mintPrice() public pure returns (uint256) {
        return 1e12;
    }

    function protocolFee() public pure returns (uint256) {
        return 0.00066 ether;
    }

    function supplyCap() external pure returns (uint256) {
        return 10_000_000;
    }

    function mint(uint256 id, uint256 amount) external payable {
        require(msg.value >= amount * mintPrice() + protocolFee(), "insufficient");
        balanceOf[msg.sender][id] += amount;
        minted += amount;
    }

    function burnFrom(address from, uint256 id, uint256 amount) external {
        require(msg.sender == circuits, "only circuits");
        require(balanceOf[from][id] >= amount, "no transistors");
        balanceOf[from][id] -= amount;
    }
}
