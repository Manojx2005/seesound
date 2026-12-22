# AR view on real phones

Status: in progress. Started 2026-12-22. No phone results recorded yet.

Setup: `npm run dev` on a Windows 11 computer (Node 24.15.0), branch `Turuu` at `f70bc88`, which contains the AR
updates merged on 2026-12-21. Phones open the app through the Cloudflare quick tunnel behind the ARカメラ QR code.

Checked on the computer before the phone tests: ARカメラ shows the QR code, its tunnel address appeared in about
6 seconds, and the AR page loads through that public address (HTTP 200).

"Seconds" is the time from tapping the button, with music already playing, until the effects started.

| Phone model | Browser | Test | Works | Seconds until effects started | Notes |
|---|---|---|---|---|---|
| | | 1. Spotify or YouTube Music on the phone, 「この端末で流れている音楽で試す」, no spotlights | not run | | |
| | | 2a. MP3 with 「この端末の曲を選んで再生」, normal volume | not run | | |
| | | 2b. Same MP3, volume at 0 | not run | | |
| (computer) | | 3. 「このパソコンの音を聴く」, YouTube tab shared with tab audio | not run | | |
| | | 4a. Talking next to the phone, music paused: no reaction | not run | n/a | |
| | | 4b. Fan: no reaction | not run | n/a | |
| | | 4c. TV talk show: no reaction | not run | n/a | |
| | | 5a. Full-screen button | not run | n/a | |
| | | 5b. Landscape | not run | n/a | |
| | | 5c. All four effects: プリズム, グリッチ, ドリーム, 万華鏡 | not run | n/a | |

## Failures

None recorded yet. Each failure will list its screenshot or screen recording on the shared drive.

## Known limits stated by the app

- iPhone: using the microphone stops music from other apps, so the app itself tells iPhone users to choose
  「曲を選んで再生」 instead of test 1.
- iPhone Safari has no full-screen mode for web pages. The app suggests adding SeeSound to the home screen.
