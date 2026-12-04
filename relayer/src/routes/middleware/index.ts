import { filterCorsMD } from "./header/filterCorsMD";
import validateFolderMD from "./params/validateFolderMD";
import validateLaunchBodyMD from "./body/validateLaunchBodyMD";
import validateAddressMD from "./params/validateAddressMD";
import validateContactBodyMD from "./body/validateContactBodyMD";
import contactLimiterMD from "./header/contactLimiterMD";

const statusMD = [filterCorsMD];
const limitsMD = [filterCorsMD];
const siteMD = [filterCorsMD, validateFolderMD];
const launchMD = [filterCorsMD, validateLaunchBodyMD];
const ownerMD = [filterCorsMD, validateAddressMD];
const contactKeyMD = [filterCorsMD];
const contactMD = [filterCorsMD, contactLimiterMD, validateContactBodyMD];
const contactInboxMD = [filterCorsMD];

const routeMD = {
  statusMD,
  limitsMD,
  siteMD,
  launchMD,
  ownerMD,
  contactKeyMD,
  contactMD,
  contactInboxMD,
};

export default routeMD;
