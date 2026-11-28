// Metro: usa /shared del monorepo y fuerza una sola copia de web3.js / anchor / spl-token.
const { getDefaultConfig } = require("expo/metro-config");
const path = require("path");

const projectRoot = __dirname;
const sharedRoot = path.resolve(projectRoot, "../shared");
const config = getDefaultConfig(projectRoot);

config.watchFolders = [sharedRoot];
config.resolver.nodeModulesPaths = [path.resolve(projectRoot, "node_modules")];

const SINGLETONS = ["@solana/web3.js", "@anchor-lang/core", "@solana/spl-token", "bn.js", "buffer"];
const defaultResolve = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  // Anchor referencia módulos de Node que solo usa NodeWallet/AnchorProvider.env(); en RN no existen.
  if (["fs", "os", "path"].includes(moduleName)) return { type: "empty" };
  if (moduleName === "@caja-viva/shared") {
    return { type: "sourceFile", filePath: path.join(sharedRoot, "src", "index.ts") };
  }
  if (SINGLETONS.some((m) => moduleName === m || moduleName.startsWith(m + "/"))) {
    return context.resolveRequest({ ...context, originModulePath: path.join(projectRoot, "index.ts") }, moduleName, platform);
  }
  return (defaultResolve ?? context.resolveRequest)(context, moduleName, platform);
};

module.exports = config;
