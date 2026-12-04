// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// The launch/update rule in plain Solidity, for checking the circuit. Must match script/RuleCircuit.sol.
/// Returns the packed output byte: bit 0 = allow, bits 1-3 = reason.
library Rule {
    function expected(uint256 n) internal pure returns (uint8) {
        bool isUpdate = n & 1 != 0;
        bool sigValid = n & 2 != 0;
        bool hasSite = n & 4 != 0;
        bool folderTaken = n & 8 != 0;
        bool ownsFolder = n & 16 != 0;
        bool dailyCapHit = n & 32 != 0;
        bool updateCapHit = n & 64 != 0;
        uint8 reason;
        if (!sigValid) reason = 1;
        else if (!isUpdate) reason = hasSite ? 2 : folderTaken ? 3 : dailyCapHit ? 4 : 0;
        else reason = !ownsFolder ? 5 : updateCapHit ? 6 : 0;
        return (reason == 0 ? 1 : 0) | (reason << 1);
    }
}
