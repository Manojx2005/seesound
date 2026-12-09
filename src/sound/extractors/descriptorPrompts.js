export const CLAP_DESCRIPTOR_MODEL = 'Xenova/clap-htsat-unfused';
export const CLAP_DIM = 512;

export const DESCRIPTOR_PROMPTS = Object.freeze([
  { id: 'warm', label: 'Warm', text: 'warm, rich, rounded musical sound' },
  { id: 'bright', label: 'Bright', text: 'bright, crisp, sparkling high-frequency musical sound' },
  { id: 'dark', label: 'Dark', text: 'dark, shadowy, sombre low-register musical sound' },
  { id: 'dreamy', label: 'Dreamy', text: 'dreamy, floating, ethereal atmospheric music' },
  { id: 'aggressive', label: 'Aggressive', text: 'aggressive, fierce, heavy, hard-hitting music' },
  { id: 'smooth', label: 'Smooth', text: 'smooth, silky, gentle, flowing musical texture' },
  { id: 'metallic', label: 'Metallic', text: 'metallic, ringing, steely, clangorous musical timbre' },
  { id: 'airy', label: 'Airy', text: 'airy, breathy, light, open, spacious musical sound' },
].map(Object.freeze));
