// The two seats with the car between them: on the main menu, where you pick one, and on the FRIEND page, where it says
// who got which.
import { SEATS } from './copy.js';
import { choice } from './controls.js';
import { h } from './dom.js';
import { carPlan } from './unit.js';

/** @typedef {import('../types').Role} Role */

/**
 * @param {() => Role} get whose seat is yours
 * @param {(role: Role) => void} take
 */
export function seatChoice(get, take) {
  const card = (/** @type {Role} */ r) => [h('b', null, SEATS[r].name), h('small', null, SEATS[r].job), h('i', { class: 'who' })];
  const seats = choice({ label: 'Your seat', className: 'seats', options: [['driver', card('driver')], ['navigator', card('navigator')]], get, set: take });
  const plan = carPlan(take);
  seats.options[0].after(plan.el);
  return {
    ...seats,
    /** @param {'ai' | 'friend'} mate who sits in the other one */
    sync(mate) {
      const mine = get();
      seats.sync();
      plan.sync(mine, mate === 'friend' ? ':)' : 'AI');
      seats.options.forEach((b, i) => { b.lastElementChild.textContent = (i === 0) === (mine === 'driver') ? 'YOU' : mate === 'friend' ? 'FRIEND' : 'AI'; });
    },
  };
}
