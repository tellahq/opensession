// Turbopack loader: compiles the shared frontend's StyleX calls with the app's
// own transform, so class names match the sheet build-stylex-css.ts writes.
// StyleX has no runtime; an uncompiled `stylex.create` throws on import.
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const transformUrl = pathToFileURL(
  path.resolve(
    __dirname,
    "../../core/opensession-server/src/server/stylex-transform.ts",
  ),
).href;

module.exports = function stylexLoader(source) {
  const callback = this.async();
  const file = this.resourcePath;

  import(transformUrl)
    .then(async ({ usesStylex, transformStylex }) => {
      if (!usesStylex(file, source)) return callback(null, source);
      const { code } = await transformStylex(file, source, "build");
      callback(null, code);
    })
    .catch(callback);
};
