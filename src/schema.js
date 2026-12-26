// Single source of truth: the UI, presets, timeline and reaction routes all read this list.
// [key, label, type, default, min|options, max, step]
const r = (k, l, d, a, b, s = 0.01) => ({ k, l, t: 'range', d, a, b, s });
const c = (k, l, d) => ({ k, l, t: 'color', d });
const b = (k, l, d) => ({ k, l, t: 'bool', d });
const o = (k, l, d, opts) => ({ k, l, t: 'select', d, opts });
const x = (k, l, d, ph = '') => ({ k, l, t: 'text', d, ph });
const h = (l, note) => ({ t: 'head', l, note });

export const BLUE = '#0053f9', ORANGE = '#f96104';

export const EXPR = ['eye_left_close', 'eye_right_close', 'eye_left_wide', 'eye_right_wide', 'eyes_squint', 'brows_down', 'brows_up', 'brows_inner_up', 'brows_outer_up',
  'mouth_open', 'lips_smile', 'lips_frown', 'lips_grimace', 'upper_lip_raise', 'lips_pout', 'lips_kiss', 'lips_press', 'lips_part', 'lips_flare', 'nose_wrinkle', 'nose_flare', 'neck_tense'];
export const BODY = ['long_fingers', 'big_head', 'alien', 'demon'];
// Layered anatomy. Every layer is a multiplier: 1 is the original body, and there is no upper or lower end.
export const PART_NAMES = ['head', 'neck', 'chest', 'belly', 'hips', 'shoulder', 'upperarm', 'forearm', 'hand', 'thigh', 'calf', 'foot'], PAIRED = PART_NAMES.slice(5);
export const PARTS = [...PART_NAMES.slice(0, 5), ...PAIRED.flatMap(p => [p + '.L', p + '.R'])], PART_LABEL = { upperarm: 'Upper arm', calf: 'Lower leg' };
const LAYER = { bone: 'Bone', muscle: 'Muscle', fat: 'Fat', length: 'Length' }, partName = p => { const [a, s] = p.split('.'), n = PART_LABEL[a] ?? a[0].toUpperCase() + a.slice(1); return s ? `${s === 'L' ? 'Left' : 'Right'} ${n.toLowerCase()}` : n; };
const mul = (k, l) => ({ k, l, t: 'range', d: 1, a: .1, b: 6, s: .01, log: true });
const ANATOMY = ['all', ...PARTS].flatMap(p => Object.entries(LAYER).map(([l, n]) => ({ ...mul(`anat.${p}.${l}`, `${p === 'all' ? 'Whole body' : partName(p)} ${/^(head|hand|foot)/.test(p) && l === 'length' ? 'size' : p.startsWith('shoulder') && l === 'length' ? 'width' : n.toLowerCase()}`), part: p })));
export const nice = s => { const q = s.replace(/_/g, ' '); return q[0].toUpperCase() + q.slice(1); };

