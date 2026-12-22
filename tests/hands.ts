import type { Side } from '../src/sim/boat.ts';
import { random } from '../src/sim/math.ts';
import { STEP, type Race } from '../src/sim/race.ts';
import { drive, makeRival, type Rival } from '../src/sim/rival.ts';

/**
 * Plays with the same buttons a person has. A rival's head decides what to do on a copy of the boat,
 * and the buttons follow, so a race like this can be recorded and played again.
 */
export class Hands {
  private readonly head: Rival;
  private down: Side | 0 = 0;
  private tap: Side | 0 = 0;
  private tapped = 0;
  private readonly rnd: () => number;
  private readonly race: Race;
  private readonly gas: number;

  constructor(race: Race, { loose = 0.12, wits = 0.8, gas = 1, seed = 5, cut = false } = {}) {
    this.race = race;
    this.gas = gas;
    this.head = makeRival({ ...race.player }, 0, loose, wits, seed, cut);
    this.rnd = random(seed * 13);
  }

  step() {
    const { race, head } = this;
    if (race.phase !== 'jalan') return;
    if (this.tap && race.time - this.tapped > 0.08) {
      race.release(this.tap);
      this.tap = 0;
    }
    const me = race.player;
    const { hold, held } = head.boat;
    Object.assign(head.boat, me, { hold, held: hold ? held + STEP : 0 });
    const stroke = drive(head, race.obstacles, [head.boat, ...race.boats.slice(1)], race.time, STEP, 0);
    const want = head.boat.hold;
    if (want !== this.down) {
      if (this.down) race.release(this.down);
      this.down = 0;
      // Pressing a side is a stroke as well, so wait for the beat.
      if (want && me.since > 0.44) {
        if (this.tap) race.release(this.tap);
        this.tap = 0;
        race.press((this.down = want));
        return;
      }
    }
    if (stroke) {
      const side = this.down ? (-this.down as Side) : (-me.last as Side);
      if (this.tap) race.release(this.tap);
      race.press((this.tap = side));
      this.tapped = race.time;
    }
    if (this.gas && me.energy > 0.35 && !this.down && this.rnd() < this.gas * 0.03) race.gas();
  }
}

/** Plays until the finish, or gives up after `limit` seconds. */
export function run(race: Race, o: ConstructorParameters<typeof Hands>[1] = {}, limit = 300): Race {
  const hands = new Hands(race, o);
  race.start();
  while (race.phase !== 'selesai' && race.time < limit) {
    hands.step();
    race.step();
    race.events.length = 0;
  }
  return race;
}
