import { reconstructTerrain } from './terrain-math.mjs';

const labels = [
  'board corner 1', 'board corner 2', 'board corner 3', 'board corner 4',
  'plot back left', 'plot back right', 'plot front right', 'plot front left',
];

function paint(photo, cursor) {
  const { image, marks, canvas } = photo;
  const context = canvas.getContext('2d');
  const { width, height } = canvas;
  const markerSize = Math.max(16, width / 42);
  context.drawImage(image, 0, 0, width, height);
  marks.forEach(([x, y], i) => {
    const centerX = x * width;
    const centerY = y * height;
    context.beginPath();
    context.arc(centerX, centerY, markerSize / 2, 0, Math.PI * 2);
    context.fillStyle = i < 4 ? '#153c74' : '#17573b';
    context.strokeStyle = '#fff';
    context.lineWidth = 2;
    context.fill();
    context.stroke();
    context.fillStyle = '#fff';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.font = 'bold ' + Math.round(markerSize * 0.65) + 'px system-ui';
    context.fillText(i < 4 ? String(i + 1) : 'ABCD'[i - 4], centerX, centerY);
  });
  if (cursor) {
    const [x, y] = [cursor[0] * width, cursor[1] * height];
    context.strokeStyle = '#fff';
    context.lineWidth = 4;
    context.strokeRect(x - 8, y - 8, 16, 16);
    context.strokeStyle = '#000';
    context.lineWidth = 2;
    context.strokeRect(x - 8, y - 8, 16, 16);
  }
}

function readPhoto(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('This image could not be opened. Take a new photo or choose a JPEG or PNG.'));
    };
    image.src = url;
  });
}

function photoPanel(parent, index, onChange) {
  const letter = 'AB'[index];
  const card = document.createElement('section');
  card.className = 'photo-card';
  card.innerHTML = `
    <h3>Photo ${letter}</h3>
    <div class="photo-buttons">
      <label class="file-button">Take photo<input type="file" accept="image/*" capture="environment" aria-label="Take photo ${letter}"></label>
      <label class="file-button">Choose photo<input type="file" accept="image/*" aria-label="Choose photo ${letter}"></label>
    </div>
    <div class="photo-image" hidden><canvas tabindex="0" aria-label="Mark photo ${letter}. Use the arrow keys to move the cursor and Enter to place a point."></canvas></div>
    <p class="photo-progress" role="status">Add a photo to start marking.</p>
    <div class="photo-tools">
      <button type="button" class="text-button photo-zoom" aria-pressed="false" hidden>Zoom photo</button>
      <button type="button" class="text-button photo-undo" hidden>Undo last point</button>
    </div>
  `;
  parent.append(card);
  const canvas = card.querySelector('canvas');
  const progress = card.querySelector('.photo-progress');
  const imageArea = canvas.parentElement;
  const zoom = card.querySelector('.photo-zoom');
  const undo = card.querySelector('.photo-undo');
  const photo = { image: null, marks: [], canvas };
  let request = 0;
  let cursor = [0.5, 0.5];

  function update(keyboard = false) {
    undo.hidden = photo.marks.length === 0;
    progress.textContent = photo.marks.length === labels.length
      ? 'All 8 points marked.'
      : 'Mark ' + labels[photo.marks.length] + ' (' + (photo.marks.length + 1) + ' of 8).';
    paint(photo, keyboard ? cursor : null);
    onChange();
  }

  for (const input of card.querySelectorAll('input')) {
    input.addEventListener('change', async () => {
      const file = input.files[0];
      input.value = '';
      if (!file) return;
      const current = ++request;
      progress.textContent = 'Opening photo…';
      try {
        const image = await readPhoto(file);
        if (request !== current) return;
        Object.assign(photo, { image, width: image.naturalWidth, height: image.naturalHeight, marks: [] });
        const reduction = Math.min(1, 1400 / Math.max(photo.width, photo.height));
        canvas.width = Math.round(photo.width * reduction);
        canvas.height = Math.round(photo.height * reduction);
        imageArea.hidden = false;
        zoom.hidden = false;
        setZoom(false);
        cursor = [0.5, 0.5];
        update();
      } catch (error) {
        if (request === current) progress.textContent = error.message;
      }
    });
  }

  function setZoom(on) {
    imageArea.classList.toggle('is-zoomed', on);
    zoom.setAttribute('aria-pressed', on);
    zoom.textContent = on ? 'Fit photo' : 'Zoom photo';
    if (on) {
      const point = photo.marks.at(-1) ?? [0.5, 0.5];
      imageArea.scrollLeft = canvas.offsetWidth * point[0] - imageArea.clientWidth / 2;
      imageArea.scrollTop = canvas.offsetHeight * point[1] - imageArea.clientHeight / 2;
    }
  }

  zoom.addEventListener('click', () => setZoom(zoom.getAttribute('aria-pressed') === 'false'));

  function addMark(point, keyboard = false) {
    if (!photo.image || photo.marks.length >= labels.length) return;
    photo.marks.push(point);
    update(keyboard);
  }

  canvas.addEventListener('click', event => {
    const rect = canvas.getBoundingClientRect();
    addMark([(event.clientX - rect.left) / rect.width, (event.clientY - rect.top) / rect.height]);
  });
  canvas.addEventListener('focus', () => { if (photo.image) paint(photo, cursor); });
  canvas.addEventListener('blur', () => { if (photo.image) paint(photo); });
  canvas.addEventListener('keydown', event => {
    const direction = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (direction) {
      event.preventDefault();
      const step = event.shiftKey ? 0.035 : 0.006;
      cursor = cursor.map((value, i) => Math.max(0, Math.min(1, value + direction[i] * step)));
      paint(photo, cursor);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      addMark(cursor, true);
    }
  });
  undo.addEventListener('click', () => {
    photo.marks.pop();
    update();
  });
  return photo;
}

export function initializePhotoMeasurement(onEstimate) {
  const parent = document.getElementById('photo-pair');
  const status = document.getElementById('photo-status');
  const details = document.getElementById('photo-measurement');
  const button = document.getElementById('estimate');
  const photos = [0, 1].map(index => photoPanel(parent, index, () => {
    status.textContent = 'Photos stay on this device.';
    status.classList.remove('error');
  }));
  button.addEventListener('click', () => {
    const dimensions = ['board-width', 'board-depth'].map(id => document.getElementById(id));
    const measured = dimensions.map(field => field.valueAsNumber);
    const invalid = dimensions.find(field => !field.value || !field.validity.valid);
    try {
      if (invalid) {
        invalid.focus();
        throw new Error('Enter the measured board width and depth, each between 0.2 and 4 metres.');
      }
      const terrain = reconstructTerrain(photos, ...measured);
      onEstimate(terrain);
      status.textContent = 'Terrain estimate applied. Reopen these photos to correct a point.';
      status.classList.remove('error');
      details.open = false;
      document.getElementById('view-title').scrollIntoView({ block: 'start' });
    } catch (error) {
      status.textContent = error.message;
      status.classList.add('error');
    }
  });
}
