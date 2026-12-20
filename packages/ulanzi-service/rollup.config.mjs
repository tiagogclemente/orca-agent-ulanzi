import commonjs from '@rollup/plugin-commonjs';
import nodeResolve from '@rollup/plugin-node-resolve';
import ts from 'typescript';

/** Transpile only; type checking is `tsc --noEmit` at the root. */
const transpile = {
  name: 'transpile',
  transform(code, id) {
    if (!id.endsWith('.ts')) return null;
    const out = ts.transpileModule(code, {
      fileName: id,
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
    });
    return { code: out.outputText.replace(/\/\/# sourceMappingURL=.*$/m, ''), map: null };
  },
};

/** One file the systemd unit runs; resvg (native) stays a dependency loaded from node_modules. */
export default {
  context: 'globalThis',
  input: 'src/cli.ts',
  output: { file: 'dist/cli.mjs', format: 'es', banner: '#!/usr/bin/env node' },
  external: [/^@resvg\//],
  plugins: [
    transpile,
    commonjs(),
    nodeResolve({
      extensions: ['.ts', '.mjs', '.js'],
      browser: false,
      exportConditions: ['node'],
      preferBuiltins: true,
    }),
  ],
};
