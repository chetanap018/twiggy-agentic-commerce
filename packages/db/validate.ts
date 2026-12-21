import { validate } from "./data.js";
const report = validate();
console.log(report);
if (
  report.closed !== 9 ||
  report.untrustedOutliers.length !== 8 ||
  report.zeroSpice !== 430
)
  throw Error("Unexpected v1 availability, description or spice distribution");
