let wasm = null;
let workerId = -1;

self.onmessage = async (e) => {
  const { type, id, memory } = e.data;

  if (type === 'init') {
    workerId = id;
    try {
      const { instance } = await WebAssembly.instantiateStreaming(
        fetch(new URL('./dist/barrier.wasm', import.meta.url)),
        { env: { memory, w: new WebAssembly.Global({ value: 'i32', mutable: false }, id) } },
      );
      wasm = instance.exports;
      self.postMessage({ type: 'ready', id });
    } catch (err) {
      self.postMessage({ type: 'error', id, message: String(err) });
    }

  } else if (type === 'start') {
    // Workers 1..W-1: enter blocking loop
    try {
      wasm.workerLoop();
    } catch (err) {
      self.postMessage({ type: 'error', id: workerId, message: String(err) });
      return;
    }
    self.postMessage({ type: 'stopped', id: workerId });

  } else if (type === 'cmd') {
    // Worker 0: cross the command barrier then execute
    try {
      wasm.barrier_sync();
      wasm.exec_cmd();
    } catch (err) {
      self.postMessage({ type: 'error', id: workerId, message: String(err) });
      return;
    }
    self.postMessage({ type: 'cmd_done' });
  }
};
