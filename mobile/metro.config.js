const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");
const { withNativeWind } = require("nativewind/metro");

const config = getDefaultConfig(__dirname);

// Phase 0 imports the web app's plain TypeScript straight from ../src/lib. Phase 1 moves it to
// packages/core. Packages those files import (e.g. zod) must come from mobile/node_modules: on a build
// server the web app's node_modules doesn't exist.
const sharedRoot = path.resolve(__dirname, "../src/lib");
config.watchFolders = [...config.watchFolders, sharedRoot];
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const fromShared = context.originModulePath.startsWith(sharedRoot + path.sep);
  const isPackage = !/^(\.|\/|[A-Za-z]:|@\/)/.test(moduleName);
  if (fromShared && isPackage) {
    return context.resolveRequest(
      { ...context, originModulePath: path.join(__dirname, "index.ts") },
      moduleName,
      platform,
    );
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = withNativeWind(config, { input: "./global.css" });
