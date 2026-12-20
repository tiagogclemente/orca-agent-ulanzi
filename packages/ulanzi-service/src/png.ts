import { Resvg } from '@resvg/resvg-js';

/** How many distinct images are kept: a deck redraws the same few images over and over. */
const CACHE_SIZE = 256;

/**
 * Rasterises the key SVGs of core's renderer to PNG at the deck's pixel size, with a small cache by SVG text so an
 * unchanged key costs no render. The SVGs name their own font stack; system fonts are loaded once.
 */
export class PngRenderer {
  private readonly cache = new Map<string, Buffer>();
  private readonly size: number;

  constructor(size: number) {
    this.size = size;
  }

  /** PNG of `svg`, `width` px wide (the key size by default; the wide strip passes its own). */
  render(svg: string, width: number = this.size): Buffer {
    const id = `${width}:${svg}`;
    const hit = this.cache.get(id);
    if (hit) {
      this.cache.delete(id);
      this.cache.set(id, hit);
      return hit;
    }
    const png = new Resvg(svg, {
      fitTo: { mode: 'width', value: width },
      font: { loadSystemFonts: true },
    })
      .render()
      .asPng();
    this.cache.set(id, png);
    if (this.cache.size > CACHE_SIZE) this.cache.delete(this.cache.keys().next().value!);
    return png;
  }
}