// The panel follows the order of the work: every mode holds a few sections, and every section starts with the settings
// people reach for first. Whatever comes after `more` waits behind "More settings".
const more = { t: 'more' }, quick = (label, v) => ({ t: 'quick', label, v });
const FINGERS = ['thumb', 'index finger', 'middle finger', 'ring finger', 'little finger'], SIDES = [['L', 'Left'], ['R', 'Right']];
export const MODES = [
  { id: 'start', l: 'Start' }, { id: 'body', l: 'Body' }, { id: 'pose', l: 'Pose' }, { id: 'dance', l: 'Dance' }, { id: 'motion', l: 'Motion' }, { id: 'scene', l: 'Scene' }, { id: 'music', l: 'Music' }, { id: 'video', l: 'Video' },
];
export const TABS = [
  { id: 'presets', m: 'start', l: 'Looks', items: [{ t: 'steps' }, h('Ready-made looks', 'Each one changes the whole scene. Your song, lyrics and poses stay.'), { t: 'presets' }] },
  { id: 'show', m: 'start', l: 'Show and hide', items: [
    b('man.on', 'Mannequin', true), b('duo.on', 'Second mannequin', false), b('mem.on', 'Membrane', true), b('chair.on', 'Chair', false), b('lyr.on', 'Lyrics', true), b('title.on', 'Title', true), b('void.floor', 'Floor', false), b('void.dust', 'Floating particles', false),
  ] },
  { id: 'project', m: 'start', l: 'Save', items: [{ t: 'project' }] },
  { id: 'credits', m: 'start', l: 'Credits', items: [{ t: 'credits' }] },

  { id: 'look', m: 'body', l: 'Look', items: [
    o('man.body', 'Mannequin', 'male', { male: 'Male', female: 'Female' }),
    c('man.skin', 'Body color', ORANGE), quick('Surface', { Matte: { 'man.roughness': .8, 'man.coat': 0 }, Satin: {}, Glossy: { 'man.roughness': .15, 'man.coat': 1 }, Metal: { 'man.metal': 1, 'man.roughness': .22 }, Glowing: { 'man.glow': .9 }, Wire: { 'man.wireframe': true } }),
    c('man.lips', 'Lip color', '#c93a00'), c('man.iris', 'Iris color', '#0053f9'), b('man.suit', 'Bodysuit', false), b('man.outline', 'Outline', false),
    more, r('man.lipStrength', 'Lip color strength', .6, 0, 1), c('man.suitColor', 'Bodysuit color', '#c9b08c'), c('man.eyeball', 'Eyeball color', '#ffe9dc'), r('man.pupil', 'Pupil size', .4, .1, .9),
    r('man.roughness', 'Roughness', .42, 0, 1), r('man.metal', 'Metal', 0, 0, 1), r('man.coat', 'Gloss coat', .35, 0, 1), r('man.glow', 'Glow', 0, 0, 1.5), r('man.outlineWidth', 'Outline width', .35, .05, 1), c('man.outlineColor', 'Outline color', '#0a0a0a'), b('man.wireframe', 'Wireframe', false),
  ] },
  { id: 'shape', m: 'body', l: 'Shape', items: [
    { t: 'parts' }, ...ANATOMY,
    more, r('anat.flex', 'Muscle flex', .6, 0, 3), b('anat.touch', 'Body parts touch, never overlap', true), b('anat.fit', 'Keep any shape in the frame', true),
    h('Creature'), ...BODY.map(n => r('m.' + n, nice(n), 0, n === 'alien' || n === 'demon' ? 0 : -.5, 1.5)), r('man.horns', 'Horns', 0, 0, 1), c('man.hornColor', 'Horn color', '#1a0a08'),
  ] },
  { id: 'face', m: 'body', l: 'Face', items: [
    { t: 'faces' },
    r('jaw', 'Open jaw', .25, 0, 1), r('m.lips_smile', 'Smile', 0, -.3, 1.3), r('m.brows_down', 'Brows down', 0, -.3, 1.3), r('eye.x', 'Look left / right', 0, -1, 1), r('eye.y', 'Look up / down', 0, -1, 1),
    more, r('jaw.x', 'Shift jaw', 0, -1, 1), r('eye.blink', 'Auto blink', .5, 0, 1), r('eye.dart', 'Darting eyes', .2, 0, 1),
    h('Every face muscle'), ...EXPR.filter(n => n !== 'lips_smile' && n !== 'brows_down').map(n => r('m.' + n, nice(n), 0, -.3, 1.3)),
  ] },
  { id: 'place', m: 'body', l: 'Position', items: [
    r('man.x', 'Left / right', 0, -10, 10), r('man.y', 'Up / down', 0, -8, 12), r('man.push', 'Push into the membrane', 0, -4, 4), r('man.yaw', 'Turn', 0, -180, 180, 1), r('man.scale', 'Scale', 1, .3, 2), more, r('man.roll', 'Roll', 0, -180, 180, 1), r('man.pitch', 'Pitch', 0, -180, 180, 1),
  ] },

  { id: 'pose', m: 'pose', l: 'Poses', items: [{ t: 'pose' }] },
  { id: 'joints', m: 'pose', l: 'Adjust', items: [
    { t: 'joints' },
    more, h('Head and torso'), r('head.x', 'Head nod', 0, -45, 45, 1), r('head.y', 'Head turn', 0, -80, 80, 1), r('head.z', 'Head tilt', 0, -45, 45, 1), r('torso.x', 'Torso bend', 0, -40, 60, 1), r('torso.y', 'Torso twist', 0, -60, 60, 1), r('torso.z', 'Torso lean', 0, -40, 40, 1),
  ] },
  { id: 'hands', m: 'pose', l: 'Hands', items: [
    { t: 'hands' }, r('hand.left', 'Left grip', 0, -.3, 1), r('hand.right', 'Right grip', 0, -.3, 1), r('hand.spread', 'Finger spread', 0, -.5, 1.5),
    more, h('One finger at a time', '0 is straight as posed, 1 is fully curled.'), ...SIDES.flatMap(([s, n]) => FINGERS.map((f, i) => r(`fing.${s}.${i + 1}`, `${n} ${f}`, 0, -.3, 1))),
  ] },

  { id: 'dance', m: 'dance', l: 'Make', items: [
    { t: 'dance' },
    o('dance.style', 'Style', 'auto', { auto: 'Fits the song', flow: 'Flowing', sharp: 'Sharp', bounce: 'Bouncy', slow: 'Slow', wild: 'Wild' }),
    o('dance.duo', 'Two characters', 'auto', { auto: 'Changes with the song', together: 'Together', mirror: 'Mirror each other', answer: 'Answer each other', opposites: 'Opposites', 'push and pull': 'Push and pull' }),
    r('dance.energy', 'Energy', .5, 0, 1), r('dance.variety', 'Freedom from my positions', .45, 0, 1), b('dance.words', 'Match the lyrics', true),
    more, o('dance.every', 'New move', 'auto', { auto: 'Fits the song', 1: 'Every beat', 2: 'Every 2 beats', 4: 'Every 4 beats' }), r('dance.groove', 'Bounce on the beat', .5, 0, 1), r('dance.hold', 'Hold each position', .35, 0, 1), r('dance.overlap', 'Hands follow the body', .5, 0, 1), r('dance.travel', 'Travel', .7, 0, 3),
  ] },
  { id: 'dancelist', m: 'dance', l: 'Choreography', items: [{ t: 'dancelist' }] },

  { id: 'loop', m: 'motion', l: 'Moves', items: [
    { ...o('move.when', 'Move', 'music', { music: 'Only while playing', always: 'All the time', never: 'Never, hold the pose' }), one: true }, { t: 'loop' },
    r('loop.speed', 'Speed', 1, .1, 4), r('loop.strength', 'Motion strength', 1, 0, 1.5), o('loop.ease', 'Motion feel', 'elastic', ['smooth', 'elastic', 'snap', 'linear', 'stepped']), b('loop.sync', 'Follow the beat', true), r('loop.bpm', 'BPM without music', 84, 30, 200, 1),
    more, { t: 'loopedit' },
  ] },
  { id: 'extra', m: 'motion', l: 'Alive', items: [
    h('Small motion on top', 'Added to any pose or move while the scene plays.'), quick('Mood', { Frozen: { 'move.breathe': 0, 'move.struggle': 0, 'move.push': 0, 'move.sway': 0 }, Calm: { 'move.breathe': .8, 'move.struggle': .05, 'move.push': .1, 'move.sway': .3 }, Restless: {}, Fighting: { 'move.struggle': 1.2, 'move.push': 1.2, 'move.tremble': .15 }, Shaking: { 'move.tremble': .9, 'move.struggle': .3 }, Floating: { 'move.sway': 1.3, 'move.breathe': 1, 'move.struggle': .1, 'move.push': 0 } }),
    r('move.breathe', 'Breathe', .4, 0, 1.5), r('move.struggle', 'Struggle', .25, 0, 1.5), r('move.tremble', 'Tremble', 0, 0, 1), r('move.push', 'Push in and out', .3, 0, 2), r('move.sway', 'Sway', .15, 0, 1.5),
  ] },

  { id: 'membrane', m: 'scene', l: 'Membrane', items: [
    quick('Material', { Frosted: {}, Clear: { 'mem.mode': 'clear', 'mem.gloss': .9, 'mem.roughness': .16 }, Latex: { 'mem.mode': 'latex', 'mem.translucency': 0, 'mem.gloss': 1, 'mem.roughness': .24 }, Skin: { 'mem.texture': .5, 'mem.glow': .3, 'mem.gloss': .35, 'mem.roughness': .5 }, Soap: { 'mem.mode': 'clear', 'mem.irid': .8, 'mem.gloss': 1, 'mem.roughness': .1, 'mem.wrinkle': .4 }, Silk: { 'mem.wrinkle': 1.7, 'mem.wrinkleScale': .3, 'mem.gloss': .7, 'mem.blur': .7 } }),
    o('mem.mode', 'Mode', 'frosted', { frosted: 'Frosted', clear: 'Clear', latex: 'Latex (opaque)' }),
    c('mem.color', 'Color', BLUE), c('mem.color2', 'Fold color', '#0038c4'),
    r('mem.thickness', 'Thickness', .3, 0, 1), r('mem.blur', 'Blur', .5, 0, 1), r('mem.translucency', 'Translucency', .86, 0, 1), r('mem.elasticity', 'Elasticity', .5, 0, 1), r('mem.wrinkle', 'Tension wrinkles', 1, 0, 2),
    more, h('Material'), r('mem.grad', 'Fold color mix', .25, 0, 1), r('mem.depth', 'How deep you can see', .5, 0, 1), r('mem.clear', 'Clearness (clear mode)', .85, 0, 1), r('mem.refraction', 'Refraction', .35, 0, 1), r('mem.irid', 'Soap iridescence', 0, 0, 1),
    h('Elasticity'),
    r('mem.bounce', 'Bounce', .45, 0, 1), r('mem.damping', 'Damping', .35, 0, 1), r('mem.wave', 'Wave travel', .3, 0, 1), r('mem.wrinkleScale', 'Wrinkle size', .5, 0, 1), r('mem.shake', 'Shake', 0, 0, 1), r('mem.ripple', 'Surface ripple', 0, 0, 1),
    h('Surface and light'),
    r('mem.gloss', 'Gloss', .55, 0, 1), r('mem.roughness', 'Roughness', .38, .05, 1), r('mem.glow', 'Inner glow', .1, 0, 1.5), r('mem.shadow', 'Shadow', .55, 0, 1), r('mem.texture', 'Skin texture', 0, 0, 1),
    h('Sheet'),
    b('mem.fill', 'Grow to fill the view', true), r('mem.height', 'Sheet height', 19, 8, 40, .1), r('mem.width', 'Sheet width', 1, .3, 2), r('mem.y', 'Vertical position', 11.4, 0, 20, .1), r('mem.z', 'Gap to the mannequin', 1.5, -4, 6),
  ] },
  { id: 'void', m: 'scene', l: 'Background', items: [
    o('void.kind', 'Background', 'gradient', ['plain', 'gradient', 'radial', 'mist', 'tunnel', 'stars']),
    c('void.a', 'Main color', BLUE), c('void.b', 'Second color', '#001a66'),
    more, r('void.motion', 'Background motion', .3, 0, 2), r('void.scale', 'Pattern scale', .5, 0, 1), r('void.fog', 'Fog density', 0, 0, 1),
    h('Floor'), o('void.floorKind', 'Floor type', 'plain', ['plain', 'grid', 'rings']), c('void.floorColor', 'Floor color', '#0046d6'), r('void.floorGloss', 'Floor gloss', .4, 0, 1),
    h('Particles'), r('void.dustAmount', 'Amount', .4, 0, 1), r('void.dustSize', 'Size', .35, 0, 1), c('void.dustColor', 'Color', '#ffffff'), r('void.dustSpeed', 'Speed', .4, 0, 2),
  ] },
  { id: 'chair', m: 'scene', l: 'Chair', items: [
    c('chair.color', 'Color', ORANGE), o('chair.layout', 'Layout', 'single', ['single', 'tower', 'row', 'grid', 'circle', 'spiral', 'scatter']), r('chair.count', 'Count', 5, 1, 60, 1), r('chair.spacing', 'Spacing', 1, .2, 3), b('chair.press', 'Presses the membrane', true),
    more, h('Placement'), r('chair.x', 'Left / right', 0, -15, 15), r('chair.y', 'Up / down', 0, -10, 20), r('chair.z', 'Front / back', 0, -15, 12), r('chair.yaw', 'Turn', 0, -180, 180, 1), r('chair.roll', 'Roll', 0, -180, 180, 1), r('chair.pitch', 'Pitch', 0, -180, 180, 1), r('chair.scale', 'Scale', 1, .1, 3),
    h('Surface'), r('chair.roughness', 'Roughness', .38, 0, 1), r('chair.metal', 'Metal', 0, 0, 1), r('chair.glow', 'Glow', 0, 0, 1.5), b('chair.outline', 'Outline', true), r('chair.outlineWidth', 'Outline width', .4, .05, 1), c('chair.outlineColor', 'Outline color', '#0a0a0a'),
    h('Motion'), r('chair.spin', 'Constant spin', 0, -2, 2), r('chair.hop', 'Hop on the beat', 0, 0, 2), r('chair.wobble', 'Wobble', 0, 0, 1),
  ] },
  { id: 'camera', m: 'scene', l: 'Camera', items: [
    { t: 'cam' }, r('cam.zoom', 'Zoom', 1, .3, 8), o('cam.move', 'Camera move', 'breathe', ['still', 'breathe', 'orbit', 'swing', 'dolly', 'handheld', 'crane', 'spiral', 'auto cut']), r('cam.moveAmount', 'Move amount', .3, 0, 1.5), r('cam.moveSpeed', 'Move speed', .5, 0, 3),
    more, r('cam.yaw', 'Orbit angle', 0, -180, 180, .5), r('cam.pitch', 'Height angle', 0, -85, 85, .5), r('cam.roll', 'Camera roll', 0, -180, 180, .5), r('cam.distance', 'Distance', 34, 4, 90, .1), r('cam.fov', 'Lens (field of view)', 28, 8, 100, 1), r('cam.x', 'Focus X', 0, -12, 12), r('cam.y', 'Focus Y', 11.6, -2, 24), r('cam.z', 'Focus Z', 0, -10, 10),
  ] },
  { id: 'light', m: 'scene', l: 'Light', items: [
    quick('Light setup', { Studio: {}, Hard: { 'light.power': 1.7, 'light.fill': .08, 'light.rim': .3 }, Soft: { 'light.power': .7, 'light.fill': 1.1, 'light.rim': .3 }, 'From below': { 'light.pitch': -45, 'light.yaw': 0, 'light.fill': .15 }, Backlit: { 'light.power': .25, 'light.back': 1.6, 'light.rim': 1.8 }, 'Two colors': { 'light.color': '#ff4d2e', 'light.rimColor': '#2e7bff', 'light.rim': 2.2, 'light.fill': .2 } }),
    h('Key light'), c('light.color', 'Color', '#ffffff'), r('light.power', 'Power', 1, 0, 3), r('light.yaw', 'Direction', -42, -180, 180, 1), r('light.pitch', 'Height', 42, -80, 89, 1),
    more, h('Rim light'), c('light.rimColor', 'Color', '#cfe0ff'), r('light.rim', 'Power', .6, 0, 3), r('light.rimYaw', 'Direction', 75, -180, 180, 1),
    h('Fill light'), c('light.fillColor', 'Color', '#dfe8ff'), r('light.fill', 'Power', .45, 0, 2), r('light.back', 'Light from behind the membrane', .15, 0, 2),
  ] },
  { id: 'title', m: 'scene', l: 'Title', items: [
    x('title.text', 'Text', 'membranahumanus'), r('title.size', 'Size', .5, .1, 2), r('title.width', 'Letter width', 150, 50, 150, 1), r('title.y', 'Vertical position', .06, 0, 1), c('title.color', 'Color', '#ffffff'), r('title.alpha', 'Opacity', .9, 0, 1),
  ] },
  { id: 'finish', m: 'scene', l: 'Finish', items: [
    quick('Film look', { Clean: { 'post.grain': 0, 'post.vig': 0, 'post.bloom': 0 }, Default: {}, Dreamy: { 'post.bloom': .7, 'post.contrast': .9, 'post.exp': 1.1 }, Film: { 'post.grain': .22, 'post.contrast': 1.15, 'post.sat': .85, 'post.vig': .5 }, 'Black and white': { 'post.sat': 0, 'post.contrast': 1.3 }, Broken: { 'post.chroma': .7, 'post.pixel': .25, 'post.grain': .2 } }),
    r('post.exp', 'Exposure', 1, .2, 2.5), r('post.contrast', 'Contrast', 1, .5, 1.8), r('post.sat', 'Saturation', 1.05, 0, 2), r('post.bloom', 'Bloom', .12, 0, 1.5), r('post.grain', 'Film grain', .05, 0, .5), r('post.vig', 'Vignette', .25, 0, 1), r('post.chroma', 'Color fringing', 0, 0, 1), r('post.pixel', 'Pixelate', 0, 0, 1),
  ] },

  { id: 'music', m: 'music', l: 'Song', items: [{ t: 'music' }, r('aud.volume', 'Volume', .9, 0, 1), b('aud.loop', 'Repeat song', true),
    more, h('How strongly the scene reacts', 'Every song is normalized per frequency band, so quiet and loud genres both drive the scene.'),
    o('aud.profile', 'Genre profile', 'auto', ['auto', 'EDM', 'Hip-hop', 'Pop', 'Rock / Metal', 'Acoustic / Ballad', 'Classical', 'Ambient', 'Jazz', 'Dangdut / Koplo']),
    r('aud.sensitivity', 'Sensitivity', 1, 0, 3), r('aud.smoothing', 'Smoothing', .35, 0, .95), r('aud.threshold', 'Hit threshold', .35, 0, 1)] },
  { id: 'react', m: 'music', l: 'React', items: [{ t: 'routes' }] },
  { id: 'lyrics', m: 'music', l: 'Lyrics', items: [{ t: 'lyrics' },
    h('Look'), r('lyr.size', 'Size', 1, .2, 5), c('lyr.color', 'Color', '#ffffff'), c('lyr.active', 'Active word color', ORANGE), { t: 'fonts' },
    o('lyr.place', 'Place', 'front', { front: 'In front of the screen', emboss: 'Embossed, pushing the membrane', paint: 'Painted on the membrane', behind: 'Behind the membrane' }),
    o('lyr.style', 'Entrance', 'stretch', ['plain', 'fade', 'typewriter', 'word by word', 'karaoke', 'pop', 'rise', 'drop', 'blur', 'shatter', 'wave', 'glitch', 'stretch', 'giant', 'stack', 'marquee', 'circle', 'scatter', 'pulse']),
    o('lyr.orientation', 'Orientation', 'horizontal', ['horizontal', 'vertical left', 'vertical right', 'stacked letters', 'upside down', 'mirrored']),
    r('lyr.y', 'Position Y', .8, 0, 1), more, r('lyr.angle', 'Rotation', 0, -180, 180, 1), r('lyr.x', 'Position X', .5, 0, 1), r('lyr.width', 'Block width', .84, .1, 1.4), o('lyr.align', 'Align', 'center', ['left', 'center', 'right']), r('lyr.leading', 'Line spacing', 1.05, .6, 2.5), r('lyr.tracking', 'Letter spacing', 0, -.1, 1), r('lyr.context', 'Lines before and after', 0, 0, 4, 1),
    r('lyr.alpha', 'Opacity', 1, 0, 1), r('lyr.stroke', 'Letter outline', 0, 0, 1), c('lyr.strokeColor', 'Outline color', '#0a0a0a'), r('lyr.shadow', 'Shadow', .2, 0, 1), o('lyr.case', 'Case', 'as is', ['as is', 'UPPERCASE', 'lowercase']), r('lyr.reactive', 'React to music', .4, 0, 2), r('lyr.emboss', 'Emboss height', 1, .1, 4), r('lyr.offset', 'Time shift (seconds)', 0, -10, 10, .05),
    r('lyr.weight', 'Weight', 800, 100, 900, 50), r('lyr.stretch', 'Stretch', 100, 50, 200, 1), b('lyr.italic', 'Italic', false),] },

  { id: 'direct', m: 'video', l: 'Shots', items: [{ t: 'timeline' }] },
  { id: 'export', m: 'video', l: 'Export', items: [{ t: 'export' }] },
  { id: 'graphics', m: 'video', l: 'Quality', items: [
    o('gfx.q', 'Graphics', 'auto', ['auto', 'low', 'medium', 'hd', 'ultra']), o('gfx.aspect', 'Frame ratio', 'fill', ['fill', '9:16', '16:9', '1:1', '4:5', '21:9']),
  ] },
];

