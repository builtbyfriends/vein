// The look of the review page. It is dark only, because the colors of code and of changed lines are picked for one theme.
import type { Color, Design } from "doomed";

const same = (dark: number): Color => ({ light: dark, dark });

export const design: Design = {
  theme: "dark",
  page: 0,
  color: {
    background: same(0x09090a),
    surface: same(0x121213),
    surfaceLow: same(0x1a1a1b),
    surfaceHigh: same(0x28292a),
    control: same(0x29292b),
    border: same(0x212224),
    borderStrong: same(0x37383b),
    text: same(0xe3e4e6),
    muted: same(0x949597),
    contrast: same(0xe3e4e6),
    accent: same(0x606acc),
    info: same(0xb0bbff),
    warning: same(0xe5b454),
    danger: same(0xff6b55),
    success: same(0x74e072),
    focusRing: same(0x606acc),
  },
  space: { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 },
  text: { xs: 12, sm: 13, md: 15, lg: 20, xl: 24 },
  radius: { sm: 6, md: 10, lg: 12, full: 999 },
  layout: { sidebar: 320 },
  motion: { preset: "crisp", fast: 110, normal: 150, slow: 240 },
};
