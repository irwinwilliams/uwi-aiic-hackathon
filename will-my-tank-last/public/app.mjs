import {
  fetchWeather, formatDay, formatLitres, isShort, locations, sampleWeather, simulateTank, summarize, weeklyPreview
} from './balance.mjs';
import {detectPhotoFeatures, measureBed, normalizeSample, sampleMarks} from './photo.mjs';

const get = (id) => document.getElementById(id);
const canvas = get('bed-photo');
const context = canvas.getContext('2d');
const crop = get('crop');
const stage = get('stage');
const area = get('area');
const sampleURL = new URL('./tomato-bed.jpg', import.meta.url);
const cornerNames = ['top left', 'top right', 'bottom right', 'bottom left'];
const state = {
  image: null, photo: 0, demo: true, marks: {bed: [], marker: []},
  marking: null, worker: null, workerTimeout: null, cropEdited: false, stageEdited: false,
  confirmed: null, results: null, scenario: 'main', weather: sampleWeather(),
  weatherMode: 'sample', weatherRequest: 0, report: []
};

function paintPolygon(points, color, fill) {
  if (!points.length) return;
  const size = canvas.width / 1000;
  context.beginPath();
  points.forEach(({x, y}, index) => {
    const method = index ? 'lineTo' : 'moveTo';
    context[method](x * canvas.width, y * canvas.height);
  });
  if (points.length === 4) {
    context.closePath();
    context.fillStyle = fill;
    context.fill();
  }
  context.strokeStyle = color;
  context.lineWidth = 3.1 * size;
  context.lineJoin = 'round';
  context.stroke();
  for (const point of points) {
    context.beginPath();
    context.arc(point.x * canvas.width, point.y * canvas.height, 5 * size, 0, Math.PI * 2);
    context.fillStyle = color;
    context.fill();
    context.strokeStyle = '#183323';
    context.lineWidth = 1.2 * size;
    context.stroke();
  }
}

function paintPhoto() {
  if (!state.image) return;
  context.drawImage(state.image, 0, 0, canvas.width, canvas.height);
  const marks = {...state.marks};
  if (state.marking) marks[state.marking.target] = state.marking.points;
  paintPolygon(marks.bed, '#d7ff98', '#8cd63b1b');
  paintPolygon(marks.marker, '#ffd0ea', '#eb62bb28');
}

function setReviewBadge(confirmed) {
  get('review-badge').textContent = confirmed ? 'Confirmed' : 'Needs review';
  get('review-badge').classList.toggle('badge-sand', !confirmed);
}

function invalidateBed() {
  state.confirmed = null;
  setReviewBadge(false);
  updateForecast();
}

function recalculateArea() {
  const markerWidth = get('marker-width').valueAsNumber / 100;
  const markerLength = get('marker-length').valueAsNumber / 100;
  const count = measureBed(state.marks.marker, state.marks.bed, markerWidth, markerLength);
  area.value = count === null ? '' : String(Number(count.toPrecision(3)));
  get('area-source').textContent = count === null ? 'Area needed' : (state.demo ? 'Sample photo estimate' : 'Photo estimate');
  invalidateBed();
  return count !== null;
}

function cancelMarking() {
  state.marking = null;
  canvas.classList.remove('marking');
  get('cancel-mark').hidden = true;
  paintPhoto();
}

function startMarking(target) {
  if (!state.image) return;
  state.marking = {target, points: []};
  get('cancel-mark').hidden = false;
  canvas.classList.add('marking');
  get('photo-status').textContent = 'Tap the ' + cornerNames[0] + ' corner of the ' + (target === 'bed' ? 'bed at soil level.' : 'reference rectangle.');
  canvas.scrollIntoView({block: 'center', behavior: 'smooth'});
  paintPhoto();
}

