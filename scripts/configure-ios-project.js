const fs = require("node:fs");
const path = require("node:path");

const projectRoot = path.resolve(__dirname, "..");
const projectFile = path.join(
  projectRoot,
  "ios",
  "App",
  "App.xcodeproj",
  "project.pbxproj"
);
const infoPlist = path.join(projectRoot, "ios", "App", "App", "Info.plist");

function replaceRequired(content, pattern, replacement, label) {
  if (!pattern.test(content)) {
    throw new Error(`未找到需要配置的 iOS 项目项：${label}`);
  }
  return content.replaceAll(pattern, replacement);
}

let project = fs.readFileSync(projectFile, "utf8");
project = replaceRequired(
  project,
  /IPHONEOS_DEPLOYMENT_TARGET = 13\.0;/g,
  "IPHONEOS_DEPLOYMENT_TARGET = 16.2;",
  "IPHONEOS_DEPLOYMENT_TARGET"
);
project = replaceRequired(
  project,
  /TARGETED_DEVICE_FAMILY = "1,2";/g,
  'TARGETED_DEVICE_FAMILY = "1";',
  "TARGETED_DEVICE_FAMILY"
);
project = replaceRequired(
  project,
  /MARKETING_VERSION = 1\.0;/g,
  "MARKETING_VERSION = 1.0.1;",
  "MARKETING_VERSION"
);
project = replaceRequired(
  project,
  /CURRENT_PROJECT_VERSION = 1;/g,
  "CURRENT_PROJECT_VERSION = 2;",
  "CURRENT_PROJECT_VERSION"
);
fs.writeFileSync(projectFile, project);

// iOS 16 设备使用 arm64，不再保留模板中的旧 armv7 设备能力声明。
let plist = fs.readFileSync(infoPlist, "utf8");
plist = replaceRequired(
  plist,
  /<string>armv7<\/string>/g,
  "<string>arm64</string>",
  "UIRequiredDeviceCapabilities"
);
fs.writeFileSync(infoPlist, plist);

console.log("iOS 工程已适配 iPhone 13 Pro Max / iOS 16.2");
