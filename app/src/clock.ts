// The time that pages compare with, for "5 min ago".
import { feature, number } from "doomed";

export const Clock = feature("clock", {
  state: { now: number(0) },
  actions: {},
  timers: {
    tick: {
      every: (s) => (s.now === 0 ? 50 : 30_000),
      run: (s, { now }) => {
        s.now = now;
      },
    },
  },
  view: () => null,
});
