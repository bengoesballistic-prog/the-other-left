// Paints a few ground layers off the main thread. See paintAhead in textures.js.
import { paintGround } from './paint.js';

onmessage = (e) => {
  const { colour, slopes } = paintGround(e.data.size, e.data.which);
  /** @type {any} */ (self).postMessage({ colour, slopes }, [colour.buffer, slopes.buffer]);
};
