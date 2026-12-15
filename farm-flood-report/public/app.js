import {
  MARKET_SNAPSHOT, STAGES, SOURCES, areaLabel, dateLabel, fieldPrompts, newCrop, newReport, parseNote,
  sampleReport, shiftDate, todayInTrinidad,
} from './report.mjs';

const $ = id => document.getElementById(id);
const storageKey = 'caroni-crop-report-v1';
const fields = Array.from(document.querySelectorAll('[data-field]'));
const inputs = Object.fromEntries(fields.map(input => [input.dataset.field, input]));
const maxImages = 4;
const maxClipSeconds = 90;
const draftStatus = $('draft-status');
const mediaStatus = $('media-status');
const locationStatus = $('location-status');
const weatherStatus = $('weather-status');
const clip = { url: '', blob: null, audio: null, name: '', kind: '', sample: false };
let report = loadReport();
let pictures = [];
let camera = null;
let player = null;
let speech = null;
let speechTimeout;
let pendingPoint = null;
let locationRequest = 0;
let weatherRequest = 0;

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

function setStatus(element, message = '', error = false) {
  element.textContent = message;
  element.dataset.error = String(error);
}

function loadReport() {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey));
    if (value && Array.isArray(value.crops) && value.crops.length) return { ...newReport(), ...value };
  } catch {
    // The in-memory form remains usable when browser storage is disabled.
  }
  return newReport();
}

function save() {
  try {
    // IDs and uploaded recordings are only held in the open tab.
    localStorage.setItem(storageKey, JSON.stringify({ ...report, farmerId: '', nationalId: '' }));
    $('save-message').textContent = 'Draft saved on this device';
  } catch {
    $('save-message').textContent = 'Draft open in this tab';
  }
}

function renderReport() {
  fields.forEach(input => { input.value = report[input.dataset.field]; });
  $('transcript').value = report.transcript;
  $('transcript-source').textContent = report.transcriptSource;
  $('case-mode').hidden = !report.example;
  $('sample-answers').hidden = !report.example;
  $('sample-media').hidden = !report.example;
  $('add-crop').hidden = report.crops.length >= 10;
  renderCrops();
  renderLocation();
  renderWeather();
  renderMarket();
  renderPrompts();
}

function renderCrops() {
  const options = (values, selected) => values.map(([value, label]) =>
    '<option value="' + esc(value) + '"' + (selected === value ? ' selected' : '') + '>' + esc(label) + '</option>').join('');

  $('crops').innerHTML = report.crops.map((crop, index) => {
    const field = (name, label, control) => '<label for="crop-' + index + '-' + name + '">' + label + control + '</label>';
    const attrs = name => ' id="crop-' + index + '-' + name + '" data-crop="' + index + '" data-name="' + name + '"';
    const input = (name, type = 'text', extra = '') => '<input type="' + type + '"' + attrs(name) + extra + ' value="' + esc(crop[name]) + '">';
    const select = (name, entries) => '<select' + attrs(name) + '>' + options(entries, crop[name]) + '</select>';
    return `<section class="crop-row" aria-labelledby="crop-caption-${index}">
      <div class="row spread crop-heading"><strong id="crop-caption-${index}">${esc(crop.name) || 'Crop ' + (index + 1)}</strong>
        <button class="text-button" type="button" data-remove-crop="${index}" ${report.crops.length === 1 ? 'hidden' : ''}>Remove</button></div>
      <div class="crop-fields">
        ${field('name', 'Crop name', input('name'))}
        ${field('area', 'Damaged area', input('area', 'number', ' min="0" step="any"'))}
        ${field('unit', 'Area unit', select('unit', [['ha', 'Hectares'], ['ac', 'Acres'], ['m2', 'Square metres']]))}
        ${field('stage', 'Stage at flooding', select('stage', [['', 'Choose stage'], ...STAGES.map(stage => [stage, stage])]))}
        ${field('planted', 'Month planted', input('planted', 'month'))}
        ${field('variety', 'Variety', input('variety', 'text', ' placeholder="Enter variety or Unknown"'))}
      </div>
      <p class="minor crop-annotation" id="crop-area-${index}">${esc(cropAreaHint(crop))}</p>
      ${crop.evidence ? '<details class="minor"><summary>Transcript excerpt</summary><p>' + esc(crop.evidence) + '</p></details>' : ''}
    </section>`;
  }).join('');
}

function cropAreaHint(crop) {
  const label = areaLabel(crop.area, crop.unit);
  return label ? 'Report area · ' + label : '';
}

