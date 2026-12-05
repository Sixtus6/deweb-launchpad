// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {MerkleProof} from "@openzeppelin/contracts/utils/cryptography/MerkleProof.sol";
import {IERC721Receiver} from "@openzeppelin/contracts/token/ERC721/IERC721Receiver.sol";
import {IProcessor, ISiteRegistry, IContainerOpener} from "./interfaces/ITapeOut.sol";

/// @notice The public records of Launchpad v1 that v2 keeps honouring (folder owners and sites).
interface ILaunchpadV1 {
    function folderOwner(bytes32 folderKey) external view returns (address);
    function siteOf(address user) external view returns (string memory);
}

/// @title DeWEB Launchpad v2
/// @notice Free DeWEB sites for anyone: one shared container, one folder per wallet, plus a paid Pro tier
/// (bigger sites, more updates). The same TapeOut circuit decides every launch and update; this contract
/// only builds its inputs, asks it and obeys. Pro only changes when the "limit reached" inputs turn on.
/// @dev Holds the circuit NFT after the migration from v1, so it is the container's only editor.
/// Reads v1's folder owners and sites, so every site launched on v1 keeps its owner.
/// Not audited. TapeOut itself is not audited and its factory is still upgradeable.
contract LaunchpadV2 is EIP712, IERC721Receiver {
    // ---------------------------------------------------------------- constants
    uint8 public constant ACTION_LAUNCH = 0;
    uint8 public constant ACTION_UPDATE = 1;
    uint256 public constant CHUNK_MAX = 24_000; // SiteRegistry chunk size (TAP-10)
    uint256 public constant SESSION_TTL = 1 hours; // time the relayer has to upload after a YES
    uint256 public constant EVAL_GAS = 3_000_000; // gas cap for the circuit call
    uint256 public constant PRO_PERIOD = 30 days; // one paid Pro period
    uint256 public constant MAX_PRO_PERIODS = 12; // at most a year per purchase

    bytes32 public constant REQUEST_TYPEHASH = keccak256(
        "Request(uint8 action,address user,string folder,bytes32 manifestRoot,uint32 totalBytes,uint256 nonce,uint256 deadline)"
    );

    // ---------------------------------------------------------------- set once
    IProcessor public immutable cpu;
    uint256 public immutable circuitId;
    ISiteRegistry public immutable sites;
    address public immutable container;
    uint32 public immutable dailyLaunchCap;
    uint32 public immutable dailyUpdateCap;
    uint32 public immutable maxSiteBytes;
    /// @notice Launchpad v1, whose folder owners and sites stay valid here.
    ILaunchpadV1 public immutable previous;
    /// @notice Where Pro payments go. Fixed at deployment: nobody can redirect them.
    address payable public immutable treasury;
    /// @notice Price of one 30-day Pro period, in wei (OKB).
    uint256 public immutable proPrice;
    uint32 public immutable proMaxSiteBytes;
    uint32 public immutable proDailyUpdateCap;

    /// @notice Can only hand the circuit back in an emergency. Set to zero by renounceAdmin().
    address public admin;

    // ---------------------------------------------------------------- types
    /// @notice What the user signs (EIP-712). Free: no transaction, no gas.
    struct Request {
        uint8 action; // 0 launch, 1 update
        address user; // the signer
        string folder; // e.g. "tolu" -> files live under "tolu/"
        bytes32 manifestRoot; // Merkle root of the files (path, contentType, sha256, size)
        uint32 totalBytes; // sum of all file sizes
        uint256 nonce; // any unused number, so a signature works once
        uint256 deadline; // unix time after which the signature is void
    }

    struct Session {
        address owner;
        bytes32 root;
        uint32 totalBytes;
        uint32 written;
        uint64 expires;
        uint64 id;
    }

    /// @notice One file of the manifest. The Merkle leaf is keccak256(keccak256(abi.encode(path, contentType, sha256Hash, size))).
    struct FileMeta {
        string path; // inside the folder, e.g. "index.html" or "css/style.css"
        string contentType;
        bytes32 sha256Hash;
        uint32 size;
    }

    struct FileProgress {
        uint64 session;
        uint32 size;
        uint32 written;
    }

    // ---------------------------------------------------------------- state
    mapping(bytes32 folderKey => address) internal _folderOwner; // v2 records; see folderOwner() for v1 too
    mapping(address user => string) internal _siteOf; // v2 records; see siteOf() for v1 too
    /// @notice Pro is active for a wallet until this unix time.
    mapping(address user => uint64) public proUntil;
    mapping(uint256 day => uint32) public launchesOn;
    mapping(bytes32 folderKey => mapping(uint256 day => uint32)) public updatesOn;
    mapping(address user => mapping(uint256 nonce => bool)) public nonceUsed;
    mapping(bytes32 folderKey => Session) public sessions;
    mapping(bytes32 pathKey => FileProgress) public files;
    uint64 public sessionCount;
    uint256 public decisionCount;

    // ---------------------------------------------------------------- events
    /// @notice Every YES and NO the circuit gives. `inputs` is exactly what eval() received.
    event Decision(
        uint256 indexed decisionId,
        address indexed user,
        string folder,
        uint8 action,
        bool allow,
        uint8 reason,
        bytes1 inputs
    );
    event SessionOpened(uint64 indexed sessionId, address indexed user, string folder, bytes32 manifestRoot, uint32 totalBytes);
    event FileWritten(uint64 indexed sessionId, string folder, string path, bytes32 sha256Hash, uint32 size);
    event Published(uint64 indexed sessionId, address indexed user, string folder, bytes32 manifestRoot);
    event ProPurchased(address indexed user, address indexed payer, uint256 periods, uint256 paid, uint64 until);
    event Withdrawn(address indexed to, uint256 amount);
    event CircuitHandedBack(address indexed to);
    event AdminRenounced();

    // ---------------------------------------------------------------- errors
    error Expired();
    error BadAction();
    error BadFolderName();
    error BadPath();
    error SiteTooBig();
    error NonceUsed();
    error NoSession();
    error NotInManifest();
    error TooManyBytes();
    error ChunkTooBig();
    error FileNotStarted();
    error Incomplete();
    error CircuitCallFailed();
    error CircuitOutputInvalid();
    error NotAdmin();
    error UnexpectedNFT();
    error BadPeriods();
    error WrongPayment();
    error BadAddress();
    error BadLimits();
    error WithdrawFailed();

    constructor(
        IProcessor cpu_,
        uint256 circuitId_,
        ISiteRegistry sites_,
        IContainerOpener opener_,
        uint32 dailyLaunchCap_,
        uint32 dailyUpdateCap_,
        uint32 maxSiteBytes_,
        ILaunchpadV1 previous_,
        address payable treasury_,
        uint256 proPrice_,
        uint32 proMaxSiteBytes_,
        uint32 proDailyUpdateCap_
    ) EIP712("DeWEB Launchpad", "2") {
        if (treasury_ == address(0)) revert BadAddress();
        if (proPrice_ == 0 || proMaxSiteBytes_ < maxSiteBytes_ || proDailyUpdateCap_ < dailyUpdateCap_) revert BadLimits();
        cpu = cpu_;
        circuitId = circuitId_;
        sites = sites_;
        container = opener_.accountOf(address(cpu_), circuitId_);
        dailyLaunchCap = dailyLaunchCap_;
        dailyUpdateCap = dailyUpdateCap_;
        maxSiteBytes = maxSiteBytes_;
        previous = previous_;
        treasury = treasury_;
        proPrice = proPrice_;
        proMaxSiteBytes = proMaxSiteBytes_;
        proDailyUpdateCap = proDailyUpdateCap_;
        admin = msg.sender;
    }

    // ================================================================ decide

    /// @notice Ask the circuit about a signed request. On YES, opens an upload session.
    /// Anyone may submit (normally our relayer, which pays the gas); the signature binds the content.
    /// A NO is recorded on chain too, with its reason, so the dashboard can show it.
    function submit(Request calldata r, bytes calldata signature) external returns (bool allow, uint8 reason) {
        if (block.timestamp > r.deadline) revert Expired();
        if (r.action > ACTION_UPDATE) revert BadAction();
        _checkFolderName(r.folder);
        if (r.totalBytes == 0 || r.totalBytes > maxBytesOf(r.user)) revert SiteTooBig();

        (bytes1 inputs, bool sigValid) = _inputs(r, signature);
        if (sigValid) {
            if (nonceUsed[r.user][r.nonce]) revert NonceUsed();
            nonceUsed[r.user][r.nonce] = true;
        }
        (allow, reason) = _eval(inputs);
        emit Decision(++decisionCount, r.user, r.folder, r.action, allow, reason, inputs);
        if (!allow) return (allow, reason);

        bytes32 k = keccak256(bytes(r.folder));
        uint256 day = block.timestamp / 1 days;
        if (r.action == ACTION_LAUNCH) {
            _folderOwner[k] = r.user;
            _siteOf[r.user] = r.folder;
            launchesOn[day] += 1;
        } else {
            updatesOn[k][day] += 1;
        }
        uint64 id = ++sessionCount;
        sessions[k] = Session(r.user, r.manifestRoot, r.totalBytes, 0, uint64(block.timestamp + SESSION_TTL), id);
        emit SessionOpened(id, r.user, r.folder, r.manifestRoot, r.totalBytes);
    }

    /// @notice What the circuit would say right now, without changing anything. Free to call.
    function preview(Request calldata r, bytes calldata signature)
        external
        view
        returns (bool allow, uint8 reason, bytes1 inputs)
    {
        (inputs,) = _inputs(r, signature);
        (allow, reason) = _eval(inputs);
    }

    // ================================================================ Pro

    /// @notice Buy Pro for `user` for `periods` x 30 days. Anyone may pay for anyone (a project can sponsor its users).
    /// Pay exactly proPrice x periods. Buying again while Pro is active extends it.
    function buyPro(address user, uint256 periods) external payable returns (uint64 until) {
        if (user == address(0)) revert BadAddress();
        if (periods == 0 || periods > MAX_PRO_PERIODS) revert BadPeriods();
        if (msg.value != proPrice * periods) revert WrongPayment();
        uint256 start = proUntil[user] > block.timestamp ? proUntil[user] : block.timestamp;
        until = uint64(start + periods * PRO_PERIOD);
        proUntil[user] = until;
        emit ProPurchased(user, msg.sender, periods, msg.value, until);
    }

    /// @notice Sends all Pro payments held here to the treasury. Anyone may call it; the money only ever goes to the treasury.
    function withdraw() external {
        uint256 amount = address(this).balance;
        emit Withdrawn(treasury, amount);
        (bool ok,) = treasury.call{value: amount}("");
        if (!ok) revert WithdrawFailed();
    }

    function isPro(address user) public view returns (bool) {
        return proUntil[user] > block.timestamp;
    }

    /// @notice The largest site this wallet may launch or update to, in bytes.
    function maxBytesOf(address user) public view returns (uint32) {
        return isPro(user) ? proMaxSiteBytes : maxSiteBytes;
    }

    /// @notice How many updates a day this wallet's site may get.
    function updateCapOf(address user) public view returns (uint32) {
        return isPro(user) ? proDailyUpdateCap : dailyUpdateCap;
    }

    // ================================================================ upload

    /// @notice Write a file's first chunk. Only files in the user's signed manifest are accepted.
    /// The file lands at "<folder>/<path>". Writing an existing path replaces it (that is an update).
    function writeFile(string calldata folder, FileMeta calldata f, bytes32[] calldata proof, bytes calldata data)
        external
    {
        Session storage s = _liveSession(keccak256(bytes(folder)));
        _checkPath(f.path);
        bytes32 leaf = keccak256(bytes.concat(keccak256(abi.encode(f.path, f.contentType, f.sha256Hash, f.size))));
        if (!MerkleProof.verifyCalldata(proof, s.root, leaf)) revert NotInManifest();
        if (data.length > CHUNK_MAX) revert ChunkTooBig();
        if (data.length > f.size) revert TooManyBytes();
        _count(s, data.length);
        _put(s.id, folder, f, data);
    }

    function _put(uint64 sessionId, string calldata folder, FileMeta calldata f, bytes calldata data) internal {
        string memory full = string.concat(folder, "/", f.path);
        files[keccak256(bytes(full))] = FileProgress(sessionId, f.size, uint32(data.length));
        sites.putFile(container, full, f.contentType, f.sha256Hash, data);
        emit FileWritten(sessionId, folder, f.path, f.sha256Hash, f.size);
    }

    /// @notice Add the next 24,000-byte chunk to a file started in this session.
    function appendChunk(string calldata folder, string calldata path, uint256 expectIndex, bytes calldata data) external {
        bytes32 k = keccak256(bytes(folder));
        Session storage s = _liveSession(k);
        string memory full = string.concat(folder, "/", path);
        FileProgress storage f = files[keccak256(bytes(full))];
        if (f.session != s.id) revert FileNotStarted();
        if (data.length > CHUNK_MAX) revert ChunkTooBig();
        if (uint256(f.written) + data.length > f.size) revert TooManyBytes();
        f.written += uint32(data.length);
        _count(s, data.length);
        sites.appendChunk(container, full, expectIndex, data);
    }

    /// @notice Close the session once every signed byte is written. The live link then shows the new version.
    function finish(string calldata folder) external {
        bytes32 k = keccak256(bytes(folder));
        Session storage s = _liveSession(k);
        if (s.written != s.totalBytes) revert Incomplete();
        emit Published(s.id, s.owner, folder, s.root);
        delete sessions[k];
    }

    // ================================================================ admin (emergency only)

    /// @notice Emergency: return the circuit NFT (and with it the container) to `to`.
    function handBack(address to) external {
        if (msg.sender != admin) revert NotAdmin();
        emit CircuitHandedBack(to);
        cpu.safeTransferFrom(address(this), to, circuitId);
    }

    /// @notice Give up the admin role for good. After this, nobody can bypass the circuit.
    function renounceAdmin() external {
        if (msg.sender != admin) revert NotAdmin();
        admin = address(0);
        emit AdminRenounced();
    }

    /// @dev Accept only our own circuit NFT.
    function onERC721Received(address, address, uint256 tokenId, bytes calldata) external view returns (bytes4) {
        if (msg.sender != address(cpu) || tokenId != circuitId) revert UnexpectedNFT();
        return IERC721Receiver.onERC721Received.selector;
    }

    // ================================================================ views

    function domainSeparator() external view returns (bytes32) {
        return _domainSeparatorV4();
    }

    function requestDigest(Request calldata r) public view returns (bytes32) {
        return _hashTypedDataV4(
            keccak256(
                abi.encode(
                    REQUEST_TYPEHASH,
                    r.action,
                    r.user,
                    keccak256(bytes(r.folder)),
                    r.manifestRoot,
                    r.totalBytes,
                    r.nonce,
                    r.deadline
                )
            )
        );
    }

    function ownerOfFolder(string calldata folder) external view returns (address) {
        return folderOwner(keccak256(bytes(folder)));
    }

    /// @notice Owner of a folder: v2's record, else v1's (so sites launched on v1 keep their owners).
    function folderOwner(bytes32 folderKey) public view returns (address owner) {
        owner = _folderOwner[folderKey];
        if (owner == address(0) && address(previous) != address(0)) owner = previous.folderOwner(folderKey);
    }

    /// @notice The folder a wallet launched: v2's record, else v1's.
    function siteOf(address user) public view returns (string memory site) {
        site = _siteOf[user];
        if (bytes(site).length == 0 && address(previous) != address(0)) site = previous.siteOf(user);
    }

    // ================================================================ internal

    /// @dev Builds the 7 input bits for the circuit (see script/RuleCircuit.sol for the order).
    function _inputs(Request calldata r, bytes calldata signature) internal view returns (bytes1, bool sigValid) {
        (address signer, ECDSA.RecoverError err,) = ECDSA.tryRecover(requestDigest(r), signature);
        sigValid = err == ECDSA.RecoverError.NoError && signer == r.user && r.user != address(0)
            && !nonceUsed[r.user][r.nonce];

        bytes32 k = keccak256(bytes(r.folder));
        uint256 day = block.timestamp / 1 days;
        address owner = folderOwner(k);
        uint8 b;
        if (r.action == ACTION_UPDATE) b |= 1; // 0 isUpdate
        if (sigValid) b |= 1 << 1; // 1 sigValid
        if (bytes(siteOf(r.user)).length != 0) b |= 1 << 2; // 2 hasSite
        if (owner != address(0)) b |= 1 << 3; // 3 folderTaken
        if (owner != address(0) && owner == r.user) b |= 1 << 4; // 4 ownsFolder
        if (launchesOn[day] >= dailyLaunchCap) b |= 1 << 5; // 5 dailyCapHit
        if (updatesOn[k][day] >= updateCapOf(r.user)) b |= 1 << 6; // 6 updateCapHit (Pro: higher cap)
        return (bytes1(b), sigValid);
    }

    /// @dev Calls the circuit with a gas cap and strict decoding. Anything unexpected reverts.
    function _eval(bytes1 inputs) internal view returns (bool allow, uint8 reason) {
        (bool ok, bytes memory ret) =
            address(cpu).staticcall{gas: EVAL_GAS}(abi.encodeCall(IProcessor.eval, (circuitId, abi.encodePacked(inputs))));
        if (!ok || ret.length < 64) revert CircuitCallFailed();
        bytes memory out = abi.decode(ret, (bytes));
        if (out.length != 1) revert CircuitOutputInvalid();
        uint8 o = uint8(out[0]);
        if (o > 0x0f) revert CircuitOutputInvalid(); // 4 outputs: the high bits must be zero
        allow = (o & 1) == 1;
        reason = (o >> 1) & 7;
        if (allow != (reason == 0)) revert CircuitOutputInvalid();
    }

    function _liveSession(bytes32 k) internal view returns (Session storage s) {
        s = sessions[k];
        if (s.owner == address(0) || block.timestamp > s.expires) revert NoSession();
    }

    function _count(Session storage s, uint256 n) internal {
        uint256 w = uint256(s.written) + n;
        if (w > s.totalBytes) revert TooManyBytes();
        s.written = uint32(w);
    }

    /// @dev Folder: 3-32 chars of a-z, 0-9 and "-", not starting or ending with "-".
    function _checkFolderName(string calldata folder) internal pure {
        bytes calldata b = bytes(folder);
        if (b.length < 3 || b.length > 32 || b[0] == "-" || b[b.length - 1] == "-") revert BadFolderName();
        for (uint256 i; i < b.length; ++i) {
            bytes1 c = b[i];
            if (!((c >= "a" && c <= "z") || (c >= "0" && c <= "9") || c == "-")) revert BadFolderName();
        }
    }

    /// @dev Path inside the folder: 1-200 chars of A-Z a-z 0-9 . _ - /, no empty segment,
    /// and no segment starting with "." (this rules out "." and ".." escapes).
    function _checkPath(string calldata path) internal pure {
        bytes calldata b = bytes(path);
        if (b.length == 0 || b.length > 200) revert BadPath();
        bool segStart = true;
        for (uint256 i; i < b.length; ++i) {
            bytes1 c = b[i];
            if (c == "/") {
                if (segStart) revert BadPath(); // leading "/" or "//"
                segStart = true;
                continue;
            }
            if (segStart && c == ".") revert BadPath();
            if (
                !((c >= "a" && c <= "z") || (c >= "A" && c <= "Z") || (c >= "0" && c <= "9") || c == "." || c == "_"
                    || c == "-")
            ) revert BadPath();
            segStart = false;
        }
        if (segStart) revert BadPath(); // trailing "/"
    }
}
