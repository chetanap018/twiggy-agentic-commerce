import { isIPv4 } from "node:net";

const allowedDevOrigins =
  process.env.NODE_ENV === "development"
    ? (process.env.DEV_LAN_HOSTS ?? "")
        .split(",")
        .map((host) => host.trim())
        .filter(isIPv4)
    : [];

export default {
  allowedDevOrigins,
  env: {
    DEV_WEB_ORIGINS: allowedDevOrigins
      .map((host) => `http://${host}:3000`)
      .join(","),
  },
};
