const modelId = 'Xenova/clip-vit-base-patch32';
const cropLabels = ['tomato plants growing in a garden bed', 'other plants or an empty garden bed', 'an indoor or unrelated scene'];
const stages = {
  'small recently transplanted tomato seedlings with only a few leaves': 'initial',
  'vegetative or flowering tomato plants without visible tomatoes': 'development',
  'full tomato plants with clearly visible fruit on the branches': 'mid',
  'late season tomato plants with sparse aging leaves and remaining fruit': 'late',
  'tomato plants at an unclear growth stage': ''
};
let classifier;

async function init() {
  const {pipeline, env, RawImage} = await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1');
  env.allowLocalModels = false;
  env.backends.onnx.wasm.numThreads = 1;
  const classify = await pipeline('zero-shot-image-classification', modelId, {
    device: 'wasm',
    dtype: 'q8',
    progress_callback: (event) => {
      if (event.status === 'progress' && event.file?.endsWith('.onnx') && Number.isFinite(event.progress)) {
        self.postMessage({type: 'progress', file: event.file.split('/').at(-1), percent: Math.round(event.progress)});
      }
    }
  });
  return {classify, RawImage};
}

self.addEventListener('message', async ({data}) => {
  try {
    classifier ??= init();
    const {classify, RawImage} = await classifier;
    const image = new RawImage(data.pixels, data.width, data.height, 4);
    const crops = await classify(image, cropLabels);
    const best = crops[0];
    const tomatoSuggested = best.label === cropLabels[0] && best.score >= 0.54;
    if (!tomatoSuggested) {
      self.postMessage({type: 'result', crop: '', stage: ''});
      return;
    }
    const possibilities = await classify(image, Object.keys(stages));
    const [first, second] = possibilities;
    const stage = first.score >= 0.36 && first.score - second.score >= 0.07 ? stages[first.label] : '';
    self.postMessage({type: 'result', crop: 'tomato', stage});
  } catch {
    classifier = undefined;
    self.postMessage({type: 'error'});
  }
});
