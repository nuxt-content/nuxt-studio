import { defineBuildConfig } from 'unbuild'
import { relative, resolve } from 'pathe'

export default defineBuildConfig({
  outDir: '../../dist/module',
  hooks: {
    'rollup:options'(ctx, options) {
      // Runtime imports are externalised with absolute ids; render them relative to the published output.
      const outDir = resolve(ctx.options.rootDir, ctx.options.outDir)
      for (const output of [options.output].flat()) {
        if (output) {
          output.paths = id => id.startsWith(`${outDir}/`) ? relative(outDir, id) : id
        }
      }
    },
  },
  externals: [
    'ufo',
    'defu',
    'destr',
    'unstorage',
    'unstorage/drivers/fs',
    'chokidar',
    'anymatch',
    'readdirp',
    'picomatch',
    'normalize-path',
    'postcss',
    'nuxt-component-meta',
    'untyped',
  ],
  entries: [
    './src/module',
    {
      input: './src/runtime/',
      outDir: `../../dist/module/runtime`,
      addRelativeDeclarationExtensions: true,
      ext: 'js',
      pattern: [
        '**',
        '!**/*.stories.{js,cts,mts,ts,jsx,tsx}', // ignore storybook files
        '!**/*.{spec,test}.{js,cts,mts,ts,jsx,tsx}', // ignore tests
      ],
      esbuild: {
        jsxImportSource: 'vue',
        jsx: 'automatic',
        jsxFactory: 'h',
      },
    },
  ],
})
