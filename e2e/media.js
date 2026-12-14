import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Chromium fake-media flags need ASCII paths, so generated fixtures live under OS temp (never committed).
export const MEDIA_DIR = join(tmpdir(), 'seesound-e2e');
export const CAMERA_Y4M = join(MEDIA_DIR, 'camera.y4m');
export const MIC_WAV = join(MEDIA_DIR, 'mic.wav');
