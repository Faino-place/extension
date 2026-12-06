// Bundles winkNLP with its English model, but leaves the model data as the package's own JSON files.
const result = await Bun.build({
  entrypoints: ['./entry.mjs'], target: 'browser', format: 'esm', minify: false, outdir: './out',
  external: ['./wink-model-data.mjs'],
  plugins: [{ name: 'wink-model-json', setup(build) {
    build.onLoad({ filter: /languages\/cur\/models\/[a-z-]+\.json$/ }, ({ path }) => ({ contents: `module.exports = globalThis.winkEnglishModels[${JSON.stringify(path.split('/').pop())}];`, loader: 'js' }));
  } }],
});
if (!result.success) { console.error(result.logs); process.exit(1); }
