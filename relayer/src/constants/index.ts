// global constants

/** Reason codes returned by circuit #10 (see contracts/script/RuleCircuit.sol). */
export const REASONS: Record<number, string> = {
  0: "OK",
  1: "Signature is not valid",
  2: "This wallet already has a free site",
  3: "That folder name is taken",
  4: "Today's free launches are used up, try again tomorrow",
  5: "You do not own this site",
  6: "Today's update limit for this site is used up",
};