function markCorner(event) {
  const marking = state.marking;
  if (!marking) return;
  const bounds = canvas.getBoundingClientRect();
  marking.points.push({x: (event.clientX - bounds.left) / bounds.width, y: (event.clientY - bounds.top) / bounds.height});
  const noun = marking.target === 'bed' ? 'bed' : 'reference rectangle';
  if (marking.points.length < 4) {
    get('photo-status').textContent = 'Tap the ' + cornerNames[marking.points.length] + ' corner of the ' + noun + '.';
    paintPhoto();
    return;
  }
  state.marks[marking.target] = marking.points;
  cancelMarking();
  const measured = recalculateArea();
  get('photo-status').textContent = measured
    ? 'Area updated. Check that the outline follows the planted bed.'
    : 'The area needs both outlines and the measured reference size. If the shapes cross, mark them again.';
}

function finishWorker() {
  state.worker?.terminate();
  state.worker = null;
  window.clearTimeout(state.workerTimeout);
  get('scan').disabled = false;
}

function startVision() {
  if (!state.image || state.worker) return;
  const scan = get('scan');
  const note = get('vision-note');
  scan.disabled = true;
  note.textContent = 'Loading the photo model. The first run can take a minute; you can confirm the fields while it loads.';
  const small = document.createElement('canvas');
  const marked = state.marks.bed;
  const source = state.image;
  const xs = marked.map((point) => point.x);
  const ys = marked.map((point) => point.y);
  const left = marked.length === 4 ? Math.min(...xs) : 0;
  const top = marked.length === 4 ? Math.min(...ys) : 0;
  const right = marked.length === 4 ? Math.max(...xs) : 1;
  const bottom = marked.length === 4 ? Math.max(...ys) : 1;
  const cropWidth = (right - left) * source.naturalWidth;
  const cropHeight = (bottom - top) * source.naturalHeight;
  const scale = Math.min(1, 384 / Math.max(cropWidth, cropHeight));
  small.width = Math.max(1, Math.round(cropWidth * scale));
  small.height = Math.max(1, Math.round(cropHeight * scale));
  const pixels = small.getContext('2d');
  pixels.drawImage(source, left * source.naturalWidth, top * source.naturalHeight,
    cropWidth, cropHeight, 0, 0, small.width, small.height);
  const data = pixels.getImageData(0, 0, small.width, small.height);
  function unavailable() {
    finishWorker();
    note.textContent = 'The image model could not run on this device. Choose the crop and stage below, or try again.';
  }
  try {
    const worker = new Worker(new URL('./vision-worker.mjs', import.meta.url), {type: 'module'});
    state.worker = worker;
    state.workerTimeout = window.setTimeout(unavailable, 150000);
    worker.addEventListener('error', unavailable);
    worker.addEventListener('message', ({data: reply}) => {
      if (reply.type === 'progress') {
        const name = reply.file.startsWith('vision') ? 'image' : 'text';
        note.textContent = 'Downloading the ' + name + ' model · ' + reply.percent + '%.';
        return;
      }
      if (reply.type === 'error') {
        unavailable();
        return;
      }
      finishWorker();
      if (!state.confirmed) {
        if (!state.cropEdited && reply.crop) crop.value = reply.crop;
        if (!state.stageEdited && reply.stage) stage.value = reply.stage;
      }
      const stageLabel = reply.stage ? stage.querySelector('[value="' + reply.stage + '"]').textContent.toLowerCase() : '';
      if (reply.crop && stageLabel) {
        note.textContent = 'AI sees a likely tomato bed, ' + stageLabel + '. Check the suggested values.';
      } else if (reply.crop) {
        note.textContent = 'AI sees a likely tomato bed. Choose the growth stage yourself.';
      } else {
        note.textContent = 'The photo model did not find a clear match. Confirm the crop and stage yourself.';
      }
    });
    worker.postMessage({pixels: data.data, width: data.width, height: data.height}, [data.data.buffer]);
  } catch {
    unavailable();
  }
}