export const PARAMS = {};
for (const t of TABS) for (const i of t.items) if (i.k) PARAMS[i.k] = { ...i, tab: t.l };
// Everything on these tabs exists twice. The second character's copy is stored as "b:<key>".
export const DUO_TABS = ['look', 'shape', 'face', 'place', 'pose', 'joints', 'hands', 'loop', 'extra'], B2 = { 'man.body': 'female', 'man.skin': '#ffc400', 'man.lips': '#c4470a', 'man.suitColor': '#ffb000', 'man.x': 2.7, 'loop.ease': 'elastic' };
export const CHAR = new Set(['pose.base', 'loop.name', 'bones']);
for (const t of TABS) if (DUO_TABS.includes(t.id)) for (const i of t.items) if (i.k && !i.one) { CHAR.add(i.k); PARAMS['b:' + i.k] = { ...i, tab: t.l, ch: 2, d: B2[i.k] ?? i.d }; }
export const second = E => { const o = { ...E }; for (const k of CHAR) o[k] = E['b:' + k]; return o; };

export const DEFAULT_ROUTES = [
  { src: 'bass', dst: 'man.push', amt: .22, on: true },
  { src: 'kick', dst: 'mem.shake', amt: .6, on: true },
  { src: 'mid', dst: 'move.struggle', amt: .3, on: true },
  { src: 'vocal', dst: 'jaw', amt: .55, on: true },
  { src: 'mid', dst: 'b:move.struggle', amt: .3, on: true },
  { src: 'snare', dst: 'b:man.push', amt: .2, on: true },
  { src: 'vocal', dst: 'b:jaw', amt: .45, on: true },
  { src: 'treble', dst: 'mem.wrinkle', amt: .35, on: true },
  { src: 'level', dst: 'light.power', amt: .12, on: true },
  { src: 'snare', dst: 'm.brows_down', amt: .5, on: true },
];
export const SOURCES = ['sub', 'bass', 'lowmid', 'mid', 'highmid', 'treble', 'level', 'vocal', 'kick', 'snare', 'hat', 'beat', 'bar', 'peak', 'quiet'];

