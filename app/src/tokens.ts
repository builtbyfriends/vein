// The IBM Carbon v11 palette that Vein's operator console uses, so that both look like one product.
import type { Design } from "doomed";

export const design: Design = {
  theme: "system",
  page: 0,
  color: {
    background: { light: 0xf4f4f4, dark: 0x161616 },
    surfaceLow: { light: 0xf4f4f4, dark: 0x161616 },
    surface: { light: 0xffffff, dark: 0x262626 },
    surfaceHigh: { light: 0xe8e8e8, dark: 0x333333 },
    control: { light: 0xe0e0e0, dark: 0x393939 },
    border: { light: 0xe0e0e0, dark: 0x393939 },
    borderStrong: { light: 0x8d8d8d, dark: 0x6f6f6f },
    text: { light: 0x161616, dark: 0xf4f4f4 },
    muted: { light: 0x525252, dark: 0xc6c6c6 },
    contrast: { light: 0x161616, dark: 0xffffff },
    accent: { light: 0x0f62fe, dark: 0x0f62fe },
    info: { light: 0x0043ce, dark: 0xa6c8ff },
    warning: { light: 0x8e6a00, dark: 0xfddc69 },
    danger: { light: 0xda1e28, dark: 0xff8389 },
    success: { light: 0x198038, dark: 0x6fdc8c },
    focusRing: { light: 0x0f62fe, dark: 0xffffff },
  },
  space: { xs: 4, sm: 8, md: 16, lg: 24, xl: 40 },
  text: { xs: 12, sm: 13, md: 14, lg: 18, xl: 26 },
  radius: { sm: 0, md: 0, lg: 0, full: 2 },
  layout: { sidebar: 232 },
  motion: { preset: "crisp", fast: 110, normal: 150, slow: 240 },
};
