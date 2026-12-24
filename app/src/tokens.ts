// Ink on paper. Color only ever says how something is doing, so that it stands out when it is there.
import type { Design } from "doomed";

export const design: Design = {
  theme: "system",
  page: 0,
  color: {
    background: { light: 0xffffff, dark: 0x131312 },
    surface: { light: 0xffffff, dark: 0x131312 },
    surfaceLow: { light: 0xf8f8f6, dark: 0x0d0d0c },
    surfaceHigh: { light: 0xf3f3f0, dark: 0x1e1e1c },
    control: { light: 0xecece8, dark: 0x262624 },
    border: { light: 0xe7e7e2, dark: 0x282826 },
    borderStrong: { light: 0xcfcfc8, dark: 0x464642 },
    text: { light: 0x1a1a18, dark: 0xebebe6 },
    muted: { light: 0x6a6a64, dark: 0x9b9b94 },
    contrast: { light: 0x1a1a18, dark: 0xebebe6 },
    accent: { light: 0x1a1a18, dark: 0xebebe6 },
    info: { light: 0x2459c9, dark: 0x8ab0ff },
    warning: { light: 0x946000, dark: 0xe5b454 },
    danger: { light: 0xc4302b, dark: 0xff8178 },
    success: { light: 0x1b7a43, dark: 0x5fcf8a },
    focusRing: { light: 0x2459c9, dark: 0x8ab0ff },
  },
  space: { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 },
  text: { xs: 11, sm: 12, md: 13, lg: 15, xl: 22 },
  radius: { sm: 6, md: 8, lg: 12, full: 999 },
  layout: { sidebar: 336 },
  motion: { preset: "crisp", fast: 110, normal: 150, slow: 240 },
};