function renderPrompts() {
  const priority = ({ id }) => id === 'start' ? 0 : id.includes('-area') ? 1
    : id.endsWith('-planted') ? 2 : 3;
  const prompts = fieldPrompts(report).sort((a, b) => priority(a) - priority(b));
  const badge = $('review-count');
  badge.textContent = prompts.length ? prompts.length + ' to review' : 'Fields reviewed';
  badge.className = 'badge ' + (prompts.length ? 'attention' : 'complete');
  $('nav-prompts').textContent = prompts.length;
  $('nav-prompts').hidden = !prompts.length;
  const ids = new Set(prompts.map(prompt => prompt.id));
  $('report-form').querySelectorAll('input, select').forEach(input => {
    if (ids.has(input.id)) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
  });
  const list = prompts.map(({ id, text }) => `<button type="button" class="prompt" data-focus="${esc(id)}"><span>${esc(text)}</span> Fill in</button>`);
  $('prompts').innerHTML = list.slice(0, 3).join('') + (list.length > 3
    ? '<details id="more-prompts"><summary>Show ' + (list.length - 3) + ' more</summary><div class="prompts">' + list.slice(3).join('') + '</div></details>'
    : '');
}

function updateField(event) {
  const input = event.target;
  if (input.dataset.field) {
    const field = input.dataset.field;
    report[field] = input.value;
    if (field === 'locality') renderLocation();
    if (field === 'start' || field === 'end') invalidateWeather();
  } else if (input.dataset.crop !== undefined) {
    const index = Number(input.dataset.crop);
    const crop = report.crops[index];
    crop[input.dataset.name] = input.value;
    $('crop-caption-' + index).textContent = crop.name.trim() || 'Crop ' + (index + 1);
    $('crop-area-' + index).textContent = cropAreaHint(crop);
  } else return;
  const moreOpen = $('more-prompts')?.open;
  renderPrompts();
  if (moreOpen && $('more-prompts')) $('more-prompts').open = true;
  save();
}

function buildDraft() {
  const note = $('transcript').value.trim();
  if (!note) {
    setStatus(draftStatus, 'Record or type a description first.', true);
    $('transcript').focus();
    return;
  }
  const parsed = parseNote(note);
  if (!report.locality && parsed.locality) report.locality = parsed.locality;
  parsed.crops.forEach(suggestion => {
    const sameCrop = report.crops.find(crop => crop.name.toLowerCase().trim() === suggestion.name.toLowerCase());
    const emptyCrop = report.crops.find(crop => !crop.name.trim() && !crop.area && !crop.variety && !crop.stage && !crop.planted);
    const crop = sameCrop ?? emptyCrop;
    if (!crop) {
      if (report.crops.length < 10) report.crops.push(suggestion);
      return;
    }
    crop.name ||= suggestion.name;
    crop.evidence = suggestion.evidence;
    if (!crop.area && suggestion.area) {
      crop.area = suggestion.area;
      crop.unit = suggestion.unit;
    }
    crop.stage ||= suggestion.stage;
  });
  renderReport();
  save();
  setStatus(draftStatus, parsed.crops.length ? 'Crop suggestions added. Check the highlighted fields.' : 'Add the affected crops in the review form.');
  goTo('review');
}

function goTo(id) {
  $(id).scrollIntoView({ block: 'start' });
  document.querySelectorAll('.section-nav a').forEach(link => {
    if (link.hash === '#' + id) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  });
}

function replaceReport(next) {
  ++locationRequest;
  ++weatherRequest;
  $('get-location').disabled = false;
  $('get-weather').disabled = false;
  pendingPoint = null;
  pictures = [];
  clearClip();
  report = next;
  $('coordinates').hidden = true;
  $('market-form').hidden = true;
  [draftStatus, mediaStatus, locationStatus, weatherStatus].forEach(element => setStatus(element));
  renderReport();
  renderImages();
  save();
}

function useSampleMedia(kind) {
  const file = kind === 'video' ? './assets/caroni-video.mp4' : './assets/caroni-voice.m4a';
  setClip({ url: file, name: kind === 'video' ? 'Sample Caroni video' : 'Sample Caroni voice note', kind, sample: true });
  if (kind === 'video' && !pictures.some(picture => picture.sample) && pictures.length < maxImages) {
    pictures.push({ url: './assets/flooded-plot.webp', name: 'Flooded bodi and ochro rows · illustrative image', sample: true });
    renderImages();
  }
}

function loadExample() {
  const hasDraft = report.transcript || report.name || report.plot || report.crops.some(crop => crop.name);
  if (!report.example && hasDraft && !window.confirm('Replace this draft with the sample Caroni report?')) return;
  if (!report.example) replaceReport(sampleReport());
  if (!clip.url) useSampleMedia('video');
  goTo('capture');
  setStatus(mediaStatus, 'Sample report loaded. Try the recording controls or review the missing fields.');
}

function sampleAnswers() {
  Object.assign(report, {
    plot: report.plot || 'Back plot B, Chase Village',
    land: report.land || 'Private land',
    tenure: report.tenure || 'Leased',
    start: report.start || '2026-12-07',
    end: report.end || '2026-12-08',
    name: report.name || 'Maya Ramdial (sample)',
    observation: report.observation || 'Farmer reports standing water along the bodi rows and partial submersion in the ochro plot.',
  });
  const bodi = report.crops.find(crop => crop.name.toLowerCase().trim() === 'bodi');
  const ochro = report.crops.find(crop => crop.name.toLowerCase().trim() === 'ochro');
  if (bodi) {
    bodi.planted ||= '2026-10';
    bodi.variety ||= 'Long green';
  }
  if (ochro) {
    ochro.planted ||= '2026-11';
    ochro.variety ||= 'Clemson Spineless';
    if (!ochro.area) {
      ochro.area = '800';
      ochro.unit = 'm2';
    }
  }
  renderReport();
  save();
}

