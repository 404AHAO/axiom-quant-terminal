const fs = require("node:fs");
const path = require("node:path");

const projectRoot = path.resolve(__dirname, "..");
const outputRoot = path.join(projectRoot, "www");

// 只复制网页运行时需要的文件，避免把服务端脚本、测试产物和密钥材料带入 App。
const staticFiles = [
  "account-avatar.jpg",
  "admin.js",
  "app.js",
  "auth-config.js",
  "auth.css",
  "auth.js",
  "chart-tools.css",
  "cloud-sync.js",
  "favicon.svg",
  "index.html",
  "market-depth.css",
  "market-icons.css",
  "opening-command.css",
  "styles.css",
  "themes.css"
];

const staticDirectories = ["vendor"];

function assertSafeOutput() {
  const relative = path.relative(projectRoot, outputRoot);
  if (relative !== "www" || relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error(`拒绝写入不安全的输出目录：${outputRoot}`);
  }
}

assertSafeOutput();
fs.rmSync(outputRoot, { recursive: true, force: true });
fs.mkdirSync(outputRoot, { recursive: true });

for (const file of staticFiles) {
  const source = path.join(projectRoot, file);
  if (!fs.existsSync(source)) {
    throw new Error(`缺少 iOS 网页资源：${file}`);
  }
  fs.copyFileSync(source, path.join(outputRoot, file));
}

for (const directory of staticDirectories) {
  const source = path.join(projectRoot, directory);
  if (!fs.existsSync(source)) {
    throw new Error(`缺少 iOS 网页目录：${directory}`);
  }
  fs.cpSync(source, path.join(outputRoot, directory), { recursive: true });
}

// 在 JavaScript 执行前标记原生容器，避免把 capacitor://localhost 误判为本地 Node 服务。
const indexPath = path.join(outputRoot, "index.html");
const indexHtml = fs.readFileSync(indexPath, "utf8");
const nativeMarker = '<script>window.__AXIOM_IOS_NATIVE__ = true;</script>';
fs.writeFileSync(indexPath, indexHtml.replace("<head>", `<head>\n    ${nativeMarker}`));

console.log(`iOS 网页资源已生成：${outputRoot}`);
