// How the app looks: Linear's colors, sizes and timing, measured in its web app in December 2026. It follows the computer between light and dark.
// The dark colors of its review page come from screenshots. Those are in the colors of one display, so they were converted to sRGB first.
import type { Color, Design } from "doomed";

const color = (light: number, dark: number): Color => ({ light, dark });

/** What lines of code are drawn on. Text has to be readable on all of these. */
const lines = {
  /** A side of the split view that has no line there. */
  surface: color(0xf4f4f4, 0x131315),
  surfaceLow: color(0xffffff, 0x1a1a1b),
  /** Added, removed, and the line that a link goes to. */
  surfaceHigh: color(0xe3eee5, 0x1d3823),
  control: color(0xf7e3e4, 0x40221f),
  background: color(0xe3f1ff, 0x263448),
  /** The number of an edited line. */
  info: color(0x1f5fbf, 0x6ea8ff),
  text: color(0x2f2f31, 0xe3e4e6),
  /** Linear's is 0x959597, which is hard to read on an added line. */
  muted: color(0x5b5c5e, 0x9c9c9e),
  danger: color(0xb8172d, 0xf08a85),
};

export const design: Design = {
  theme: "system",
  page: 0,
  color: {
    background: color(0xeeeeef, 0x09090a),
    surface: color(0xf8f8f9, 0x121213),
    surfaceLow: color(0xffffff, 0x1a1a1b),
    surfaceHigh: color(0xffffff, 0x1d1e1f),
    control: color(0xe4e4e5, 0x232325),
    border: color(0xdedede, 0x232325),
    borderStrong: color(0xd2d2d2, 0x3f4042),
    text: color(0x2f2f31, 0xe2e3e5),
    muted: color(0x5b5c5e, 0x949597),
    contrast: color(0x1b1b1b, 0xffffff),
    // Linear's own light accent is 0x6d78d5. White isn't readable on it, so this one is darker.
    accent: color(0x5e69c1, 0x5e69d1),
    // These are close to Linear's, and a little stronger where they have to be to stay readable on a selected row.
    info: color(0x3a59cf, 0x7a88ff),
    warning: color(0x7f5d00, 0xedbf0a),
    danger: color(0xc31930, 0xff8583),
    success: color(0x007317, 0x3de261),
    focusRing: color(0x6d78d5, 0x5e69d1),
    /** Names of new files, which are quieter than the counts next to them. Doomed has no name for this one, and the app has no other use for it. */
    function: color(0x18732b, 0x38b24f),
  },
  palettes: {
    /** Line numbers. Those of lines that didn't change are `borderStrong`, because they matter less. Linear has them at 0x575759, which is too dark to read. */
    lines: { ...lines, success: color(0x18732b, 0x40bb56), borderStrong: color(0x707072, 0x88888a) },
    /** Code. A drawing can only use the names that Doomed has, so `INK` in `highlight.ts` says what each one is here. */
    code: {
      ...lines,
      warning: color(0x805400, 0xffdf9f),
      accent: color(0xa82a86, 0xf79ce1),
      contrast: color(0x7438c9, 0xca9cfc),
      borderStrong: color(0x9a4600, 0xf7bf8c),
      border: color(0x0a6490, 0x77cff6),
      info: color(0x4a50c8, 0x8ea7ff),
      success: color(0x0b6b60, 0x83dcdc),
    },
  },
  space: { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 },
  text: { xs: 12, sm: 13, md: 15, lg: 20, xl: 24 },
  radius: { sm: 8, md: 10, lg: 12, full: 999 },
  layout: { sidebar: 320 },
  motion: { preset: "crisp", fast: 100, normal: 250, slow: 350 },
};