function clearSpeech() {
  clearTimeout(speechTimeout);
  speech?.terminate();
  speech = null;
  $('transcribe').disabled = false;
}

function clearClip() {
  clearSpeech();
  if (clip.url.startsWith('blob:')) URL.revokeObjectURL(clip.url);
  Object.assign(clip, { url: '', blob: null, audio: null, name: '', kind: '', sample: false });
  player = null;
  $('media-player').replaceChildren();
  $('media-pane').hidden = true;
}

function setClip(media) {
  clearClip();
  Object.assign(clip, media);
  player = document.createElement(media.kind);
  player.controls = true;
  player.preload = 'metadata';
  player.src = media.url;
  if (media.kind === 'video') {
    player.playsInline = true;
    if (media.sample) player.poster = './assets/flooded-plot.webp';
  }
  $('media-name').textContent = media.name;
  $('media-player').append(player);
  $('media-hint').textContent = media.sample
    ? 'Illustrative recording with synthetic narration.'
    : 'The recording stays in this tab. Transcription downloads a model and runs on this device.';
  $('media-pane').hidden = false;
  $('add-still').hidden = media.kind !== 'video';
}

function beginRealEvidence() {
  if (report.example) replaceReport(newReport());
}

function recordingButtons(disabled) {
  for (const id of ['record-audio', 'record-video', 'upload-recording', 'load-example', 'new-report']) $(id).disabled = disabled;
}

async function record(kind) {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
    setStatus(mediaStatus, 'Recording is unavailable in this browser. Use an HTTPS or localhost tab, or upload a recording.', true);
    return;
  }
  recordingButtons(true);
  setStatus(mediaStatus, 'Waiting for ' + (kind === 'video' ? 'camera and microphone' : 'microphone') + ' permission…');
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: kind === 'video' ? { facingMode: { ideal: 'environment' }, width: { ideal: 960 }, height: { ideal: 540 } } : false,
    });
    const recorder = new MediaRecorder(stream);
    const audioRecorder = kind === 'video' ? new MediaRecorder(new MediaStream(stream.getAudioTracks())) : null;
    const chunks = [];
    let audioChunks = [];
    const session = { stream, recorder, cancelled: false, started: Date.now(), timer: null, audioRecorder };
    camera = session;
    if (audioRecorder) {
      audioRecorder.ondataavailable = event => { if (event.data.size) audioChunks.push(event.data); };
      audioRecorder.onerror = () => { audioChunks = []; };
      audioRecorder.start();
    }
    recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
    recorder.onerror = () => {
      session.cancelled = true;
      finishRecording(session);
      setStatus(mediaStatus, 'Recording stopped because the device reported an error. Try again or upload a clip.', true);
    };
    recorder.onstop = () => {
      if (camera !== session) return;
      releaseCamera(session);
      if (session.cancelled) return;
      if (!chunks.length) {
        setStatus(mediaStatus, 'The recording was empty. Please try again.', true);
        return;
      }
      beginRealEvidence();
      const blob = new Blob(chunks, { type: recorder.mimeType || chunks[0].type });
      const audio = audioChunks.length ? new Blob(audioChunks, { type: audioChunks[0].type }) : null;
      const extension = /mp4/.test(blob.type) ? (kind === 'video' ? 'mp4' : 'm4a') : /ogg/.test(blob.type) ? 'ogg' : 'webm';
      setClip({ blob, audio, url: URL.createObjectURL(blob), kind, name: 'caroni-' + kind + '.' + extension });
      setStatus(mediaStatus, 'Recording saved. Play it back or transcribe it to draft the report.');
    };
    recorder.start();
    if (kind === 'video') {
      $('camera-preview').srcObject = stream;
      $('camera-preview').hidden = false;
    }
    $('record-time').textContent = '0:00';
    $('record-controls').hidden = false;
    setStatus(mediaStatus, 'Recording · up to 90 seconds');
    session.timer = setInterval(() => {
      const seconds = Math.floor((Date.now() - session.started) / 1000);
      $('record-time').textContent = timecode(seconds);
      if (seconds >= maxClipSeconds) finishRecording(session);
    }, 250);
  } catch (error) {
    if (camera) releaseCamera(camera);
    else stream?.getTracks().forEach(track => track.stop());
    recordingButtons(false);
    setStatus(mediaStatus, error.name === 'NotAllowedError'
      ? 'Camera or microphone permission was denied. Allow it in your browser, or upload a recording.'
      : 'The camera or microphone could not be opened. Try another device or upload a recording.', true);
  }
}

function timecode(seconds) {
  return Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');
}

function releaseCamera(session) {
  clearInterval(session.timer);
  session.stream.getTracks().forEach(track => track.stop());
  $('camera-preview').srcObject = null;
  $('camera-preview').hidden = true;
  $('record-controls').hidden = true;
  recordingButtons(false);
  if (camera === session) camera = null;
}

