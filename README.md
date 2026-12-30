<p align="center">
  <img src="docs/readme/hero.svg" alt="SeeSound: see music the way people with chromesthesia might" width="100%">
</p>

<p align="center">
  <a href="#see-it">See it</a> ·
  <a href="#every-note-has-a-colour">Colours</a> ·
  <a href="#point-your-camera-at-the-music">AR camera</a> ·
  <a href="#every-song-becomes-a-poster">Posters</a> ·
  <a href="#play-it-yourself">Play</a> ·
  <a href="#try-it">Try it</a> ·
  <a href="docs/guide.md">Full guide</a>
</p>

Some people see colours when they hear music. It is called **chromesthesia**. SeeSound listens to the music around you and paints it live: every chord, beat and melody note becomes colour and light, in your browser.

## See it

<img src="docs/readme/listen.webp" alt="The Listen screen: a large A minor chord with glowing ribbons, the next chord and a growing poster" width="100%">

Play a song near the microphone, or open a file. One ribbon for each note of the chord, a glow for each note of the melody, a ripple on every beat.

## Every note has a colour

<p align="center"><img src="docs/readme/notes.svg" alt="One octave of a piano, each key in the colour of its note: C pink-red, D peach, E yellow, F green, G light blue, A lavender, B pink" width="760"></p>

The same note always has the same colour, so after a while you can start to *read* a song by looking at it. Chromesthesia differs from person to person: these colours are SeeSound's own, chosen to be easy to tell apart. Yours are different? Press the colour wheel and choose your own, or find them in a short game: seven sounds, one tap each.

## Point your camera at the music

<img src="docs/readme/looks.webp" alt="The AR camera: a satin flower, a door into a landscape, that landscape, a song's finished flower and a garden of them" width="100%">

**What does your song look like?** Every song grows its own flower while it plays. Keep it in your garden or send it to a friend. **Bloom** opens the flower wherever you tap, **Door** opens a way into the music's own place, and **World** takes you there.

<img src="docs/readme/ar.webp" alt="Four AR camera effects: Prism, Glitch, Dream and Kaleido" width="100%">

**Ribbons** come in four styles, **Prism, Glitch, Dream and Kaleido**. They float in the room and pass *behind* people. High notes rise higher and glow smaller. Press the red button to record it all as one video.

## Every song becomes a poster

<img src="docs/readme/styles.webp" alt="Twelve posters, one in each style, for made-up songs" width="100%">

Twelve styles, drawn from the song's own chords, key and loudness. The same song keeps its poster, and **Shuffle** finds another version. *(The songs shown here are made up.)*

## Play it yourself

<img src="docs/readme/play.webp" alt="Sheet music practice: a note and its place on a guitar, a chord to strum, the same note on a cello, the game Find the note, and the list of free sheet music" width="100%">

Open your sheet music as a PDF, photo, MuseScore, MusicXML or MIDI file. SeeSound shows each note or chord and where your fingers go, listens while you play, and waits until it is right.

- **Eight instruments:** guitar, bass guitar, ukulele, violin, viola, cello, double bass and piano
- **Made easier:** simpler chords, the easiest capo, an example to listen to, one bar on repeat, and a small game, **Find the note**
- **A band's sheet?** Get the tune and everybody's chords as one part for you
- **Your own tune?** Write it on a piano in the app and practise it
- **No sheet?** Start with ten free guitar pieces, or practise the chords of a recording

## And there is more

| | |
|---|---|
| 🎹 **Play along** | See the chord now and the one coming next, with a chart made from your own file |
| 🎮 **Voice glider** | A small game: sing high to fly up, low to fly down |
| 🔍 **Explore** | Style, key, tempo, instruments and mood, in plain words |
| 🎧 **Your songs** | Recognises songs you added, offline |
| 🇯🇵 **日本語 / English** | The whole app in both languages |
| 🔒 **Private** | Sound stays on your device, unless you turn on online song search |

## Try it

You need [Node.js](https://nodejs.org/) 22.12 or newer, and Chrome or Edge.

```bash
git clone https://github.com/manojx2005/seesound.git
cd seesound
npm install
npm run dev
```

Open **http://localhost:5173** and press Listen. The first visit downloads the sound models, but chords and colours work while they load.

**On a phone:** run `npm run dev:phone` and open the link it prints. [More about phones](docs/guide.md#testing-on-a-phone-including-the-ar-camera).

## How it works

```mermaid
flowchart LR
  A([🎤 Microphone or file]) --> B[Beat, chords, key, melody]
  A --> C[Style, mood, instruments]
  B --> D{{Colour}}
  C --> D
  D --> E([Live ribbons])
  D --> F([AR camera])
  D --> G([Posters])
  D --> H([Play])
```

Built with React, WebGL and small models that run inside the browser. The chord, key and instrument models were trained for this project.

## Good to know

SeeSound is a student project and still a prototype. Chords are estimates, and loud or crowded mixes are harder. It is tested in Chrome on a computer. The AR camera, recording and sharing also work on an Android phone; Safari on an iPhone has not been tried. Sheet music practice has been tested on generated sound and on recordings of real guitars, **not yet on other real instruments**, and a photographed page should be checked against the paper. [All known limits](docs/guide.md#known-limits).

## Learn more

- [Full guide](docs/guide.md): every feature, command and setting
- [How the chord model is trained](scripts/chord-model/README.md) and [how well it does](eval/reports/chords.md)
- [Where the music data comes from](data/progressions/SOURCES.md) and [model licences](docs/guide.md#licences-of-the-models)
- [What chromesthesia is](docs/chromesthesia-research.md): the research behind it
- [How to contribute](docs/guide.md#contributing)

---

<sub>SeeSound's own code is under the <a href="LICENSE">MIT licence</a>. <a href="docs/guide.md#licence">Some parts keep their own terms</a>: the free guitar pieces (<a href="public/sheets/CREDITS.txt">credits</a>), for example, are for non-commercial use only.</sub>
