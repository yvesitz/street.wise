# street.wise: Cologne

One button. The story of the place in front of you.

A simple audio guide for Cologne, Germany that runs in the browser: 123 places, English, no sign-up.
Test version, not officially launched. Everything for Cologne is in this folder, so Berlin (one level up) and Boca Raton are not touched by it.

## How it works

- `index.html`, `app.js`: the whole app, no build step
- `stadt.json`: city name, map bounds, start point, list of map images, and what differs from city to city: units (`einheit`), search circles (`umkreise`), from where a place counts as further away (`fern`, `leiste`), whether stories mention the distance (`entfernung`), New Year greeting (`gruss`)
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
