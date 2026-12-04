// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// Builds the DeWEB Launchpad rule circuit out of NAND gates, in the TAP-02 netlist format.
/// Runs off-chain (in Foundry scripts and tests); only its output bytes go on chain, via tapeout().
///
/// INPUTS (bit i of the input byte, least significant bit first):
///   0 isUpdate      0 = launch a new site, 1 = update an existing site
///   1 sigValid      the user's EIP-712 signature checked out
///   2 hasSite       this wallet already owns a free site
///   3 folderTaken   the requested folder already belongs to someone
///   4 ownsFolder    this wallet owns the requested folder
///   5 dailyCapHit   today's launch limit (all users) is used up
///   6 updateCapHit  today's update limit for this site is used up
///
/// OUTPUTS: bit 0 = allow (1 YES, 0 NO), bits 1-3 = reason code (0 when allowed)
///   1 bad signature, 2 wallet already has a site, 3 folder taken, 4 daily launch limit,
///   5 not your site, 6 daily update limit
library RuleCircuit {
    uint32 internal constant N_IN = 7;
    uint32 internal constant N_OUT = 4;

    /// A netlist under construction. Signals 0 and 1 are the constants, inputs start at 2,
    /// and every gate adds one new signal (TAP-02 §4).
    struct Builder {
        bytes net;
        uint256 next;
    }

    function input(uint256 i) private pure returns (uint256) {
        return 2 + i;
    }

    /// One NAND record: 0x00, then the two input signals as 3-byte big-endian numbers.
    function nand(Builder memory b, uint256 x, uint256 y) private pure returns (uint256) {
        b.net = bytes.concat(b.net, bytes1(0x00), bytes3(uint24(x)), bytes3(uint24(y)));
        return b.next++;
    }

    function not_(Builder memory b, uint256 x) private pure returns (uint256) {
        return nand(b, x, x);
    }

    function and_(Builder memory b, uint256 x, uint256 y) private pure returns (uint256) {
        uint256 n = nand(b, x, y);
        return not_(b, n);
    }

    // Each step gets its own line so the gate order is fixed (Solidity does not promise
    // an evaluation order for function arguments).
    function or_(Builder memory b, uint256 x, uint256 y) private pure returns (uint256) {
        uint256 nx = not_(b, x);
        uint256 ny = not_(b, y);
        return nand(b, nx, ny);
    }

    function and3(Builder memory b, uint256 x, uint256 y, uint256 z) private pure returns (uint256) {
        uint256 xy = and_(b, x, y);
        return and_(b, xy, z);
    }

    function or3(Builder memory b, uint256 x, uint256 y, uint256 z) private pure returns (uint256) {
        uint256 xy = or_(b, x, y);
        return or_(b, xy, z);
    }

    /// The named signals of the rule, kept in memory (not on the stack).
    struct Signals {
        uint256 u;
        uint256 sig;
        uint256 has;
        uint256 taken;
        uint256 owns;
        uint256 cap;
        uint256 ucap;
        uint256 nsig;
        uint256 nhas;
        uint256 ntaken;
        uint256 nowns;
        uint256 sigL;
        uint256 sigU;
        uint256 c1;
        uint256 c2;
        uint256 c3;
        uint256 c4;
        uint256 c5;
        uint256 c6;
    }

    /// Returns the finished netlist bytes, ready for tapeout(netlist, 7, 4).
    function build() internal pure returns (bytes memory) {
        Builder memory b = Builder("", 2 + N_IN);
        Signals memory w;
        w.u = input(0);
        w.sig = input(1);
        w.has = input(2);
        w.taken = input(3);
        w.owns = input(4);
        w.cap = input(5);
        w.ucap = input(6);

        uint256 nu = not_(b, w.u);
        w.nsig = not_(b, w.sig);
        w.nhas = not_(b, w.has);
        w.ntaken = not_(b, w.taken);
        w.nowns = not_(b, w.owns);

        w.sigL = and_(b, w.sig, nu); // valid launch request
        w.sigU = and_(b, w.sig, w.u); // valid update request
        w.c1 = w.nsig; // reason 1
        w.c2 = and_(b, w.sigL, w.has); // reason 2
        w.c3 = and3(b, w.sigL, w.nhas, w.taken); // reason 3
        uint256 launchFree = and_(b, w.sigL, w.nhas);
        w.c4 = and3(b, launchFree, w.ntaken, w.cap); // reason 4
        w.c5 = and_(b, w.sigU, w.nowns); // reason 5
        w.c6 = and3(b, w.sigU, w.owns, w.ucap); // reason 6

        return finish(b, w);
    }

    /// Reason bits and the YES/NO output, then the final 4 output gates.
    function finish(Builder memory b, Signals memory w) private pure returns (bytes memory) {
        uint256 r0 = or3(b, w.c1, w.c3, w.c5); // reasons 1, 3, 5
        uint256 r1 = or3(b, w.c2, w.c3, w.c6); // reasons 2, 3, 6
        uint256 r2 = or3(b, w.c4, w.c5, w.c6); // reasons 4, 5, 6
        uint256 noA = or3(b, w.c1, w.c2, w.c3);
        uint256 noB = or3(b, w.c4, w.c5, w.c6);
        uint256 anyNo = or_(b, noA, noB);

        // TAP-02: the outputs are the LAST 4 signals, in order (allow, r0, r1, r2).
        // So invert each one first, then invert back as the final 4 gates.
        uint256 nr0 = not_(b, r0);
        uint256 nr1 = not_(b, r1);
        uint256 nr2 = not_(b, r2);
        not_(b, anyNo); // allow = NOT anyNo
        not_(b, nr0); // r0
        not_(b, nr1); // r1
        not_(b, nr2); // r2
        return b.net;
    }
}