function finishRecording(session) {
  if (!session || session.recorder.state === 'inactive') return;
  clearInterval(session.timer);
  if (session.audioRecorder?.state !== 'inactive') session.audioRecorder?.stop();
  session.recorder.stop();
}

function importRecording(file) {
  if (!file) return;
  const video = file.type.startsWith('video/') || /\.(mp4|mov)$/i.test(file.name);
  const audio = file.type.startsWith('audio/') || /\.(wav|m4a|ogg|mp3|webm)$/i.test(file.name);
  if ((!video && !audio) || file.size > 100 * 1024 ** 2) {
    setStatus(mediaStatus, 'Choose a playable audio or video file under 100 MB.', true);
    return;
  }
  beginRealEvidence();
  setClip({
    blob: file, url: URL.createObjectURL(file), kind: video || /\.webm$/i.test(file.name) ? 'video' : 'audio', name: file.name,
  });
  setStatus(mediaStatus, 'Recording opened. Play it back or transcribe up to the first 90 seconds.');
}

async function resample(buffer) {
  const seconds = Math.min(buffer.duration, maxClipSeconds);
  if (!seconds) throw new Error('Empty audio');
  const offline = new OfflineAudioContext(1, Math.ceil(seconds * 16000), 16000);
  const source = offline.createBufferSource();
  source.buffer = buffer;
  source.connect(offline.destination);
  source.start();
  const result = await offline.startRendering();
  return result.getChannelData(0);
}

async function decodeRecording(audio, sampleUrl) {
  const audioContext = new AudioContext();
  try {
    const bytes = audio ? await audio.arrayBuffer() : await (await fetch(sampleUrl)).arrayBuffer();
    return await resample(await audioContext.decodeAudioData(bytes));
  } finally {
    await audioContext.close();
  }
}

async function transcribe() {
  if (!clip.url || $('transcribe').disabled) return;
  const sourceUrl = clip.url;
  const audio = clip.audio ?? clip.blob;
  const sampleUrl = clip.sample ? './assets/caroni-voice.m4a' : clip.url;
  const initialText = $('transcript').value;
  $('transcribe').disabled = true;
  setStatus(mediaStatus, 'Preparing the recording…');
  try {
    const waveform = await decodeRecording(audio, sampleUrl);
    if (clip.url !== sourceUrl) return;
    const worker = new Worker(new URL('./transcribe.js', import.meta.url), { type: 'module' });
    speech = worker;
    speechTimeout = setTimeout(() => {
      clearSpeech();
      setStatus(mediaStatus, 'Transcription took too long. Try a shorter clip or type the transcript.', true);
    }, 180000);
    worker.onmessage = ({ data }) => {
      if (speech !== worker) return;
      if (data.status) {
        setStatus(mediaStatus, data.status);
        return;
      }
      clearSpeech();
      if (!data.text) {
        setStatus(mediaStatus, data.error || 'No words were detected. Play the recording and add a transcript.', true);
        return;
      }
      if ($('transcript').value !== initialText) {
        setStatus(mediaStatus, 'Kept the transcript you edited while the model was running.');
        return;
      }
      report.transcript = data.text;
      report.transcriptSource = 'On-device Whisper · check wording';
      $('transcript').value = data.text;
      $('transcript-source').textContent = report.transcriptSource;
      save();
      setStatus(mediaStatus, 'Transcript ready. Check the wording, then select Draft crop report.');
    };
    worker.onerror = () => {
      clearSpeech();
      setStatus(mediaStatus, 'The speech model could not load. Type or paste the transcript below.', true);
    };
    worker.postMessage(waveform, [waveform.buffer]);
  } catch {
    if (clip.url !== sourceUrl) return;
    $('transcribe').disabled = false;
    setStatus(mediaStatus, 'This browser could not read the audio track. Try an audio file or type the transcript.', true);
  }
}

function renderImages() {
  $('images').innerHTML = pictures.map((picture, index) =>
    `<figure><img src="${esc(picture.url)}" alt="${esc(picture.name)}"><figcaption class="minor">${esc(picture.name)}
    <button type="button" class="text-button" data-remove-image="${index}" aria-label="Remove ${esc(picture.name)}">Remove</button></figcaption></figure>`).join('');
}

function frameFromVideo() {
  if (!player?.videoWidth || player.readyState < 2) {
    setStatus(mediaStatus, 'Play or seek the video to the frame you want, then try again.', true);
    return;
  }
  if (pictures.length >= maxImages) {
    setStatus(mediaStatus, 'The packet holds up to four images. Remove an image to add another.', true);
    return;
  }
  const canvas = document.createElement('canvas');
  canvas.width = Math.min(player.videoWidth, 960);
  canvas.height = Math.round(player.videoHeight * canvas.width / player.videoWidth);
  canvas.getContext('2d').drawImage(player, 0, 0, canvas.width, canvas.height);
  pictures.push({ url: canvas.toDataURL('image/jpeg', .82), name: 'Video frame at ' + timecode(player.currentTime), sample: clip.sample });
  renderImages();
  setStatus(mediaStatus, 'Video frame added to the packet.');
}

