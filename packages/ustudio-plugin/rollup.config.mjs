import commonjs from '@rollup/plugin-commonjs';
import nodeResolve from '@rollup/plugin-node-resolve';

/**
 * One file Ulanzi Studio runs on its own Node, with `ws` bundled (its Node 20 has no WebSocket client). ws's
 * optional native helpers are left out: it falls back to plain JavaScript without them.
 */
export default {
  input: 'src/app.mjs',
  output: { file: 'com.ulanzi.ulanzistudio.orcaagent.ulanziPlugin/plugin/app.js', format: 'cjs' },
  external: ['bufferutil', 'utf-8-validate'],
  plugins: [nodeResolve({ preferBuiltins: true, exportConditions: ['node'] }), commonjs()],
};
