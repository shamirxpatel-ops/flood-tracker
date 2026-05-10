#!/usr/bin/env node
/**
 * North Bergen · Hudson Corridor Flood Tracker — alert check
 */

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const STATE_PATH = resolve(__dirname, 'state.json');

const NTFY_TOPIC     = process.env.NTFY_TOPIC     || 'north-bergen-flood';
const LAT            = parseFloat(process.env.LAT  || '40.7945');
const LON            = parseFloat(process.env.LON  || '-74.0247');
const LABEL          = process.env.LABEL          || 'Hudson Corridor';
const WATCH_RATE     = parseFloat(process.env.WATCH_RATE     || '0.5');
const WARN_RATE      = parseFloat(process.env.WARN_RATE      || '0.8');
const HOURS_AHEAD    = parseInt  (process.env.HOURS_AHEAD    || '24', 10);
const COOLDOWN_HOURS = parseInt  (process.env.COOLDOWN_HOURS || '6',  10);

const MM_PER_INCH = 25.4;
const UA = 'NorthBergenFloodTracker/1.0 (github actions)';

async function nws(url) {
  const r = await fetch(url, { headers: { 'Accept': 'application/geo+json', 'User-Agent': UA } });
  if (!r.ok) throw new Error(`NWS ${url} failed: ${r.status}`);
  return r.json();
}

function parseDuration(d) {
  const m = /PT(\d+)H/.exec(d || '');
  return m ? parseInt(m[1], 10) : 1;
}

async function getHourlyPrecipForecast() {
  const point = await nws(`https://api.weather.gov/points/${LAT.toFixed(4)},${LON.toFixed(4)}`);
  const { gridId, gridX, gridY } = point.properties;
  const grid = await nws(`https://api.weather.gov/gridpoints/${gridId}/${gridX},${gridY}`);

  const qpf = (grid.properties.quantitativePrecipitation || {}).values || [];
  const out = [];
  const now = new Date();
  const horizon = new Date(now.getTime() + HOURS_AHEAD * 3600 * 1000);

  for (const v of qpf) {
    const [iso, dur] = v.validTime.split('/');
    const start = new Date(iso);
    const hours = parseDuration(dur);
    const ratePerHour = (v.value || 0) / hours / MM_PER_INCH;
    for (let h = 0; h < hours; h++) {
      const t = new Date(start.getTime() + h * 3600 * 1000);
      if (t < now || t > horizon) continue;
      out.push({ time: t, hourlyRate: ratePerHour });
    }
  }
  out.sort((a, b) => a.time - b.time);
  return out;
}

async function readState() {
  try {
    return JSON.parse(await readFile(STATE_PATH, 'utf8'));
  } catch {
    return { lastWarn: 0, lastWatch: 0 };
  }
}

async function writeState(s) {
  await mkdir(dirname(STATE_PATH), { recursive: true });
  await writeFile(STATE_PATH, JSON.stringify(s, null, 2));
}

async function pushNtfy({ title, message, priority, tags }) {
  const r = await fetch(`https://ntfy.sh/${NTFY_TOPIC}`, {
    method: 'POST',
    headers: {
      'Title':    title,
      'Priority': String(priority),
      'Tags':     tags.join(','),
    },
    body: message,
  });
  if (!r.ok) throw new Error(`ntfy publish failed: ${r.status}`);
}

function fmtTime(d) {
  return d.toLocaleString('en-US', {
    timeZone: 'America/New_York',
    weekday: 'short', hour: 'numeric', minute: '2-digit',
  });
}

(async () => {
  const forecast = await getHourlyPrecipForecast();
  if (!forecast.length) {
    console.log('No forecast data in window; nothing to do.');
    return;
  }

  const peak = forecast.reduce((a, b) => (b.hourlyRate > a.hourlyRate ? b : a));
  const total = forecast.reduce((s, p) => s + p.hourlyRate, 0);
  const hoursOver = forecast.filter(p => p.hourlyRate >= WATCH_RATE).length;

  console.log(`Peak ${peak.hourlyRate.toFixed(2)}"/hr at ${fmtTime(peak.time)} · total ${total.toFixed(2)}" · ${hoursOver}h >= watch`);

  const state = await readState();
  const now = Date.now();
  const cooldownMs = COOLDOWN_HOURS * 3600 * 1000;

  if (peak.hourlyRate >= WARN_RATE && now - state.lastWarn > cooldownMs) {
    await pushNtfy({
      title:    `Flood WARNING - ${LABEL}`,
      message:
        `Peak forecast ${peak.hourlyRate.toFixed(2)}"/hr at ${fmtTime(peak.time)}.\n` +
        `Total expected: ${total.toFixed(2)}" over next ${HOURS_AHEAD}h.\n` +
        `${hoursOver}h at or above ${WATCH_RATE}"/hr.\n\n` +
        `Move vehicles, clear basement drains, avoid low-lying streets.`,
      priority: 5,
      tags: ['warning', 'rain', 'ocean'],
    });
    state.lastWarn = now;
    state.lastWatch = now;
    console.log('-> WARNING pushed');
  }
  else if (peak.hourlyRate >= WATCH_RATE && now - state.lastWatch > cooldownMs) {
    await pushNtfy({
      title:    `Flood watch - ${LABEL}`,
      message:
        `Heavy-rain forecast ${peak.hourlyRate.toFixed(2)}"/hr at ${fmtTime(peak.time)}.\n` +
        `Total expected: ${total.toFixed(2)}" over next ${HOURS_AHEAD}h.\n\n` +
        `Watch conditions; not yet at flood threshold (${WARN_RATE}"/hr).`,
      priority: 4,
      tags: ['rain', 'cloud_with_rain'],
    });
    state.lastWatch = now;
    console.log('-> watch pushed');
  } else {
    console.log('Below thresholds or within cooldown; no alert.');
  }

  await writeState(state);
})().catch(err => {
  console.error(err);
  process.exit(1);
});