async function addPhotos(files) {
  const room = maxImages - pictures.length;
  if (!room) {
    setStatus(mediaStatus, 'The packet holds up to four images. Remove an image to add another.', true);
    return;
  }
  const activeReport = report;
  const images = await Promise.all([...files].slice(0, room).map(async file => {
    try {
      const image = await createImageBitmap(file);
      const canvas = document.createElement('canvas');
      const factor = Math.min(1, 960 / Math.max(image.width, image.height));
      canvas.width = Math.max(1, Math.round(image.width * factor));
      canvas.height = Math.max(1, Math.round(image.height * factor));
      canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
      image.close();
      return { url: canvas.toDataURL('image/jpeg', .82), name: file.name };
    } catch {
      return null;
    }
  }));
  if (report !== activeReport) return;
  const added = images.filter(Boolean).slice(0, maxImages - pictures.length);
  pictures.push(...added);
  renderImages();
  setStatus(mediaStatus, added.length ? added.length + ' photo(s) added. The packet holds up to four images.' : 'No readable photos were selected. Try a JPEG, PNG or WebP.', !added.length);
}

function coordinatesLabel(point) {
  return point.lat.toFixed(5) + ', ' + point.lon.toFixed(5);
}

function renderLocation() {
  const point = report.location;
  $('location-name').textContent = report.locality || (point ? 'Confirmed farm point' : 'County Caroni');
  $('location-summary').textContent = point
    ? coordinatesLabel(point) + ' · ' + point.source + (point.accuracy ? ' ±' + Math.round(point.accuracy) + ' m' : '')
    : 'Confirm a point for the affected plot.';
  const map = $('map-link');
  map.hidden = !point;
  if (point) {
    map.href = 'https://www.openstreetmap.org/?mlat=' + point.lat + '&mlon=' + point.lon + '#map=16/' + point.lat + '/' + point.lon;
  }
  $('location-pending').hidden = !pendingPoint;
  if (pendingPoint) {
    $('location-candidate').textContent = 'Use ' + coordinatesLabel(pendingPoint) + ' (±' + Math.round(pendingPoint.accuracy) + ' m) for the affected farm?';
  }
}

function changeLocation(point) {
  pendingPoint = null;
  report.location = point;
  invalidateWeather();
  renderLocation();
  save();
}

function requestLocation() {
  if (!navigator.geolocation) {
    setStatus(locationStatus, 'GPS is unavailable. Enter your coordinates or fill in the farm address.', true);
    return;
  }
  setStatus(locationStatus, 'Waiting for location permission…');
  const request = ++locationRequest;
  $('get-location').disabled = true;
  navigator.geolocation.getCurrentPosition(({ coords }) => {
    if (request !== locationRequest) return;
    pendingPoint = { lat: coords.latitude, lon: coords.longitude, accuracy: coords.accuracy, source: 'Phone GPS, claimant confirmed' };
    $('get-location').disabled = false;
    setStatus(locationStatus);
    renderLocation();
  }, () => {
    if (request !== locationRequest) return;
    $('get-location').disabled = false;
    setStatus(locationStatus, 'Location was unavailable. You can enter coordinates or use the farm address.', true);
  }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
}

function invalidateWeather() {
  ++weatherRequest;
  $('get-weather').disabled = false;
  const samplePeriod = (!report.start || report.start === '2026-12-07')
    && (!report.end || report.end === '2026-12-08');
  if (report.weather?.example && report.example && report.location?.source === 'Illustrative farm pin' && samplePeriod) return;
  report.weather = null;
  renderWeather();
  setStatus(weatherStatus);
}

function renderWeather() {
  const weather = report.weather;
  if (!weather) {
    $('weather-data').innerHTML = '<p class="minor">Rainfall for the flood dates will appear here.</p>';
    return;
  }
  $('weather-data').innerHTML = `
    ${weather.example ? '<span class="badge sample">Sample reading</span>' : ''}
    <p class="context-value">${esc(weather.total)} <small>mm rainfall</small></p>
    <p class="minor">${esc(weather.period)} · ${esc(weather.source)}</p>
    ${weather.days?.length ? '<details class="minor"><summary>Daily rainfall</summary><div class="context-list">' + weather.days.map(day => `<div class="context-item"><span>${esc(dateLabel(day.date))}</span><strong>${esc(day.mm)} mm</strong></div>`).join('') + '</div></details>' : ''}
    <a class="map-link" href="${weather.example ? SOURCES.station : SOURCES.weather}" target="_blank" rel="noopener">${weather.example ? 'TTMS climate data' : 'Open-Meteo source'}</a>`;
}

async function fetchRain() {
  if (!report.location) {
    setStatus(weatherStatus, 'Confirm the farm coordinates first.', true);
    return;
  }
  const today = todayInTrinidad();
  const end = report.end || report.start;
  if (!report.start || end < report.start || end >= today) {
    setStatus(weatherStatus, 'Enter a past flood date or date range to look up rainfall for completed days.', true);
    return;
  }
  if (end > shiftDate(report.start, 30)) {
    setStatus(weatherStatus, 'Choose a flood date range of 31 days or fewer.', true);
    return;
  }
  const start = shiftDate(report.start, -1);
  const archive = end <= shiftDate(today, -6);
  const service = archive ? 'https://archive-api.open-meteo.com/v1/archive' : 'https://api.open-meteo.com/v1/forecast';
  const parameters = new URLSearchParams({
    latitude: report.location.lat.toFixed(5),
    longitude: report.location.lon.toFixed(5),
    start_date: start,
    end_date: end,
    daily: 'precipitation_sum',
    timezone: 'America/Port_of_Spain',
  });
  const request = ++weatherRequest;
  $('get-weather').disabled = true;
  setStatus(weatherStatus, 'Checking rainfall near the farm point…');
  try {
    const response = await fetch(service + '?' + parameters, { signal: AbortSignal.timeout(12000) });
    if (!response.ok) throw new Error('Weather service response failed');
    const { daily } = await response.json();
    if (!daily?.time?.length || daily.time.length !== daily.precipitation_sum?.length || daily.precipitation_sum.some(value => !Number.isFinite(value))) {
      throw new Error('Incomplete weather data');
    }
    if (request !== weatherRequest) return;
    report.weather = {
      total: Math.round(daily.precipitation_sum.reduce((sum, mm) => sum + mm, 0) * 10) / 10,
      period: dateLabel(start) + ' – ' + dateLabel(end),
      source: 'Open-Meteo · model estimate near farm',
      days: daily.time.map((date, index) => ({ date, mm: daily.precipitation_sum[index] })),
    };
    renderWeather();
    save();
    setStatus(weatherStatus, 'Rainfall updated.');
  } catch {
    if (request === weatherRequest) setStatus(weatherStatus, 'Rainfall is unavailable for these dates. Try again or check the TTMS link. You can still print the packet.', true);
  } finally {
    if (request === weatherRequest) $('get-weather').disabled = false;
  }
}

function money(price) {
  return 'TT$' + Number(price).toFixed(2);
}

function safeSource(value) {
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) ? url.href : '';
  } catch {
    return '';
  }
}