async function loadPhoto(file = null) {
  const revision = ++state.photo;
  finishWorker();
  const status = get('photo-status');
  status.textContent = 'Opening the photo…';
  const url = file ? URL.createObjectURL(file) : sampleURL.href;
  const image = new Image();
  try {
    image.src = url;
    await image.decode();
    if (revision !== state.photo) return;
    cancelMarking();
    state.image = image;
    state.demo = file === null;
    state.cropEdited = false;
    state.stageEdited = false;
    get('sample').hidden = state.demo;
    get('photo-badge').textContent = state.demo ? 'Sample photo' : 'Your photo';
    get('vision-note').textContent = state.demo
      ? 'Example reading from the sample photo. Use Run photo AI to try the browser model.'
      : 'Looking at your photo. The crop and stage wait for your confirmation.';
    crop.value = state.demo ? 'tomato' : '';
    stage.value = state.demo ? 'mid' : '';
    get('marker-width').value = state.demo ? 30 : '';
    get('marker-length').value = state.demo ? 30 : '';
    get('measure-panel').open = !state.demo;
    if (state.demo) {
      state.marks = {marker: normalizeSample(sampleMarks.marker), bed: normalizeSample(sampleMarks.bed)};
      for (const [id, value] of Object.entries({'tank-start': 145, capacity: 500, reserve: 0, method: 0.9, refill: 0, 'refill-day': 5, roof: 0, soil: 0})) {
        get(id).value = value;
      }
      setSampleWeather();
      status.textContent = 'Green marks the bed. Pink marks the 30 cm reference.';
    } else {
      state.marks = detectPhotoFeatures(image);
      const markerClue = state.marks.marker.length ? 'Pink reference detected. Enter its measured sides.' : 'Mark a measured reference or enter the bed area.';
      status.textContent = state.marks.bed.length ? 'Green shows a suggested outline. Check it against the bed edges. ' + markerClue : markerClue;
      get('tank-start').value = '';
      get('capacity').value = '';
    }
    const scale = Math.min(1, 1100 / Math.max(image.naturalWidth, image.naturalHeight));
    canvas.width = Math.round(image.naturalWidth * scale);
    canvas.height = Math.round(image.naturalHeight * scale);
    paintPhoto();
    recalculateArea();
    get('bed-error').textContent = '';
    if (!state.demo) startVision();
  } catch {
    if (revision === state.photo) status.textContent = 'This photo could not be opened. Try a JPG or PNG file.';
  } finally {
    if (file) URL.revokeObjectURL(url);
  }
}

function setSampleWeather() {
  state.weatherRequest += 1;
  state.weatherMode = 'sample';
  state.weather = sampleWeather();
  get('weather-status').textContent = 'Sample weather · illustrative rain and reference evapotranspiration.';
  get('demo-weather').hidden = true;
  get('live').disabled = false;
  updateForecast();
}

async function loadLiveWeather() {
  const revision = ++state.weatherRequest;
  const location = locations[get('locality').value];
  const button = get('live');
  const status = get('weather-status');
  button.disabled = true;
  status.textContent = 'Loading the seven-day forecast near ' + location.name + '…';
  try {
    const days = await fetchWeather(location);
    if (revision !== state.weatherRequest) return;
    state.weatherMode = 'live';
    state.weather = days;
    const fetched = new Intl.DateTimeFormat('en-TT', {
      timeZone: 'America/Port_of_Spain', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'
    }).format(new Date());
    status.textContent = 'Open-Meteo near ' + location.name + ' · fetched ' + fetched + ' AST.';
    get('demo-weather').hidden = false;
    updateForecast();
  } catch {
    if (revision === state.weatherRequest) {
      status.textContent = state.weatherMode === 'live'
        ? 'Weather refresh failed. The previous forecast for this locality is still shown.'
        : 'Live weather unavailable. The forecast uses sample weather.';
    }
  } finally {
    if (revision === state.weatherRequest) button.disabled = false;
  }
}

