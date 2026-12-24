// The spruce forest. Its look is the default one in look.js, so there is little to say here.
import { createWorld, prepareWorld } from '../world.js';
import { createForest } from '../forest.js';
import { createProps } from '../props.js';

/** @returns {import('../../types').PlaceView} */
export default function forestView() {
  let ground, forest;
  return {
    look: {},
    prepare: prepareWorld,
    world: (ctx) => [
      ['Digging the road', () => (ground = createWorld(ctx))],
      ['Planting trees', () => (forest = createForest(ctx))],
      ['Inviting spectators', () => createProps(ctx)],
    ],
    finish() { if (forest?.sunMap) ground.useSunMap(forest.sunMap); },     // far shadows on the ground match the trees
  };
}
