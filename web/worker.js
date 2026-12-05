// LectureNotes Web: the models run here, in a background thread of this browser tab. Nothing is uploaded.
// Speech: Whisper (MIT). Notes: Qwen3.5-0.8B on a graphics card (WebGPU), or Qwen3-0.6B on the processor (WebAssembly;
// the Qwen3.5 browser files use an operator the CPU backend lacks). All Apache-2.0, run with transformers.js (Apache-2.0). The recording arrives as samples in memory and is dropped as soon
// as it has been transcribed; it is never written to storage.
import { pipeline, env, TextStreamer } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2';

env.allowLocalModels = false;
const SR = 16000;
let device = null;
let asr = null, asrName = '';
let llm = null;

async function pickDevice() {
  if (device) return device;
  try { device = navigator.gpu && (await navigator.gpu.requestAdapter()) ? 'webgpu' : 'wasm'; } catch { device = 'wasm'; }
  return device;
}
const onDownload = (stage) => (p) => {
  if (p.status === 'progress' && p.total) postMessage({ type: 'download', stage, file: p.file, loaded: p.loaded, total: p.total });
  if (p.status === 'ready') postMessage({ type: 'loaded', stage });
};

// cut blocks at the quietest moment near the boundary so no word is split between two blocks
function quietCut(audio, at) {
  const lo = Math.max(0, at - 4 * SR), hi = Math.min(audio.length, at + 4 * SR), win = SR / 4;
  let best = at, bestE = Infinity;
  for (let i = lo; i + win <= hi; i += win / 2) {
    let e = 0;
    for (let j = i; j < i + win; j += 4) e += audio[j] * audio[j];
    if (e < bestE) { bestE = e; best = i + win / 2; }
  }
  return Math.round(best);
}

async function transcribe(msg) {
  const dev = await pickDevice();
  if (!asr || asrName !== msg.model) {
    asr = await pipeline('automatic-speech-recognition', msg.model, {
      device: dev, dtype: dev === 'webgpu' ? { encoder_model: 'fp32', decoder_model_merged: 'q4' } : 'q8',
      progress_callback: onDownload('speech'),
    });
    asrName = msg.model;
  }
  let audio = msg.audio;
  msg.audio = null;
  const segs = [];
  const BLOCK = 3 * 60 * SR;
  let off = 0;
  while (off < audio.length) {
    let end = Math.min(audio.length, off + BLOCK);
    if (end < audio.length) end = quietCut(audio, end);
    const out = await asr(audio.subarray(off, end), { chunk_length_s: 30, stride_length_s: 5, return_timestamps: true });
    for (const c of out.chunks || []) {
      const text = (c.text || '').trim();
      if (!text || /^\[.*\]$/.test(text)) continue;
      const s = (c.timestamp && c.timestamp[0]) || 0, e = (c.timestamp && c.timestamp[1]) ?? s + 4;
      segs.push({ start: +(off / SR + s).toFixed(2), end: +(off / SR + e).toFixed(2), text });
    }
    off = end;
    postMessage({ type: 'asr-progress', done: off / audio.length, segments: segs.length });
  }
  audio = null;   // the recording is gone from this thread too
  postMessage({ type: 'transcript', segments: segs, device: dev });
}

function prompt(messages) {
  let text;
  try {
    text = llm.tokenizer.apply_chat_template(messages, { add_generation_prompt: true, tokenize: false, enable_thinking: false });
  } catch {
    text = llm.tokenizer.apply_chat_template(messages, { add_generation_prompt: true, tokenize: false });
  }
  if (/<think>\s*$/.test(text)) text += '\n</think>\n\n';
  return text;
}

const NOTES_MODEL = {
  webgpu: { id: 'onnx-community/Qwen3.5-0.8B-Text-ONNX', dtype: 'q4f16' },
  wasm: { id: 'onnx-community/Qwen3-0.6B-ONNX', dtype: 'q8' },
};
async function generate(msg) {
  const dev = await pickDevice();
  if (!llm) {
    const m = NOTES_MODEL[dev];
    llm = await pipeline('text-generation', m.id, { device: dev, dtype: m.dtype, progress_callback: onDownload('notes') });
    postMessage({ type: 'llm', model: m.id });
  }
  let n = 0;
  const streamer = new TextStreamer(llm.tokenizer, {
    skip_prompt: true, skip_special_tokens: true,
    callback_function: () => { n++; if (n % 8 === 0) postMessage({ type: 'tokens', id: msg.id, n }); },
  });
  const out = await llm(prompt(msg.messages), {
    max_new_tokens: msg.max_new_tokens || 600, do_sample: false, repetition_penalty: 1.1,
    return_full_text: false, add_special_tokens: false, streamer,
  });
  const text = String((out[0] && out[0].generated_text) || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim();
  postMessage({ type: 'generated', id: msg.id, text });
}

onmessage = async (e) => {
  const msg = e.data;
  try {
    if (msg.type === 'transcribe') await transcribe(msg);
    else if (msg.type === 'generate') await generate(msg);
  } catch (err) {
    postMessage({ type: 'error', id: msg.id, message: String((err && err.message) || err) });
  }
};