function readPlan() {
  const values = {
    start: get('tank-start').valueAsNumber,
    capacity: get('capacity').valueAsNumber,
    reserve: get('reserve').valueAsNumber,
    efficiency: Number(get('method').value),
    refill: get('refill').valueAsNumber,
    refillDay: Number(get('refill-day').value),
    roof: get('roof').valueAsNumber,
    soil: get('soil').valueAsNumber
  };
  if (!get('tank-form').checkValidity()) return {error: 'Enter a valid tank level, capacity and water settings.'};
  if (values.start > values.capacity || values.reserve > values.capacity) {
    return {error: 'Water in the tank and the reserve must each fit within the tank capacity.'};
  }
  return {...state.confirmed, ...values};
}

function updateForecast() {
  const plan = state.confirmed && readPlan();
  state.results = plan && !plan.error ? {
    plan,
    main: simulateTank(state.weather, plan),
    dry: simulateTank(state.weather, plan, true)
  } : null;
  get('tank-error').textContent = plan?.error || '';
  renderForecast();
  renderReport();
}

function confirmBed(event) {
  event.preventDefault();
  if (crop.value !== 'tomato') {
    get('bed-error').textContent = 'This version estimates water for tomato. Choose tomato to use the sample bed.';
    return;
  }
  get('bed-error').textContent = '';
  state.confirmed = {area: area.valueAsNumber, stage: stage.value};
  setReviewBadge(true);
  updateForecast();
  get('forecast').scrollIntoView({block: 'start', behavior: 'smooth'});
  if (!state.results) get('tank-start').focus({preventScroll: true});
}

function addCells(tbody, values, short = false) {
  const row = tbody.insertRow();
  if (short) row.className = 'short';
  for (const value of values) row.insertCell().textContent = value;
}

function renderForecast() {
  const result = state.results;
  const empty = get('result-empty');
  get('weather-badge').textContent = state.weatherMode === 'live' ? 'Live weather' : 'Sample weather';
  empty.hidden = Boolean(result);
  get('result-content').hidden = !result;
  if (!result) {
    empty.firstElementChild.textContent = state.confirmed
      ? 'Enter the water in your tank and its capacity to calculate the forecast.'
      : 'Confirm the bed to see the first day your tank may fall short.';
    return;
  }
  const days = result[state.scenario];
  const summary = summarize(days);
  const summaryCard = get('result-summary');
  const heading = document.createElement('strong');
  const detail = document.createElement('p');
  if (summary.first >= 0) {
    const first = days[summary.first];
    heading.textContent = 'Short on day ' + (summary.first + 1) + ' · ' + formatDay(first.date);
    detail.textContent = formatLitres(first.short) + ' missing that day. ' + formatLitres(summary.gap) + ' in total over seven days.';
  } else {
    heading.textContent = 'Water lasts all seven days';
    detail.textContent = formatLitres(summary.left) + ' of usable water left after the last day.';
  }
  summaryCard.replaceChildren(heading, detail);

  const max = Math.max(1, result.plan.start - result.plan.reserve, ...result.main.map((day) => day.left), ...result.dry.map((day) => day.left));
  const chart = get('day-chart');
  const table = get('days-body');
  chart.replaceChildren();
  table.replaceChildren();
  for (const day of days) {
    const short = isShort(day.short);
    const column = document.createElement('div');
    column.className = 'chart-day' + (short ? ' short' : '');
    const track = document.createElement('div');
    track.className = 'chart-track';
    track.setAttribute('aria-hidden', 'true');
    const bar = document.createElement('div');
    bar.className = 'chart-bar';
    bar.style.height = 100 * day.left / max + '%';
    track.append(bar);
    const date = document.createElement('span');
    date.className = 'chart-date';
    date.textContent = formatDay(day.date);
    const amount = document.createElement('span');
    amount.textContent = short ? 'Short' : formatLitres(day.left);
    amount.setAttribute('aria-label', short ? formatLitres(day.short) + ' short' : formatLitres(day.left) + ' left');
    column.append(track, date, amount);
    chart.append(column);
    addCells(table, [date.textContent, day.rain.toFixed(1) + ' mm', ...[day.added, day.needed, day.left, day.short].map(formatLitres)], short);
  }
}