export const defaults = () => {
  const s = {};
  for (const k in PARAMS) s[k] = PARAMS[k].d;
  return { ...s, 'pose.base': 'push', 'loop.name': 'alternating push', 'lyr.font': 'Anybody Variable', 'lyr.fontUrl': '', bones: {}, 'b:pose.base': 'claw', 'b:loop.name': 'struggle', 'b:bones': {}, routes: structuredClone(DEFAULT_ROUTES), steps: [{ pose: 'push', beats: 2 }, { pose: 'claw', beats: 2 }], poses: {}, loops: {}, marks: [], scratch: {}, again: {}, 'dance.seed': 1, keys: [], fonts: [], 'dir.on': false, 'dir.len': 30 };
};

const chairs = { 'mem.on': false, 'man.on': false, 'chair.on': true, 'void.kind': 'plain', 'void.a': BLUE, 'chair.layout': 'tower', 'chair.count': 5, 'chair.spacing': 1.1, 'chair.outline': true, 'chair.yaw': 38, 'cam.y': 22, 'cam.pitch': 12, 'cam.distance': 90, 'cam.fov': 35, 'chair.hop': .5, 'post.vig': 0, 'post.bloom': 0, 'lyr.y': .5 };
export const PRESETS = {
  'Human membrane': {},
  'Two behind the membrane': { 'duo.on': true, 'man.x': -2.7, 'loop.name': 'alternating push', 'b:loop.name': 'struggle', 'cam.zoom': .82 },
  'Face to face': { 'duo.on': true, 'mem.on': false, 'void.kind': 'radial', 'void.floor': true, 'man.x': -2.6, 'man.yaw': 90, 'b:man.x': 2.6, 'b:man.yaw': -90, 'pose.base': 'neutral', 'b:pose.base': 'neutral', 'loop.name': 'dance', 'b:loop.name': 'waving', 'cam.y': 9.2, 'cam.distance': 44, 'cam.move': 'swing' },
  'Demon and alien': { 'duo.on': true, 'man.x': -2.7, 'm.demon': 1, 'man.horns': .8, 'man.skin': '#d01708', 'b:man.body': 'male', 'b:man.suit': false, 'b:m.alien': 1, 'b:m.long_fingers': .8, 'b:man.skin': '#9dff2e', 'b:man.eyeball': '#050505', 'b:man.iris': '#050505', 'loop.name': 'clawing', 'b:loop.name': 'crawl', 'mem.color': '#5a1fd6', 'mem.color2': '#1c0560', 'void.a': '#3a1299', 'cam.zoom': .82 },
  'Black latex': { 'mem.mode': 'latex', 'mem.color': '#0b0b0d', 'mem.color2': '#000000', 'mem.translucency': 0, 'mem.gloss': 1, 'mem.roughness': .24, 'loop.name': 'struggle', 'lyr.active': '#ff2a1a' },
  'Womb': { 'mem.color': '#e2563f', 'mem.color2': '#7c0f16', 'man.skin': '#3a0508', 'mem.glow': .35, 'mem.texture': .35, 'loop.name': 'baby kick', 'pose.base': 'curl_up', 'cam.y': 9, 'light.back': .8, 'mem.elasticity': .75, 'mem.y': 9 },
  'Alien': { 'm.alien': 1, 'm.long_fingers': .8, 'mem.color': '#8fd400', 'mem.color2': '#2b5200', 'man.skin': '#12331f', 'man.eyeball': '#050505', 'man.iris': '#050505', 'loop.name': 'crawl', 'mem.irid': .15, 'void.a': '#4a7a00' },
  'Demon': { 'm.demon': 1, 'man.horns': .8, 'mem.color': '#a80d0d', 'mem.color2': '#250000', 'man.skin': '#160303', 'man.iris': '#ffcc00', 'loop.name': 'clawing', 'jaw': .5, 'void.a': '#5a0000', 'void.b': '#0a0000' },
  'Clear': { 'mem.mode': 'clear', 'mem.color': '#d8e6ff', 'mem.color2': '#9fc0ff', 'void.a': '#0053f9', 'mem.gloss': .9, 'mem.roughness': .16 },
  'Void': { 'mem.on': false, 'void.kind': 'radial', 'void.floor': true, 'loop.name': 'dance', 'pose.base': 'neutral', 'cam.y': 9.2, 'cam.distance': 44, 'man.outline': true },
  'Chair tower': chairs,
  'Seated': { 'mem.on': false, 'chair.on': true, 'void.kind': 'plain', 'void.floor': true, 'pose.base': 'sit', 'man.y': .35, 'loop.name': 'restless sit', 'chair.color': '#ffffff', 'cam.y': 7, 'cam.distance': 40, 'cam.yaw': 28, 'cam.pitch': 8, 'man.outline': true, 'move.push': 0, 'move.sway': 0 },
};
export const FACES = {
  Neutral: {}, Scream: { 'jaw': 1, 'm.mouth_open': .5, 'm.brows_inner_up': .8, 'm.eye_left_wide': .8, 'm.eye_right_wide': .8, 'm.neck_tense': 1 },
  Smile: { 'jaw': .05, 'm.lips_smile': 1, 'm.eyes_squint': .3 }, Angry: { 'jaw': .25, 'm.brows_down': 1.2, 'm.lips_grimace': .9, 'm.nose_wrinkle': 1, 'm.neck_tense': .7, 'm.eyes_squint': .4 },
  Sad: { 'jaw': 0, 'm.lips_frown': 1, 'm.brows_inner_up': 1.2, 'eye.y': -.4 }, Afraid: { 'jaw': .4, 'm.brows_up': 1, 'm.brows_inner_up': 1, 'm.eye_left_wide': 1.2, 'm.eye_right_wide': 1.2, 'm.lips_grimace': .4 },
  Asleep: { 'jaw': .1, 'm.eye_left_close': 1, 'm.eye_right_close': 1, 'eye.blink': 0 }, Kiss: { 'jaw': .08, 'm.lips_kiss': 1, 'm.lips_pout': .6 }, Disgust: { 'jaw': .1, 'm.nose_wrinkle': 1.1, 'm.upper_lip_raise': 1, 'm.eyes_squint': .6 },
};
export const LOOPS = {
  'still': null,
  'alternating push': [['push_left', 2], ['push', 1], ['push_right', 2], ['push', 1], ['push_up', 2]],
  'struggle': [['claw', 1], ['push_left', 1], ['scream', 1], ['push_right', 1], ['push_up', 1], ['face_press', 1]],
  'baby kick': [['curl_up', 3], ['push_left', 1], ['curl_up', 2], ['punch_right', 1], ['curl_up', 3], ['kick', 1]],
  'clawing': [['claw', 1], ['push_up', 1], ['claw', 1], ['face_press', 1]],
  'slow press': [['face_press', 4], ['push', 4], ['push_up', 4]],
  'crawl': [['wall_crawl', 2], ['push_left', 2], ['wall_crawl', 2], ['claw', 2]],
  'boxing': [['punch_left', 1], ['punch_right', 1]],
  'dance': [['dance_1', 1], ['dance_2', 1], ['dance_1', 1], ['dance_2', 1], ['dance_3', 2], ['dance_2', 1], ['dance_1', 1]],
  'drift': [['float', 6], ['cross', 6], ['hang', 6]],
  'prayer': [['pray', 4], ['cross', 4]],
  'waving': [['wave', 1], ['dance_1', 1]],
  'run': [['run', 1], ['push_right', 1]],
  'restless sit': [['sit', 4], ['sit_hunched', 4]],
};
export const LOOP_NAMES = Object.keys(LOOPS);
// Loop picked for each song section when the loop is set to automatic
export const AUTO_LOOP = { quiet: 'slow press', rise: 'alternating push', peak: 'struggle' };
