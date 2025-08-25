// server.js — Somali TTS (Azure only) with rate, pitch, and format
const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const path = require('path');

dotenv.config();

const app = express();
app.use(express.json({ limit: '1mb' }));
app.use(cors());
app.use(express.static(path.join(__dirname, 'public')));

// Env
const PORT = process.env.PORT || 8080;
const MAX_CHARS = Number(process.env.MAX_CHARS || 3000);

const AZURE_SPEECH_KEY = process.env.AZURE_SPEECH_KEY;           // required
const AZURE_SPEECH_REGION = process.env.AZURE_SPEECH_REGION;     // e.g. westeurope
const AZURE_SPEECH_VOICE = process.env.AZURE_SPEECH_VOICE || 'so-SO-UbaxNeural'; // default

function escapeXml(s = '') {
  return String(s).replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;'
  }[ch]));
}

function clamp(n, min, max) { return Math.min(max, Math.max(min, n)); }

// Azure TTS (direct key auth + region header)
async function azureTts({ text, voiceName, rate = 1.0, semitones = 0, format = 'mp3' }) {
  if (!AZURE_SPEECH_KEY || !AZURE_SPEECH_REGION) {
    throw new Error('Azure speech service is not configured.');
  }

  const chosenVoice = voiceName || AZURE_SPEECH_VOICE || 'so-SO-UbaxNeural';

  // Map speed (0.5–1.5) to SSML percent (-50%..+50%)
  const speedPct = Math.round((clamp(rate, 0.5, 1.5) - 1) * 100);
  const rateStr = `${speedPct >= 0 ? '+' : ''}${speedPct}%`;

  // Map pitch semitones (-6..+6) to SSML "+2st" style
  const st = Math.round(clamp(semitones, -6, 6));
  const pitchStr = `${st >= 0 ? '+' : ''}${st}st`;

  const ssml = `<?xml version="1.0" encoding="utf-8"?>
<speak version="1.0"
       xmlns="https://www.w3.org/2001/10/synthesis"
       xml:lang="so-SO">
  <voice name="${chosenVoice}" xml:lang="so-SO">
    <prosody rate="${rateStr}" pitch="${pitchStr}">
      ${escapeXml(text)}
    </prosody>
  </voice>
</speak>`;

  const outputFormat = (format === 'wav')
    ? 'riff-16khz-16bit-mono-pcm'
    : 'audio-16khz-64kbitrate-mono-mp3';

  const url = `https://${AZURE_SPEECH_REGION}.tts.speech.microsoft.com/cognitiveservices/v1`;
  const r = await fetch(url, {
    method: 'POST',
    headers: {
      'Ocp-Apim-Subscription-Key': AZURE_SPEECH_KEY,
      'Ocp-Apim-Subscription-Region': AZURE_SPEECH_REGION,
      'Content-Type': 'application/ssml+xml',
      'X-Microsoft-OutputFormat': outputFormat,
      'User-Agent': 'somali-tts-app'
    },
    body: ssml
  });

  if (!r.ok) {
    const errText = await r.text().catch(() => '');
    throw new Error(`Azure TTS failed (${r.status}): ${errText}`);
  }
  const buf = Buffer.from(await r.arrayBuffer());
  return { buf, mime: (format === 'wav') ? 'audio/wav' : 'audio/mpeg' };
}

// API — generate speech (Azure only)
app.post('/api/tts', async (req, res) => {
  try {
    const text = String(req.body?.text || '').trim();
    const voice = req.body?.voice || '';        // 'so-SO-UbaxNeural' | 'so-SO-MuuseNeural'
    const rate = Number(req.body?.rate ?? 1.0); // 0.5..1.5
    const semitones = Number(req.body?.semitones ?? 0); // -6..+6
    const format = (req.body?.format === 'wav') ? 'wav' : 'mp3';

    if (!text) return res.status(400).json({ error: 'Please enter text.' });
    if (text.length > MAX_CHARS) {
      return res.status(400).json({ error: `Text is too long. Max ${MAX_CHARS} characters.` });
    }

    const { buf, mime } = await azureTts({ text, voiceName: voice, rate, semitones, format });
    res.setHeader('Content-Type', mime);
    res.send(buf);
  } catch (err) {
    console.error('TTS error:', err);
    res.status(500).json({ error: err.message || 'Internal server error.' });
  }
});

// Serve the app
app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Somali TTS server is listening on port ${PORT}`);
});
