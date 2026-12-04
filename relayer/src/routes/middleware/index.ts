import { filterCorsMD } from "./header/filterCorsMD";
import validateFolderMD from "./params/validateFolderMD";
import validateLaunchBodyMD from "./body/validateLaunchBodyMD";
import validateAddressMD from "./params/validateAddressMD";

const statusMD = [filterCorsMD];
const limitsMD = [filterCorsMD];
const siteMD = [filterCorsMD, validateFolderMD];
const launchMD = [filterCorsMD, validateLaunchBodyMD];
const ownerMD = [filterCorsMD, validateAddressMD];

const routeMD = {
  statusMD,
  limitsMD,
  siteMD,
  launchMD,
  ownerMD,
};

export default routeMD;
