# Spotlight and band-mask check on video

Status: in progress. Started 2026-12-22. No phone screenshots reviewed yet.

## Setup

- App: `npm run dev`, branch `Turuu` at `f70bc88`, opened on the phone at `/ar.html?debug` through a Cloudflare tunnel.
- Videos 1 to 5 use Band mode, videos 6 to 8 use Speaker mode. Three screenshots each, a few seconds apart.
- Each video loops one steady shot, full-screen on a monitor, so the screenshots are of the same scene.
- The videos' own sound is muted and one music track plays instead (`music_edm_progressive_house.wav` from the music gate
  test set). The effects and beams only start when the app hears music, and talks have none. This check is about
  where the light lands, not about whether each video's own sound starts the effects.
- All videos are from DVIDS, listed there as public domain.

| # | Video | Shot (min:s) | What is in the shot |
|---|---|---|---|
| 1 | [The War and Treaty, Sigonella](https://www.dvidshub.net/video/941848) | 1:38 to 1:48 | Dark stage, band, audience in silhouette in front |
| 2 | [Max Impact, Mountain Home](https://www.dvidshub.net/video/607030) | 5:20 to 5:50 | Small distant band under a tent, bystanders close to the camera |
| 3 | [RaeLynn, Naples](https://www.dvidshub.net/video/969894) | 0:08 to 0:12 | Daylight stage, band, audience backs in front |
| 4 | [Airmen of Note, TPAC](https://www.dvidshub.net/video/961415) | 0:00 to 0:05 | Big band on a theatre stage, seated audience at the lower right |
| 5 | [Army Europe and Africa Band, Riga](https://www.dvidshub.net/video/1031404) | 1:02 to 1:26 | Full orchestra, wide shot |
| 6 | [Hanging Lake Trail reopening](https://www.dvidshub.net/video/1012527) | 0:40 to 1:10 | One person at a podium, a loudspeaker on the ground beside them |
| 7 | [USDC groundbreaking](https://www.dvidshub.net/video/359898) | 4:10 to 4:38 | One person at a podium, a seated row behind, audience in front |
| 8 | [2017 Air & Space Conference](https://www.dvidshub.net/video/552791) | 36:12 to 36:21 | Two people at podiums, dark audience in front |

## Results

| # | Beams land on people or speakers | A beam lights empty background | Effects spill onto the audience | Notes |
|---|---|---|---|---|
| 1 | not run | not run | not run | |
| 2 | not run | not run | not run | |
| 3 | not run | not run | not run | |
| 4 | not run | not run | not run | |
| 5 | not run | not run | not run | |
| 6 | not run | not run | not run | |
| 7 | not run | not run | not run | |
| 8 | not run | not run | not run | |

## How the app is meant to behave (from the code)

- Speaker mode covers the whole view with the effects on purpose (`src/ar/screenFx.js`), so effects over the audience are
  expected in videos 6 to 8. Only Band mode limits them to the band.
- In Band mode, when the detector finds nobody, the effects cover everything above the audience line instead of the band.
- If the detector is off, too slow or still loading, the beams go to fixed positions. Screenshots taken in that state say
  nothing about aiming, so the players row of the `?debug` panel is checked in each one.
