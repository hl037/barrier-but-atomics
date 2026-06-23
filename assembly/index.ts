@external("env", "w")
declare const w: i32;

// --- Minimal memory layout ---
const SREG_W:       usize = 0;   // i32 : number of workers
const SREG_CNT:     usize = 4;   // i32 : barrier counter  (atomic)
const SREG_EPOCH:   usize = 8;   // i32 : barrier epoch    (atomic)
const SREG_CMD:     usize = 12;  // i32 : command (-1 = stop)
const SREG_W0_ITER: usize = 16;  // i32 : w0 current iteration (atomic, debug)
const READY_BASE:   usize = 256; // i32[W] : result slot per worker

const CMD_TEST_BARRIER_PING: i32 = 0;

function W(): i32 {
  return atomic.load<i32>(SREG_W);
}

function barrierSync(): void {
  const total = W();
  const epoch = atomic.load<i32>(SREG_EPOCH);
  const prev  = i32.atomic.rmw.add(SREG_CNT, 1);
  const count = prev + 1;

  if (count < total) {
    while (atomic.wait<i32>(SREG_EPOCH, epoch, -1) === AtomicWaitResult.TIMED_OUT) {}
  } else {
    atomic.store<i32>(SREG_CNT, 0);
    atomic.store<i32>(SREG_EPOCH, ~epoch);
    atomic.notify(SREG_EPOCH, i32.MAX_VALUE);
  }
}

function cmdTestBarrierPing(): void {
  const wId   = w;
  const total = W();
  const ready = READY_BASE;

  if (wId === 0) memory.fill(ready, 0, total * 4);
  barrierSync();

  for (let i: i32 = 0; i < 10000; ++i) {
    barrierSync();

    store<i32>(ready + wId * 4, i);

    if (wId === 0) {
      atomic.store<i32>(SREG_W0_ITER, i);
    } else {
      const w0i = atomic.load<i32>(SREG_W0_ITER);
      if (w0i - i >= 2 || i - w0i >= 2) {
        unreachable();
      }
    }
  }
  barrierSync();
}

export function exec_cmd(): void {
  const cmd = load<i32>(SREG_CMD);
  if (cmd === CMD_TEST_BARRIER_PING) cmdTestBarrierPing();
}

export function barrier_sync(): void {
  barrierSync();
}

export function workerLoop(): void {
  while (true) {
    barrierSync();
    const cmd = load<i32>(SREG_CMD);
    if (cmd < 0) break;
    exec_cmd();
  }
}
