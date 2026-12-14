"""InstaNotes Whisper worker.

Transcribes audio files that the InstaNotes API has already written to the shared /work
volume. One transcription at a time (the GTX 1650 is shared with other services); the model
unloads after a quiet period so it does not hold GPU memory all day. If the GPU runs out of
memory, the same request is retried on the CPU.

Every model operation (load, transcribe, unload) runs on ONE dedicated thread. CTranslate2 can
deadlock when a CUDA model is freed from a different thread than the one that created it
(seen 2026-12-15: the idle unloader hung while holding the lock).
"""

import gc
import logging
import os
import threading
import time
from concurrent.futures import ThreadPoolExecutor

from fastapi import FastAPI, HTTPException
from faster_whisper import WhisperModel
from pydantic import BaseModel

MODEL = os.getenv("WHISPER_MODEL", "small")
DEVICE = os.getenv("WHISPER_DEVICE", "cuda")
COMPUTE = os.getenv("WHISPER_COMPUTE_TYPE", "float16")
CPU_COMPUTE = os.getenv("WHISPER_CPU_COMPUTE_TYPE", "int8")
CPU_THREADS = int(os.getenv("WHISPER_CPU_THREADS", "4"))
BEAM = int(os.getenv("WHISPER_BEAM_SIZE", "5"))
IDLE_UNLOAD = int(os.getenv("WHISPER_IDLE_UNLOAD_SECONDS", "600"))
WORK_DIR = os.path.realpath(os.getenv("WORK_DIR", "/work"))

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("instanotes-worker")

app = FastAPI(title="InstaNotes Whisper worker")
gpu = ThreadPoolExecutor(max_workers=1, thread_name_prefix="whisper")
state = {"model": None, "device": None, "last_used": 0.0, "jobs": 0, "busy": False}


class TranscribeRequest(BaseModel):
    path: str


def _load(device: str) -> None:
    compute = COMPUTE if device == "cuda" else CPU_COMPUTE
    log.info("loading whisper %s on %s (%s)", MODEL, device, compute)
    state["model"] = WhisperModel(MODEL, device=device, compute_type=compute, cpu_threads=CPU_THREADS)
    state["device"] = device


def _unload() -> None:
    if state["model"] is not None:
        log.info("unloading whisper model from %s", state["device"])
    state["model"] = None
    state["device"] = None
    gc.collect()


def _is_gpu_error(error: Exception) -> bool:
    text = str(error).lower()
    return any(s in text for s in ("out of memory", "cuda", "cublas", "cudnn"))


def _run(path: str) -> dict:
    model = state["model"]
    segments, info = model.transcribe(
        path,
        beam_size=BEAM,
        vad_filter=True,
        condition_on_previous_text=False,
    )
    kept = []
    for seg in segments:  # transcription happens while iterating
        text = seg.text.strip()
        if not text:
            continue
        # Whisper's own "this was not speech" signal: likely silence/music hallucination.
        if seg.no_speech_prob > 0.6 and seg.avg_logprob < -1.0:
            continue
        kept.append({"start": round(seg.start, 2), "end": round(seg.end, 2), "text": text})
    words = sum(len(s["text"].split()) for s in kept)
    has_speech = words >= 3
    return {
        "language": info.language if has_speech else None,
        "language_probability": round(info.language_probability, 3) if has_speech else None,
        "duration": round(info.duration, 2),
        "has_speech": has_speech,
        "segments": kept if has_speech else [],
        "device": state["device"],
    }


def _transcribe_on_gpu_thread(path: str) -> dict:
    state["busy"] = True
    started = time.time()
    try:
        if state["model"] is None:
            try:
                _load(DEVICE)
            except Exception as error:  # GPU busy/unavailable: use the CPU
                if DEVICE == "cpu":
                    raise
                log.warning("GPU load failed (%s); falling back to CPU", error)
                _load("cpu")
        try:
            result = _run(path)
        except Exception as error:
            if state["device"] != "cuda" or not _is_gpu_error(error):
                raise
            log.warning("GPU transcription failed (%s); retrying on CPU", error)
            _unload()
            _load("cpu")
            result = _run(path)
    finally:
        state["last_used"] = time.time()
        state["busy"] = False
    state["jobs"] += 1
    log.info(
        "transcribed %s on %s in %.1fs: %ss audio, lang=%s, speech=%s, %d segments",
        os.path.basename(os.path.dirname(path)),
        result["device"],
        time.time() - started,
        result["duration"],
        result["language"],
        result["has_speech"],
        len(result["segments"]),
    )
    return result


@app.post("/transcribe")
def transcribe(req: TranscribeRequest) -> dict:
    path = os.path.realpath(req.path)
    if not path.startswith(WORK_DIR + os.sep):
        raise HTTPException(400, "path must be inside the work directory")
    if not os.path.isfile(path):
        raise HTTPException(404, "audio file not found")
    try:
        return gpu.submit(_transcribe_on_gpu_thread, path).result()
    except Exception as error:
        log.exception("transcription failed for %s", path)
        raise HTTPException(500, f"transcription failed: {error}") from error


@app.get("/health")
def health() -> dict:
    return {
        "ok": True,
        "model": MODEL,
        "configured_device": DEVICE,
        "loaded_on": state["device"],
        "jobs": state["jobs"],
        "busy": state["busy"],
    }


def _unload_if_idle() -> None:
    # Runs on the GPU thread, after any queued transcriptions, so it never races one.
    if state["model"] is not None and time.time() - state["last_used"] >= IDLE_UNLOAD:
        _unload()


def _idle_unloader() -> None:
    while True:
        time.sleep(30)
        if state["model"] is not None and time.time() - state["last_used"] >= IDLE_UNLOAD:
            gpu.submit(_unload_if_idle)


threading.Thread(target=_idle_unloader, daemon=True).start()
