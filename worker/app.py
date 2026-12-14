"""InstaNotes Whisper worker.

Transcribes audio files that the InstaNotes API has already written to the shared /work
volume. One transcription at a time (the GTX 1650 is shared with other services); the model
unloads after a quiet period so it does not hold GPU memory all day. If the GPU runs out of
memory, the same request is retried on the CPU.
"""

import gc
import logging
import os
import threading
import time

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
lock = threading.Lock()
state = {"model": None, "device": None, "last_used": 0.0, "jobs": 0}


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


@app.post("/transcribe")
def transcribe(req: TranscribeRequest) -> dict:
    path = os.path.realpath(req.path)
    if not path.startswith(WORK_DIR + os.sep):
        raise HTTPException(400, "path must be inside the work directory")
    if not os.path.isfile(path):
        raise HTTPException(404, "audio file not found")

    with lock:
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
        except HTTPException:
            raise
        except Exception as error:
            log.exception("transcription failed for %s", path)
            raise HTTPException(500, f"transcription failed: {error}") from error
        finally:
            state["last_used"] = time.time()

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


@app.get("/health")
def health() -> dict:
    return {
        "ok": True,
        "model": MODEL,
        "configured_device": DEVICE,
        "loaded_on": state["device"],
        "jobs": state["jobs"],
        "busy": lock.locked(),
    }


def _idle_unloader() -> None:
    while True:
        time.sleep(30)
        if state["model"] is None or time.time() - state["last_used"] < IDLE_UNLOAD:
            continue
        if lock.acquire(blocking=False):
            try:
                _unload()
            finally:
                lock.release()


threading.Thread(target=_idle_unloader, daemon=True).start()
