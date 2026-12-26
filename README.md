# membranahumanus

A music visualizer for the browser. A mannequin pushes through an elastic, frosted membrane that never breaks. Upload a song, find its lyrics, direct every part of the scene, and export a video.

Everything runs on your device. There is no server and no account.

## How it works

The character holds still until you press Play, so you can pose first. The panel follows the order of the work:

| Mode | What you do there |
| --- | --- |
| Start | Pick a ready-made look, show or hide parts, save the project |
| Body | Look, shape, face and position |
| Pose | Pick a pose, drag the dots on the body, set hands and fingers |
| Dance | Record 1 to 5 positions and let the app make the dance |
| Motion | Choose moves and when the body may move: only while playing, always or never |
| Scene | Membrane, background, chair, camera, light, title and finish |
| Music | Song, reactions and lyrics |
| Video | Shots, export and quality |

Every section shows the main settings first. The rest is under "More settings", or turn on "All settings". Body and Pose use their own camera with the membrane hidden, so posing never changes your shot.

## What it does

- **Membrane**: thickness, blur, translucency, color, elasticity, bounce, wrinkles, gloss and light. Frosted, clear and latex modes. Hide it to enter the void, which has its own background, fog, floor and particles.
- **Mannequins**: one or two characters, male or female. Each has its own colors, body shape, horns, face expressions, lips, eyes, hands, pose and loop. Drag a hand, foot, elbow or knee and the limb follows, or turn any joint with rings and sliders.
- **Layered body**: bone, muscle, fat and length are separate multipliers for 19 body parts, left and right apart. The number box takes .001 to 10000. Width settles at a full, smooth shape instead of folding through itself, and the whole body is scaled to stay in the frame. Limbs, torso and the two characters push each other away, so they touch without overlapping.
- **Loops and poses**: 25 poses, 13 loops, a loop editor, and your own saved poses and loops.
- **Dance maker**: pose one or both characters from scratch, record 1 to 5 positions, and get a dance that lands on the beat, follows the sections of the song and answers words in the lyrics (English and Indonesian). Six versions at a time, five ways for two characters to dance together, and any phrase can be changed alone.
- **Chairs**: 1 to 60, stacked, in rows, grids, circles, spirals or scattered.
- **Music**: beat, bar, BPM, section, vocal, kick, snare, hi-hat and six frequency bands, normalized per song. Nine genre profiles. Microphone input too.
- **Reactions**: link any of 15 music signals to any slider.
- **Lyrics**: search, LRC, SRT, plain text or tap to sync. 19 entrances, 6 orientations. In front of the screen, painted on the membrane, embossed into it, or behind it. Paste any Google Fonts link or font file link, or upload a font.
- **Direct**: save shots on a timeline, or let the app direct the song by its sections.
- **Export**: frame-by-frame MP4 or WebM up to 4K and 60 fps, live recording, and pictures.
- **Quality**: auto, low, medium, HD and ultra.

## Shortcuts

| Key | Action |
| --- | --- |
| Space | Play or pause |
| H | Hide or show the controls |
| T | Hide or show the title |
| K | Add a shot at the current time |
| L | Tap the next lyric line while syncing |
| R | Start or stop live recording |
| F | Full screen |
| Ctrl/Cmd + Z | Undo presets, poses and shots |

Drag the scene to orbit, scroll or pinch to zoom, Shift-drag to pan, double-click to reset the camera.

## Run it

```bash
npm install
```

```bash
npm run dev
```

`npm run build` writes a static site to `dist`. Vercel detects the Vite setup by itself.

## Browser support

Needs WebGL2 with float textures. Video export needs WebCodecs. Without it, use live recording.

## Code map

| File | Role |
| --- | --- |
| `src/schema.js` | Every setting, preset, loop and face. The UI is built from this list |
| `src/membrane.js` | GPU membrane: multigrid obstacle solver, springs, contact blur, wrinkles, shading |
| `src/rig.js` | Skinning, bone, muscle and fat layers, contact between body parts |
| `src/model.js` | Mannequin, morphs, eyes, horns, chairs |
| `src/motion.js` | Loops, idle motion, pose controls |
| `src/dance.js` | Dance maker: turns recorded positions into a choreography |
| `src/dsp.js`, `src/audio.js` | Song analysis and playback |
| `src/lyrics.js` | Lyric search, parsing, fonts and drawing |
| `src/director.js` | Shots and reactions |
| `src/export.js` | Recording and rendering |
| `tools/` | Python scripts that built the files in `public/models` from MakeHuman data |

## Credits

| Resource | Used for | License |
| --- | --- | --- |
| [MakeHuman](https://github.com/makehumancommunity/makehuman) | Base mesh, body and face shapes, skeleton | CC0 for the assets |
| [LRCLIB](https://github.com/tranxuanthang/lrclib) by tranxuanthang | Synced lyrics API | MIT |
| [lyrics.ovh](https://github.com/NTag/lyrics.ovh) by NTag | Second lyrics API | See its repository |
| [three.js](https://github.com/mrdoob/three.js) | 3D rendering | MIT |
| [Mediabunny](https://github.com/Vanilagy/mediabunny) | Video files | MPL-2.0 |
| [focusgroup polyfill](https://github.com/microsoft/polyfills) by Microsoft | Keyboard navigation | MIT |
| [Vite](https://github.com/vitejs/vite) | Build tool | MIT |
| [Anybody](https://github.com/Etcetera-Type-Co/Anybody) by Tyler Finck, ETC | Title and lyrics font | OFL-1.1 |
| [Instrument Sans](https://github.com/Instrument/instrument-sans) | Interface font | OFL-1.1 |
| [Fontsource](https://fontsource.org) | Font packaging | MIT for the tooling |
| [Google Fonts](https://fonts.google.com) | Optional lyric fonts | Per font |
| [Blender](https://www.blender.org) | Preparing the 3D models | GPL, not shipped |

Beat tracking follows Daniel Ellis, "Beat Tracking by Dynamic Programming" (2007). Wrinkles use line integral convolution (Cabral and Leedom, 1993). The body rig follows published methods: [Real-time Skeletal Skinning with Optimized Centers of Rotation](https://la.disneyresearch.com/publication/skinning-with-optimized-cors/) (Le and Hodgins, 2016), contact in the spirit of [Implicit Skinning](https://hal.archives-ouvertes.fr/hal-00819270) (Vaillant et al., 2013), and layered bodies as in [Anatomy Transfer](https://users.cs.utah.edu/~ladislav/alihamadi13anatomy/alihamadi13anatomy.pdf) (Ali-Hamadi et al., 2013). The dance maker borrows ideas from [Motion Graphs](https://history.siggraph.org/?p=118434) (Kovar, Gleicher and Pighin, 2002), [Rhythmic-motion synthesis](https://history.siggraph.org/?p=115880) (Kim, Park and Shin, 2003) and [ChoreoMaster](https://netease-gameai.github.io/ChoreoMaster) (Chen et al., 2021). It is a search with rules, not a trained model. All the code is written for this project.

Poses, horns, eyes, the chair and the demo song are original to this project.

Lyrics and songs belong to their writers and publishers. Get permission before you publish a video that uses them.

## License

MIT. See [LICENSE](LICENSE).
