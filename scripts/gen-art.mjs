// Cadenza's object art, rendered by the local ComfyUI with Qwen Image 2.1 on its official schedule
// (SamplerCustomAdvanced, CFGGuider cfg 1, euler, LTXVScheduler 40 steps, base_shift 0.53871, max_shift 0.693548,
// stretch, terminal 0.02), the same graph Podium uses. Every asset is painted on pure white and matted in the same
// graph with BiRefNet (LoadBackgroundRemovalModel, RemoveBackground, MaskToImage); scripts/matte-art.py turns the
// pair into transparent WebP for the UI.
//
//   node scripts/gen-art.mjs                 render every asset/seed that is missing in art-src/raw/
//   node scripts/gen-art.mjs emb-learn       just these assets
//   node scripts/gen-art.mjs --seed 7 emb-x  one seed (a re-roll)
//   node scripts/gen-art.mjs --list          the prompt sheet
// Env: COMFY_URL (default http://127.0.0.1:8188)
//
// Art direction, "the concert grand": precious instrument-maker objects in black piano lacquer, polished brass,
// aged ivory and crimson wool felt, lit low-key like a product photograph. No text in any image.

import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const COMFY = process.env.COMFY_URL ?? 'http://127.0.0.1:8188';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const RAW = join(ROOT, 'art-src', 'raw');

const LOOK =
  'A studio product photograph of a precious handcrafted object, made by a master piano builder from deep black piano lacquer with mirror-like reflections, warm polished brass, aged ivory and crimson wool felt. Low-key lighting: one soft key light from the upper left, a thin warm golden rim light from behind, rich deep shadows on the object, crisp specular highlights on the lacquer and brass, macro lens, shallow depth of field, luxurious and quiet';
const ON_WHITE = 'The object is centered with a generous empty margin all around, on a plain pure white background, no floor, no ground shadow, no frame, no props';
const NOTEXT = 'No text, no letters, no words, no numbers, no musical notation, no logos, no watermark';
const OBJ = (thing) => `${thing}. ${LOOK}. ${ON_WHITE}. ${NOTEXT}.`;
const SQ = { w: 1024, h: 1024 };

const SHEET = [
  { name: 'emb-learn', seeds: [5101, 5102], prompt: OBJ('A single grand piano key mechanism shown as a sculpture: one long ivory key and one shorter ebony black key side by side, resting on a polished brass rail with a small crimson felt pad under their front ends, floating at a three-quarter angle') },
  { name: 'emb-session', seeds: [5201, 5202], prompt: OBJ('A jazz ride cymbal in polished warm brass with fine concentric lathe grooves catching the light, two wire drum brushes with black lacquer handles resting across it, seen from a three-quarter top view') },
  { name: 'emb-training', seeds: [5301, 5302], prompt: OBJ('A faceted clear crystal octahedron gem that glows softly gold from within, held inside a thin polished brass gyroscope ring with an ebony base, three-quarter view') },
  { name: 'emb-calibrate', seeds: [5401, 5402], prompt: OBJ('A classic pyramid-shaped metronome in black piano lacquer with brass trim, its front cover open, the brass pendulum swung to one side with a small brass weight, three-quarter view') },
  { name: 'emb-settings', seeds: [5501, 5502], prompt: OBJ('A piano tuning hammer: a polished brass star-shaped socket head on a smooth ebony handle with a brass ferrule, lying diagonally, with two small steel tuning pins beside it') },
  { name: 'game-notehunt', seeds: [5601, 5602], prompt: OBJ('Three faceted crystal octahedron gems floating in front of a thin polished brass ring like a gunsight, the largest gem glowing warm gold from within, a smaller one glowing pale verdigris teal, the third clear') },
  { name: 'game-chordsiege', seeds: [5701, 5702], prompt: OBJ('A tall upright slab of black piano lacquer with thin inlaid gold-leaf lines, splitting apart through the middle, sharp lacquer shards flying outward, warm golden light bursting out of the crack') },
  { name: 'game-updraft', seeds: [5801, 5802], prompt: OBJ('A small elegant paper glider folded from a sheet of blank ivory paper, rising on a curling ribbon of warm golden light, a few tiny glowing sparks trailing behind it') },
  { name: 'game-scalerunner', seeds: [5901, 5902], prompt: OBJ('A spiral staircase made of alternating ivory and ebony piano keys rising in a tight helix around a polished brass central pole, seen from a low three-quarter angle') },
  { name: 'badge-levelup', seeds: [6001, 6002], prompt: OBJ('A round medallion of polished brass with a raised relief of a grand piano seen from directly above, set in a thin ebony ring, with two crimson wool felt ribbon tails hanging below, front view, perfectly upright') },
  { name: 'badge-mastered', seeds: [6101, 6102], prompt: OBJ('A small pair of polished brass tuning forks crossed in an X over a round crimson felt disc with a fine stitched edge, front view, perfectly upright and symmetrical') },
];