function marketLabel(market) {
  if (market.example) return 'Illustrative prices';
  return market.published ? 'NAMDEVCO snapshot · modal prices' : 'Entered quote';
}

function renderMarket() {
  const market = report.market;
  if (!market) {
    $('market-data').innerHTML = '<p class="minor">Open the NAMDEVCO reference and enter any published prices you want in the packet.</p>';
    return;
  }
  const source = safeSource(market.source);
  $('market-data').innerHTML = `
    <span class="badge sample">${marketLabel(market)}</span>
    <p class="minor">${esc(market.name)} · ${esc(dateLabel(market.date))}</p>
    <div class="context-list">${market.quotes.map(quote =>
      `<div class="context-item"><span>${esc(quote.crop)}</span><strong>${esc(money(quote.price))} / ${esc(quote.unit)}</strong></div>`).join('')}</div>
    ${source ? '<a class="map-link" href="' + esc(source) + '" target="_blank" rel="noopener">Quote source</a>' : ''}`;
}

function fillMarketForm() {
  const market = report.market?.example || report.market?.published ? null : report.market;
  $('market-name').value = market?.name ?? 'Macoya wholesale';
  $('market-date').value = market?.date ?? '';
  $('market-source').value = market?.source ?? '';
  for (const crop of ['bodi', 'ochro']) {
    const quote = market?.quotes.find(item => item.crop.toLowerCase() === crop);
    $(crop + '-price').value = quote?.price ?? '';
    $(crop + '-unit').value = quote?.unit ?? '';
  }
  setStatus($('market-status'));
}

function saveMarket(event) {
  event.preventDefault();
  const quotes = ['Bodi', 'Ochro'].flatMap(crop => {
    const name = crop.toLowerCase();
    const price = $(name + '-price').value;
    const unit = $(name + '-unit').value.trim();
    return price || unit ? [{ crop, price, unit }] : [];
  });
  if (!quotes.length || quotes.some(quote => !(Number(quote.price) > 0) || !quote.unit)) {
    setStatus($('market-status'), 'Enter a positive price and selling unit for each quote you include.', true);
    return;
  }
  const source = $('market-source').value.trim();
  if (source && !safeSource(source)) {
    setStatus($('market-status'), 'Use an HTTP or HTTPS quote source link.', true);
    return;
  }
  const market = $('market-name').value.trim();
  if (!market) {
    setStatus($('market-status'), 'Enter the name of the market.', true);
    return;
  }
  report.market = { name: market, date: $('market-date').value, source, quotes };
  $('market-form').hidden = true;
  renderMarket();
  save();
}

function monthLabel(month) {
  return /^\d{4}-(?:0[1-9]|1[0-2])$/.test(month) ? new Date(month + '-01T12:00Z').toLocaleDateString('en-TT', { month: 'short', year: 'numeric', timeZone: 'UTC' }) : '';
}

