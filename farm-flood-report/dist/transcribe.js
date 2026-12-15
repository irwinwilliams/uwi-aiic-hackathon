let model;

self.onmessage = async ({ data: waveform }) => {
  try {
    self.postMessage({ status: 'Loading the speech model. The first download can take a minute.' });
    if (!model) {
      const { env, pipeline } = await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1');
      env.allowLocalModels = false;
      env.backends.onnx.wasm.numThreads = 1;
      model = await pipeline('automatic-speech-recognition', 'Xenova/whisper-tiny.en', {
        device: 'wasm',
        dtype: 'q8',
      });
    }
    self.postMessage({ status: 'Transcribing the recording on this device…' });
    const result = await model(waveform, { chunk_length_s: 24, stride_length_s: 4 });
    self.postMessage({ text: result.text.trim() });
  } catch {
    self.postMessage({ error: 'The speech model could not run here. You can type or paste the transcript below.' });
  }
};
