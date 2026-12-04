// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {XLayer, IProcessorFull, IOpenerFull} from "./XLayer.sol";

/// DomainBinding functions used here (TAP-10 Appendix A).
interface IDomainBindingFull {
    function monthlyFee() external view returns (uint256);
    /// Holder only; months 1-120; msg.value = months * monthlyFee(); not refundable.
    function bind(string calldata name, address container, uint256 months) external payable;
    /// True when this name is paid for this container and not expired.
    function isLive(string calldata name, address container) external view returns (bool);
}

/// Binds the on-chain name <id>.2.101.tape to the container for 120 months (the maximum).
/// Official DeWEB viewers only show containers with a live binding. On X Layer the fee reads 0.
/// Must run while the launcher wallet still holds the circuit NFT (holder only).
/// Dry run: CIRCUIT_ID=10 forge script script/BindName.s.sol --rpc-url xlayer --account launcher --sender <LAUNCHER>
/// Real run: add --broadcast
contract BindName is Script {
    uint256 constant MONTHS = 120;

    function run() external returns (string memory name) {
        require(block.chainid == XLayer.CHAIN_ID, "not X Layer");
        uint256 id = vm.envUint("CIRCUIT_ID");
        address me = msg.sender;
        IOpenerFull opener = IOpenerFull(XLayer.OPENER);

        require(IProcessorFull(XLayer.PROCESSOR).ownerOf(id) == me, "you do not hold this circuit");
        require(opener.isOpened(XLayer.PROCESSOR, id), "open the container first (OpenContainer)");

        address container = opener.accountOf(XLayer.PROCESSOR, id);
        // <circuit id>.2.<processor number>.tape  (area 2 = X Layer, TAP-10)
        name = string.concat(vm.toString(id), ".2.", vm.toString(XLayer.PROCESSOR_NUMBER), ".tape");
        IDomainBindingFull binding = IDomainBindingFull(XLayer.DOMAIN_BINDING);
        console2.log("name:", name);
        console2.log("container:", container);

        if (binding.isLive(name, container)) {
            console2.log("already live: nothing to do");
            return name;
        }

        uint256 value = MONTHS * binding.monthlyFee();
        console2.log("fee for 120 months (wei):", value);
        require(value == 0, "binding is no longer free: stop and check");

        vm.startBroadcast(me);
        binding.bind{value: value}(name, container, MONTHS);
        vm.stopBroadcast();

        require(binding.isLive(name, container), "name is not live after bind");
        console2.log("name is live for 120 months");
    }
}