function packetHtml() {
  const empty = value => esc(value?.trim()) || '________________';
  const dates = [dateLabel(report.start), dateLabel(report.end)].filter(Boolean);
  const period = dates.length === 2 && dates[0] === dates[1] ? dates[0] : dates.join(' – ');
  const point = report.location;
  const weather = report.weather;
  const market = report.market;
  const quoteSource = safeSource(market?.source);
  const remaining = fieldPrompts(report).length;
  const crops = report.crops.map(crop => `<tr><td>${empty(crop.name)}</td><td>${empty(crop.variety)}</td><td>${empty(areaLabel(crop.area, crop.unit))}</td>
    <td>${empty(monthLabel(crop.planted))}</td><td>${empty(crop.stage)}</td></tr>`).join('');
  const frames = pictures.map(picture =>
    `<figure><img src="${esc(picture.url)}" alt="${esc(picture.name)}"><figcaption>${esc(picture.name)}</figcaption></figure>`).join('');
  return `
    <article class="packet-page">
      <p class="packet-label">County Caroni · Grow TT${report.example ? ' · Sample case' : ''}</p>
      <h2>Crop-loss report</h2>
      <p class="packet-status"><strong>Draft for county office review</strong>${remaining ? ' · ' + remaining + ' field(s) to confirm or complete on paper' : ''}</p>
      <h3>Claimant</h3>
      <dl>
        <dt>Full name</dt><dd>${empty(report.name)}</dd>
        <dt>Home address</dt><dd>${empty(report.address)}</dd>
        <dt>Phone / email</dt><dd>${empty(report.phone)}${report.email.trim() ? ' · ' + esc(report.email) : ''}</dd>
        <dt>Farmer registration</dt><dd>${empty(report.farmerId)}</dd>
        <dt>National ID / passport</dt><dd>${empty(report.nationalId)}</dd>
      </dl>
      <h3>Farm and flood</h3>
      <dl>
        <dt>Locality</dt><dd>${empty(report.locality)}</dd>
        <dt>Plot / directions</dt><dd>${empty(report.plot)}</dd>
        <dt>Land and tenure</dt><dd>${empty([report.land, report.tenure].filter(Boolean).join(' · '))}</dd>
        <dt>Incident</dt><dd>Flooding · ${empty(period)}</dd>
      </dl>
      <table class="packet-table">
        <thead><tr><th scope="col">Crop</th><th scope="col">Variety</th><th scope="col">Damage (ha)</th><th scope="col">Planted</th><th scope="col">Stage</th></tr></thead>
        <tbody>${crops}</tbody>
      </table>
      ${report.observation.trim() ? '<p><strong>Field observations</strong> · ' + esc(report.observation) + '</p>' : ''}
      <div class="packet-sign"><span><strong>Claimant signature</strong> __________________</span><span><strong>Date</strong> ____________</span></div>
      <h3>County Caroni Agricultural Office</h3>
      <p>LP 525, Old Southern Main Road, Chase Village · 868-797-2740</p>
      <p>Bring your national ID and farmer registration card, with copies.</p>
      <p class="minor">Claimant draft based on the Ministry’s <a href="${SOURCES.form}">crop claim form</a>. The county office verifies the parcel and values the loss.</p>
    </article>
    <article class="packet-page">
      <p class="packet-label">County Caroni · Evidence appendix</p>
      <h2>Evidence and context</h2>
      <h3>Farm location</h3>
      <p>${point ? esc(coordinatesLabel(point) + ' · ' + point.source + (point.accuracy ? ' ±' + Math.round(point.accuracy) + ' m' : '')) : 'See the farm address on the crop-loss report.'}</p>
      <h3>Recording and images</h3>
      <p>${clip.url ? esc(clip.name) + ' · ' + (clip.sample ? 'illustrative recording' : 'original recording held by claimant') : 'Recording can be provided by the claimant.'}</p>
      ${frames ? '<div class="packet-images">' + frames + '</div>' : '<p>Photos or video stills can be attached.</p>'}
      <h3>Rainfall</h3>
      ${weather ? `<p><strong>${esc(weather.total)} mm</strong> · ${esc(weather.period)} · ${esc(weather.source)}. <a href="${weather.example ? SOURCES.station : SOURCES.weather}">${weather.example ? 'TTMS climate data' : 'Open-Meteo'}</a></p>` : '<p>Weather context is unavailable for this draft.</p>'}
      <h3>Market prices</h3>
      ${market ? `<p>${esc(market.name)} · ${esc(dateLabel(market.date))} · ${marketLabel(market)}</p>
        <p>${market.quotes.map(quote => esc(quote.crop + ' ' + money(quote.price) + ' / ' + quote.unit)).join(' · ')}. <a href="${esc(quoteSource || SOURCES.market)}">${quoteSource ? 'Quote source' : 'NAMDEVCO market information'}</a></p>` : '<p>Market-price references are optional.</p>'}
      <p>Weather and price references provide context. The county officer makes the official assessment.</p>
    </article>`;
}

function showPreview() {
  $('preview-paper').innerHTML = packetHtml();
  $('preview').showModal();
  $('preview').scrollTop = 0;
}

