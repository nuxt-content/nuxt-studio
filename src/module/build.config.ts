import { isAbsolute, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineBuildConfig } from 'unbuild'

const moduleOutDir = fileURLToPath(new URL('../../dist/module', import.meta.url))
const builtRuntimeImport = /^\.\/runtime\/.+\.js$/

function importPathFromModuleOutDir(id: string): string {
  const pathFromOutDir = relative(moduleOutDir, id).split(sep).join('/')
  return isAbsolute(id) && pathFromOutDir.startsWith('runtime/') ? `./${pathFromOutDir}` : id
}

export default defineBuildConfig({
  outDir: '../../dist/module',
  rollup: {
    output: { paths: importPathFromModuleOutDir },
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
    builtRuntimeImport,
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