function renderReport() {
  const include = get('include-report');
  include.disabled = !state.results;
  const scenarios = state.results && include.checked ? ['main', 'dry'].map((name) => summarize(state.results[name])) : null;
  const locality = locations[get('locality').value];
  const dates = state.weather.map(({date}) => formatDay(date));
  get('report-dates').textContent = dates[0] + ' to ' + dates.at(-1) + ' · Rain plus planned refills / dry plus missed refills';
  state.report = weeklyPreview(locality.area, scenarios);
  const body = get('report-body');
  body.replaceChildren();
  for (const row of state.report) {
    addCells(body, [row.area, row.growers, row.short.join(' / '),
      row.gaps.map(formatLitres).join(' / '), row.first.map((index) => dates[index]).join(' / ')]);
  }
  get('report-note').textContent = scenarios
    ? 'Sample growers plus your forecast in ' + locality.area + '. Preview data stays on this device.'
    : 'Sample growers and illustrative areas. Preview data stays on this device.';
}

function downloadReport() {
  const fields = ['Report type', 'Preview contribution selected', 'First day', 'Last day', 'Reporting area', 'Growers', 'Short rain', 'Short dry', 'Litres rain', 'Litres dry', 'First shortfall rain', 'First shortfall dry'];
  const days = state.weather.map(({date}) => date);
  const included = Boolean(state.results && get('include-report').checked);
  const rows = state.report.map((row) => [
    'SIMULATED', included ? 'Yes' : 'No', days[0], days.at(-1), row.area, row.growers, ...row.short,
    ...row.gaps.map((gap) => Math.round(gap)), ...row.first.map((index) => days[index])
  ]);
  const csv = [fields, ...rows].map((row) => row.join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], {type: 'text/csv;charset=utf-8'}));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'wasa-irrigation-preview-' + days[0] + '.csv';
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

get('photo-input').addEventListener('change', (event) => {
  const file = event.currentTarget.files[0];
  if (file) loadPhoto(file);
  event.currentTarget.value = '';
});
get('sample').addEventListener('click', () => loadPhoto());
get('scan').addEventListener('click', startVision);
for (const button of document.querySelectorAll('[data-mark]')) {
  button.addEventListener('click', () => startMarking(button.dataset.mark));
}
get('cancel-mark').addEventListener('click', () => {
  cancelMarking();
  get('photo-status').textContent = 'Corner marking cancelled.';
});
canvas.addEventListener('click', markCorner);
for (const id of ['marker-width', 'marker-length']) get(id).addEventListener('input', recalculateArea);
crop.addEventListener('change', () => {
  state.cropEdited = true;
  invalidateBed();
});
stage.addEventListener('change', () => {
  state.stageEdited = true;
  invalidateBed();
});
area.addEventListener('input', () => {
  get('area-source').textContent = 'Entered area';
  invalidateBed();
});
get('bed-form').addEventListener('submit', confirmBed);
get('tank-form').addEventListener('submit', (event) => {
  event.preventDefault();
  updateForecast();
});
get('tank-form').addEventListener('input', (event) => {
  if (event.target.id !== 'locality') updateForecast();
});
get('locality').addEventListener('change', setSampleWeather);
get('live').addEventListener('click', loadLiveWeather);
get('demo-weather').addEventListener('click', setSampleWeather);
for (const button of document.querySelectorAll('[data-scenario]')) {
  button.addEventListener('click', () => {
    state.scenario = button.dataset.scenario;
    for (const option of document.querySelectorAll('[data-scenario]')) {
      option.setAttribute('aria-pressed', String(option === button));
    }
    renderForecast();
  });
}
get('include-report').addEventListener('change', renderReport);
get('report-download').addEventListener('click', downloadReport);
renderReport();
loadPhoto();
