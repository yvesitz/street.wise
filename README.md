# street.wise

One button. The story of the place in front of you.

A simple audio guide for Berlin that runs in the browser: 151 places, English, no sign-up.
Test version, not officially launched. 24 of the places are beer places from [Wegbier](https://wegbier.eu), each with its own story.

A second city, Boca Raton, lives in `boca-raton/` and opens at `/boca-raton/`. It is a copy of the `boca-raton` branch with its own places, map and audio.

A third city, Cologne, lives in `cologne/` and opens at `/cologne/`: 123 places with their own map and audio. The app itself (`app.js`) is the same file as for Berlin. The beer places come from [Wegbier](https://wegbier.eu) and have full stories of their own.

## How it works

- `index.html`, `app.js`: the whole app, no build step
- `stadt.json`: city name, map bounds, start point, list of map images, whether stories mention the distance (`entfernung`)
- `orte.json`: places with position, outline and topic
- `geschichten-en.json`: the stories with their sources
- `audio/`: one MP3 per place, paragraph start times in `zeiten.json`
- `sw.js`: lets the app open without a connection (texts and seen map parts, not audio). Raise its number when files in `m/` or `lib/` change
- `m/`: map images, `lib/`: map library, font and icons, all served from here

The app asks for your location when you press the button. The location stays on your device.
Every change is a pull request and only goes live after approval.

## Try it locally

    python3 -m http.server 8000

Then open http://localhost:8000

## Credits

Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, available under the Open Database License.
[Leaflet](https://leafletjs.com) (BSD-2-Clause) and [Albert Sans](https://github.com/usted/Albert-Sans) (SIL Open Font License), licences in `lib/`.
Each story names its own sources in the app.

The voice is synthetic: [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) (Apache-2.0), voice "Heart".