function graph(a, seed) {
  return {
    1: { class_type: 'UNETLoader', inputs: { unet_name: 'qwen_image_2.1_int8_convrot.safetensors', weight_dtype: 'default' } },
    2: { class_type: 'CLIPLoader', inputs: { clip_name: 'qwen3vl_8b_int8_convrot.safetensors', type: 'qwen_image', device: 'default' } },
    3: { class_type: 'VAELoader', inputs: { vae_name: 'qwen_image_2.1_vae_bf16.safetensors' } },
    4: { class_type: 'TextEncodeQwenImage21', inputs: { clip: ['2', 0], prompt: a.prompt, negative_prompt: '', resolution: 1024, images: {} } },
    5: { class_type: 'EmptyLatentImage', inputs: { width: a.w ?? SQ.w, height: a.h ?? SQ.h, batch_size: 1 } },
    7: { class_type: 'VAEDecode', inputs: { samples: ['14', 0], vae: ['3', 0] } },
    8: { class_type: 'SaveImage', inputs: { images: ['7', 0], filename_prefix: `cadenza/${a.name}-${seed}` } },
    10: { class_type: 'RandomNoise', inputs: { noise_seed: seed } },
    11: { class_type: 'CFGGuider', inputs: { cfg: 1.0, model: ['1', 0], positive: ['4', 0], negative: ['4', 1] } },
    12: { class_type: 'KSamplerSelect', inputs: { sampler_name: 'euler' } },
    13: { class_type: 'LTXVScheduler', inputs: { steps: 40, max_shift: 0.693548, base_shift: 0.53871, stretch: true, terminal: 0.02, latent: ['5', 0] } },
    14: { class_type: 'SamplerCustomAdvanced', inputs: { noise: ['10', 0], guider: ['11', 0], sampler: ['12', 0], sigmas: ['13', 0], latent_image: ['5', 0] } },
    20: { class_type: 'LoadBackgroundRemovalModel', inputs: { bg_removal_name: 'birefnet.safetensors' } },
    21: { class_type: 'RemoveBackground', inputs: { bg_removal_model: ['20', 0], image: ['7', 0] } },
    22: { class_type: 'MaskToImage', inputs: { mask: ['21', 0] } },
    23: { class_type: 'SaveImage', inputs: { images: ['22', 0], filename_prefix: `cadenza/${a.name}-${seed}_mask` } },
  };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function render(a, seed, base) {
  const res = await fetch(`${COMFY}/prompt`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: graph(a, seed), client_id: 'cadenza-art' }),
  });
  if (!res.ok) throw new Error(`${base}: queue failed ${res.status} ${await res.text()}`);
  const { prompt_id } = await res.json();
  const t0 = Date.now();
  for (;;) {
    await sleep(2000);
    const h = await (await fetch(`${COMFY}/history/${prompt_id}`)).json();
    const job = h[prompt_id];
    if (!job) {
      if (Date.now() - t0 > 30 * 60_000) throw new Error(`${base}: timed out`);
      continue;
    }
    if (job.status?.status_str === 'error') throw new Error(`${base}: ${JSON.stringify(job.status.messages).slice(0, 400)}`);
    const imgs = Object.values(job.outputs ?? {}).flatMap((o) => o.images ?? []);
    if (imgs.length < 2) continue;
    for (const img of imgs) {
      const q = new URLSearchParams({ filename: img.filename, subfolder: img.subfolder ?? '', type: img.type ?? 'output' });
      const buf = Buffer.from(await (await fetch(`${COMFY}/view?${q}`)).arrayBuffer());
      writeFileSync(join(RAW, `${base}${img.filename.includes('_mask') ? '-mask' : ''}.png`), buf);
    }
    return (Date.now() - t0) / 1000;
  }
}

const { values: opt, positionals: only } = parseArgs({ strict: false, options: { seed: { type: 'string' }, list: { type: 'boolean' }, force: { type: 'boolean' }, first: { type: 'boolean' } } });
if (opt.list) {
  for (const a of SHEET) console.log(`${a.name}  seeds ${a.seeds.join(', ')}\n  ${a.prompt}\n`);
  process.exit(0);
}
mkdirSync(RAW, { recursive: true });
const seedOverride = opt.seed !== undefined ? Number(opt.seed) : undefined;
let failed = 0;
for (const a of SHEET) {
  if (only.length && !only.includes(a.name)) continue;
  const seeds = seedOverride !== undefined ? [seedOverride] : opt.first ? a.seeds.slice(0, 1) : a.seeds;
  for (const seed of seeds) {
    const base = `${a.name}-${seed}`;
    if (!opt.force && existsSync(join(RAW, `${base}.png`))) {
      console.log(`skip ${base}`);
      continue;
    }
    try {
      const s = await render(a, seed, base);
      console.log(`render ${base} ${s.toFixed(0)}s`);
    } catch (e) {
      failed++;
      console.log(`FAIL ${base}: ${e.message}`);
    }
  }
}
console.log(failed ? `done with ${failed} failures` : 'done');