$('load-example').addEventListener('click', loadExample);
for (const [id, kind] of [['sample-voice', 'audio'], ['sample-video', 'video']]) {
  $(id).addEventListener('click', () => {
    useSampleMedia(kind);
    setStatus(mediaStatus);
  });
}
$('new-report').addEventListener('click', () => {
  if (!report.example && (report.transcript || report.name || report.crops.some(crop => crop.name))
      && !window.confirm('Start a new report and replace the draft on this device?')) return;
  replaceReport(newReport());
  goTo('capture');
});
$('transcript').addEventListener('input', event => {
  report.transcript = event.target.value;
  report.transcriptSource = 'Edited transcript';
  $('transcript-source').textContent = report.transcriptSource;
  save();
});
$('draft').addEventListener('click', buildDraft);
$('report-form').addEventListener('submit', event => event.preventDefault());
$('report-form').addEventListener('input', updateField);
$('sample-answers').addEventListener('click', sampleAnswers);
$('add-crop').addEventListener('click', () => {
  if (report.crops.length >= 10) return;
  report.crops.push(newCrop());
  renderCrops();
  renderPrompts();
  save();
  $('crop-' + (report.crops.length - 1) + '-name').focus();
  $('add-crop').hidden = report.crops.length >= 10;
});
$('crops').addEventListener('click', event => {
  const control = event.target.closest('[data-remove-crop]');
  if (!control || report.crops.length <= 1) return;
  report.crops.splice(Number(control.dataset.removeCrop), 1);
  renderCrops();
  renderPrompts();
  save();
  $('add-crop').hidden = false;
});
$('prompts').addEventListener('click', event => {
  const control = event.target.closest('[data-focus]');
  if (control) $(control.dataset.focus)?.focus();
});
document.querySelectorAll('.section-nav a').forEach(link => {
  link.addEventListener('click', event => {
    event.preventDefault();
    goTo(link.hash.slice(1));
  });
});
$('record-audio').addEventListener('click', () => record('audio'));
$('record-video').addEventListener('click', () => record('video'));
$('upload-recording').addEventListener('click', () => $('media-file').click());
$('media-file').addEventListener('change', event => {
  importRecording(event.target.files[0]);
  event.target.value = '';
});
$('stop-recording').addEventListener('click', () => finishRecording(camera));
$('cancel-recording').addEventListener('click', () => {
  if (!camera) return;
  camera.cancelled = true;
  setStatus(mediaStatus, 'Recording cancelled.');
  finishRecording(camera);
});
$('transcribe').addEventListener('click', transcribe);
$('download-media').addEventListener('click', () => {
  if (!clip.url) return;
  const link = document.createElement('a');
  link.href = clip.url;
  link.download = clip.sample ? clip.url.split('/').at(-1) : clip.name;
  link.click();
});
$('add-still').addEventListener('click', frameFromVideo);
$('upload-photo').addEventListener('click', () => $('photo-file').click());
$('photo-file').addEventListener('change', event => {
  addPhotos([...event.target.files]);
  event.target.value = '';
});
$('images').addEventListener('click', event => {
  const control = event.target.closest('[data-remove-image]');
  if (!control) return;
  pictures.splice(Number(control.dataset.removeImage), 1);
  renderImages();
});
$('get-location').addEventListener('click', requestLocation);
$('confirm-location').addEventListener('click', () => {
  if (pendingPoint) changeLocation(pendingPoint);
});
$('discard-location').addEventListener('click', () => {
  pendingPoint = null;
  renderLocation();
});
$('manual-location').addEventListener('click', () => {
  const form = $('coordinates');
  form.hidden = !form.hidden;
  if (!form.hidden) {
    $('latitude').value = report.location?.lat ?? '';
    $('longitude').value = report.location?.lon ?? '';
    $('latitude').focus();
  }
});
$('coordinates').addEventListener('submit', event => {
  event.preventDefault();
  changeLocation({ lat: $('latitude').valueAsNumber, lon: $('longitude').valueAsNumber, source: 'Coordinates entered by claimant' });
  $('coordinates').hidden = true;
});
$('get-weather').addEventListener('click', fetchRain);
$('edit-market').addEventListener('click', () => {
  const form = $('market-form');
  form.hidden = !form.hidden;
  if (!form.hidden) {
    fillMarketForm();
    $('market-name').focus();
  }
});
$('market-form').addEventListener('submit', saveMarket);
$('market-snapshot').addEventListener('click', () => {
  report.market = MARKET_SNAPSHOT;
  $('market-form').hidden = true;
  renderMarket();
  save();
});
for (const id of ['open-preview', 'nav-preview', 'review-preview']) $(id).addEventListener('click', showPreview);
$('close-preview').addEventListener('click', () => $('preview').close());
$('print-packet-action').addEventListener('click', () => {
  $('print-paper').innerHTML = packetHtml();
  window.print();
});
window.addEventListener('beforeprint', () => { $('print-paper').innerHTML = packetHtml(); });

renderReport();
if (report.example) useSampleMedia('video');
