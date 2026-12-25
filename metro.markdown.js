// Lets the app import a Markdown file as text, so that it shows the same PRIVACY.md as the repository.
const { getDefaultConfig } = require('expo/metro-config');

const upstream = require(getDefaultConfig(__dirname).transformer.babelTransformerPath);

module.exports = {
  ...upstream,
  transform: (args) =>
    upstream.transform(
      args.filename.endsWith('.md') ? { ...args, src: `export default ${JSON.stringify(args.src)};` } : args,
    ),
};
