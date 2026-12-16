const { existsSync } = require("node:fs");

/**
 * Adds Firebase's google-services.json, which Android needs for notifications, to app.json. On EAS it
 * comes from a file variable, see PHASE5.md. Without it the app still builds, but can't be notified while
 * it's closed.
 */
module.exports = ({ config }) => {
  const file = process.env.GOOGLE_SERVICES_JSON ?? "./google-services.json";
  if (existsSync(file)) config.android.googleServicesFile = file;
  else console.warn("No google-services.json: notifications won't work on Android.");
  return config;
};
