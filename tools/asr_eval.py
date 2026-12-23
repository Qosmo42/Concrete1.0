"""V4 Speech-to-Text test-set recorder and WER/RTF evaluator (dev-only tool).

Helps record a 30-clip sales and support dataset (10 English, 10 Hindi, 10 Hinglish)
as 16 kHz mono 16-bit PCM WAV files paired with reference ``.txt`` transcripts under
``data/asr_eval/{english,hindi,hinglish}/``, then runs Silero VAD + Vosk via
``tools/replay.py`` and computes WER (before & after Hinglish normalizer), RTF,
and top 20 recognition errors using ``jiwer``.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import platform
import re
import sys
import tempfile
import threading
import time
import wave
from collections import Counter
from datetime import datetime
from pathlib import Path
from typing import Any

import jiwer
import numpy as np
import psutil
import pyaudiowpatch as pyaudio

APP_DIR = Path(__file__).resolve().parent.parent
if str(APP_DIR) not in sys.path:
    sys.path.insert(0, str(APP_DIR))

from occi.audio.capture import AudioStreamWorker  # noqa: E402
from occi.audio.devices import resolve_input_device  # noqa: E402
from occi.audio.resample import AudioResampler, compute_rms_and_peak  # noqa: E402
from occi.config import load_config  # noqa: E402
from occi.events import AudioFrame  # noqa: E402
from occi.intelligence.llm_engine import LocalLlmEngine  # noqa: E402
from occi.system.offline_guard import install_offline_guard  # noqa: E402
from tools.asr_metrics import (  # noqa: E402
    bootstrap_ratio_ci,
    collect_alignment_errors,
    compute_char_edits,
    compute_latency_summary,
    compute_word_edits,
    discover_eval_clips,
    load_pack_entity_vocab,
    score_clip_entities,
    summarize_entity_metrics,
)
from tools.replay import run_replay  # noqa: E402

EVAL_DIR = APP_DIR / "data" / "asr_eval"

# 30 sales and support role-play clips (~25-40 seconds spoken aloud each).
ASR_ROLEPLAY_SCRIPTS: dict[str, list[dict[str, str]]] = {
    "english": [
        {
            "id": "clip_01",
            "role": "Sales (Other - Existing Card)",
            "text": (
                "Hello, I already have an HDFC credit card that I have been using for three years, "
                "so I really do not need another credit card right now. "
                "Unless your rewards card gives much better value without a heavy annual fee, "
                "why should I go through another application and KYC process?"
            ),
        },
        {
            "id": "clip_02",
            "role": "Sales (You - Value Discovery)",
            "text": (
                "I completely understand your point. May I ask which benefits you value most "
                "on your current card, whether it is dining cashback, airport lounge access, or fuel savings? "
                "That helps me tell you honestly whether our card adds real value or not, "
                "with zero joining fee in the first year."
            ),
        },
        {
            "id": "clip_03",
            "role": "Sales (Other - Annual Fee Concern)",
            "text": (
                "Your platinum plan sounds good on paper, but the annual fee looks too expensive for my monthly budget. "
                "Also, I want to know clearly if there are any hidden charges, late payment penalties, "
                "or extra GST fees that show up unexpectedly on the monthly billing statement."
            ),
        },
        {
            "id": "clip_04",
            "role": "Sales (You - Fee Waiver & Disclosure)",
            "text": (
                "Thank you for asking directly. We share the complete schedule of charges upfront in writing "
                "before you submit your application, and we also offer a zero annual fee option if your "
                "yearly card spend stays below the waiver threshold. Every percentage and GST rule is shown clearly."
            ),
        },
        {
            "id": "clip_05",
            "role": "Sales (Other - EMI & Cashback)",
            "text": (
                "Before I decide, can I convert large electronics bills into monthly EMI inside the mobile app? "
                "Also how many reward points do I earn on online shopping and grocery bills, "
                "and how long does digital video KYC approval usually take after submitting PAN details?"
            ),
        },
        {
            "id": "clip_06",
            "role": "Support (Other - Delivery Delay)",
            "text": (
                "Hi, my order number seven four two nine was supposed to arrive three days ago, "
                "and the tracking status has not moved since Tuesday morning. "
                "This was an urgent gift for my family, so please check with the courier partner right away "
                "and give me a realistic delivery date instead of an automated excuse."
            ),
        },
        {
            "id": "clip_07",
            "role": "Support (You - Order Tracking)",
            "text": (
                "I am very sorry your order has been delayed past the expected delivery date. "
                "Thank you for sharing the order ID. Let me check the live courier scan right now, "
                "and if the shipment is stuck at the regional hub, I will raise a priority escalation "
                "and send your ticket number by email."
            ),
        },
        {
            "id": "clip_08",
            "role": "Support (Other - Refund & Double Charge)",
            "text": (
                "I cancelled my subscription last week and my refund is still pending in my bank account. "
                "Even worse, my debit card was charged twice for the exact same checkout transaction yesterday. "
                "Nobody on chat has fixed this billing issue yet, so please verify my refund reference number now."
            ),
        },
        {
            "id": "clip_09",
            "role": "Support (You - Billing Reversal)",
            "text": (
                "I understand how frustrating seeing two charges and waiting for your refund must feel. "
                "Let me confirm your transaction date and invoice number to see if the second entry is a temporary hold "
                "or needs an urgent billing reversal, and I will escalate your pending refund directly to our billing team."
            ),
        },
        {
            "id": "clip_10",
            "role": "Support (Other - Login Error & Cracked Screen)",
            "text": (
                "First, my mobile app keeps crashing every time I open the invoice download page, "
                "and now my account shows temporarily blocked when I try to login from my laptop. "
                "Also, the tablet package I received yesterday had a cracked screen, so please open a replacement pickup ticket."
            ),
        },
    ],
    "hindi": [
        {
            "id": "clip_01",
            "role": "Sales (Other - Existing Card Objection)",
            "text": (
                "नमस्ते मेरे पास पहले से ही एक अच्छा बैंक खाता और पुराना कार्ड मौजूद है "
                "मैं पिछले चार साल से उसी का इस्तेमाल कर रहा हूँ "
                "मुझे समझ नहीं आ रहा कि मुझे दूसरा नया कार्ड क्यों लेना चाहिए "
                "जब तक इसमें कोई बड़ा फायदा न हो तब तक मैं नया आवेदन नहीं करना चाहता"
            ),
        },
        {
            "id": "clip_02",
            "role": "Sales (You - Understanding Needs)",
            "text": (
                "आपकी बात बिल्कुल सही है आप मुझे बता सकते हैं कि अभी आपको अपने पुराने कार्ड में "
                "सबसे ज्यादा क्या पसंद है क्या आप खरीदारी यात्रा या रोजमर्रा के बिल पर बचत चाहते हैं "
                "आपकी जरूरत सुनकर मैं ईमानदारी से बता पाऊँगा कि हमारा विकल्प आपके लिए उपयोगी है या नहीं"
            ),
        },
        {
            "id": "clip_03",
            "role": "Sales (Other - Fee & Charges Concern)",
            "text": (
                "इस योजना का सालाना शुल्क मुझे काफी महंगा लग रहा है "
                "अभी मेरा बजट इतना ज्यादा नहीं है और मैं किसी छिपे हुए खर्च से बचना चाहता हूँ "
                "कृपया साफ साफ बताइए कि इसमें बाद में कोई अतिरिक्त शुल्क या देर से भुगतान पर जुर्माना तो नहीं लगता"
            ),
        },
        {
            "id": "clip_04",
            "role": "Sales (You - Clear Fee Explanation)",
            "text": (
                "आपने बहुत अच्छा सवाल पूछा है हम मंजूरी से पहले ही सारे नियम और शुल्क लिखकर साझा करते हैं "
                "अगर आपका सालाना खर्च तय सीमा से ऊपर रहता है तो सालाना शुल्क माफ हो जाता है "
                "इसके अलावा हमारे पास बिना शुरुआती शुल्क वाला साधारण विकल्प भी उपलब्ध है"
            ),
        },
        {
            "id": "clip_05",
            "role": "Sales (Other - Approval & Documents)",
            "text": (
                "ठीक है अगर मुझे यह सुविधा पसंद आती है तो आवेदन करने की प्रक्रिया क्या होगी "
                "क्या मुझे कोई कागजात घर से बाहर जाकर जमा करने पड़ेंगे या सारा काम मोबाइल से हो जाएगा "
                "और मंजूरी मिलने में आम तौर पर कितने दिन का समय लगता है"
            ),
        },
        {
            "id": "clip_06",
            "role": "Support (Other - Delayed Delivery)",
            "text": (
                "नमस्ते मैंने पिछले हफ्ते एक सामान मंगवाया था लेकिन वह अभी तक मेरे घर नहीं पहुँचा है "
                "तीन दिन पहले ही डिलीवरी होने वाली थी पर अभी तक कोई संदेश या फोन नहीं आया "
                "कृपया जांच करके बताइए कि मेरा पैकेट कहाँ रुका हुआ है और कब तक मिलेगा"
            ),
        },
        {
            "id": "clip_07",
            "role": "Support (You - Delivery Apology)",
            "text": (
                "आपको हुई परेशानी के लिए मुझे बहुत खेद है कृपया अपना क्रमांक बता दीजिए "
                "ताकि मैं अभी कूरियर की ताजा स्थिति जांच सकूँ अगर पैकेट रास्ते में अटका है "
                "तो मैं तुरंत उच्च अधिकारी को भेजकर आपको सही समय की जानकारी दे दूँगा"
            ),
        },
        {
            "id": "clip_08",
            "role": "Support (Other - Refund Pending)",
            "text": (
                "मैंने पाँच दिन पहले अपना ऑर्डर रद्द कर दिया था लेकिन अभी तक मेरे पैसे वापस नहीं आए हैं "
                "ऊपर से कल मेरे खाते से एक ही खरीदारी के लिए दो बार पैसे कट गए हैं "
                "कोई भी सही जवाब नहीं दे रहा है कृपया मुझे तुरंत पक्की जानकारी दीजिए"
            ),
        },
        {
            "id": "clip_09",
            "role": "Support (You - Refund & Security)",
            "text": (
                "मैं समझ सकता हूँ कि पैसे रुकने पर चिंता होना स्वाभाविक है "
                "मैं अभी आपके खाते की जांच करवाकर संदर्भ संख्या साझा करता हूँ "
                "कृपया ध्यान रखें कि फोन पर कभी भी अपना गुप्त पिन या पासवर्ड किसी को न बताएँ "
                "मैं आपकी शिकायत को प्राथमिकता पर दर्ज कर रहा हूँ"
            ),
        },
        {
            "id": "clip_10",
            "role": "Support (Other - Broken Item & Account Block)",
            "text": (
                "कल जो डिब्बा मेरे घर आया उसके अंदर की स्क्रीन टूटी हुई निकली है "
                "मुझे तुरंत इसकी जगह नया सामान चाहिए और साथ ही मेरा खाता भी बंद दिखा रहा है "
                "मैं अंदर जाकर अपनी रसीद भी नहीं देख पा रहा हूँ कृपया मेरी मदद कीजिए"
            ),
        },
    ],
    "hinglish": [
        {
            "id": "clip_01",
            "role": "Sales (Other - Competitor Card)",
            "text": (
                "मेरे पास पहले से ही एचडीएफसी का credit card है और मैं चार साल से वही इस्तेमाल कर रहा हूँ "
                "तो मुझे दूसरा नया credit card लेने की कोई जरूरत नहीं लग रही "
                "जब तक आपके rewards card में कुछ बेहतर discount या cashback न हो मैं नया plan नहीं लूँगा"
            ),
        },
        {
            "id": "clip_02",
            "role": "Sales (You - Card Comparison)",
            "text": (
                "बिलकुल समझ सकता हूँ आपको अपने मौजूदा credit card में सबसे ज्यादा क्या पसंद है "
                "क्या आप ऑनलाइन shopping या travel पर reward points ज्यादा चाहते हैं "
                "अगर आप अपना monthly budget बताएँ तो मैं ईमानदारी से बता सकता हूँ कि हमारा plan कितना फायदेमंद रहेगा"
            ),
        },
        {
            "id": "clip_03",
            "role": "Sales (Other - Joining & Annual Fee)",
            "text": (
                "आपके card की joining fee और annual fee मुझे काफी महँगी लग रही है "
                "अभी मेरा monthly budget इतना नहीं है कि मैं हर साल इतनी बड़ी fee दूँ "
                "यह भी बताइए कि क्या इसमें कोई hidden charge या late fee और GST अलग से जुड़ेगा"
            ),
        },
        {
            "id": "clip_04",
            "role": "Sales (You - Transparency & Zero Fee)",
            "text": (
                "आपने बिल्कुल सही सवाल पूछा हम approval से पहले ही सारी fee और GST की जानकारी लिखित में देते हैं "
                "अगर आपका सालाना खर्च तय सीमा पार करता है तो annual fee माफ हो जाती है "
                "इसके अलावा हमारे पास बिना किसी joining fee वाला plan भी मौजूद है"
            ),
        },
        {
            "id": "clip_05",
            "role": "Sales (Other - EMI & Digital KYC)",
            "text": (
                "अच्छा अगर मैं बड़े bill को monthly EMI में बदलना चाहूँ तो क्या app से हो जाएगा "
                "और मेरा credit limit कितना मिलेगा क्या इसके लिए मुझे PAN card और Aadhaar card "
                "का digital video KYC ऑनलाइन ही पूरा करना होगा"
            ),
        },
        {
            "id": "clip_06",
            "role": "Support (Other - Order Delayed)",
            "text": (
                "नमस्ते मेरा order number अभी तक deliver नहीं हुआ है "
                "तीन दिन पहले मेरी delivery date थी लेकिन tracking number पर कोई नया update नहीं दिख रहा "
                "कृपया जल्दी check करके बताइए कि मेरा package कहाँ अटका है और कब तक मिलेगा"
            ),
        },
        {
            "id": "clip_07",
            "role": "Support (You - Courier Escalation)",
            "text": (
                "माफी चाहता हूँ कि आपका package समय पर नहीं पहुँचा कृपया अपना order ID साझा कीजिए "
                "ताकि मैं अभी courier का live tracking status देख सकूँ "
                "जरूरत पड़ी तो मैं तुरंत ticket ID बनाकर priority escalation भेज दूँगा"
            ),
        },
        {
            "id": "clip_08",
            "role": "Support (Other - Refund & Billing Issue)",
            "text": (
                "मैंने पिछले हफ्ते order cancel किया था पर मेरा refund status अभी तक pending दिखा रहा है "
                "कल गलती से मेरे bank account से एक ही bill के लिए दो बार payment कट गया "
                "कृपया मेरा invoice check करके जल्दी से refund process करवाइए"
            ),
        },
        {
            "id": "clip_09",
            "role": "Support (Other - Login & App Bug)",
            "text": (
                "मैं अपने account में login नहीं कर पा रहा हूँ बार बार error message आ रहा है "
                "और जब भी मैं mobile app पर invoice या receipt खोलता हूँ तो screen crash हो जाती है "
                "कृपया बताइए कि मुझे password reset करना होगा या technical support ticket बनाना पड़ेगा"
            ),
        },
        {
            "id": "clip_10",
            "role": "Support (You - Account & Warranty Fix)",
            "text": (
                "चलिए आपका account सुरक्षित तरीके से खोलते हैं कृपया मुझे अपना password या OTP मत बताइएगा "
                "आप login screen पर password reset वाला link इस्तेमाल कीजिए और बताइए क्या error दिख रहा है "
                "आपके टूटे हुए सामान के लिए मैं तुरंत warranty replacement और pickup का service request दर्ज कर रहा हूँ"
            ),
        },
    ],
}


HELDOUT_CLIP_IDS = ("clip_08", "clip_09", "clip_10")
DEV_CLIP_IDS = tuple(f"clip_{i:02d}" for i in range(1, 8))
_ASCII_PUNCT_RE = re.compile(r"[.,?!:;\"'()\[\]{}\-/]+")


def clean_reference_text(text: str) -> str:
    """Return lowercase reference text with punctuation stripped and spaces normalized."""
    stripped = _ASCII_PUNCT_RE.sub(" ", text.lower())
    return re.sub(r"\s+", " ", stripped).strip()


def clip_split_for_id(clip_id: str) -> str:
    """Map clip_01..clip_07 -> 'dev' and clip_08..clip_10 -> 'heldout'."""
    for held in HELDOUT_CLIP_IDS:
        if clip_id.endswith(held) or held in clip_id:
            return "heldout"
    return "dev"


def _default_clip_metadata(
    *,
    clip_id: str,
    dataset: str,
    speaker_id: str = "unrecorded",
    gender: str = "unknown",
    accent_region: str = "india",
    device: str = "",
    channel: str = "mic",
    snr_db: float | None = None,
    consent_recorded: bool = False,
    duration_seconds: float | None = None,
) -> dict[str, Any]:
    return {
        "clip_id": clip_id,
        "dataset": dataset,
        "split": clip_split_for_id(clip_id),
        "speaker_id": speaker_id,
        "gender": gender,
        "accent_region": accent_region,
        "device": device,
        "channel": channel,
        "snr_db": snr_db,
        "consent_recorded": consent_recorded,
        "duration_seconds": duration_seconds,
    }


def build_heldout_lock(eval_dir: Path = EVAL_DIR) -> Path:
    """Compute SHA-256 checksums for every held-out reference and write ``heldout.lock``."""
    entries: dict[str, str] = {}
    for rel_dir in (
        Path("english"),
        Path("hindi"),
        Path("hinglish"),
        Path("call_other/english"),
        Path("call_other/hindi"),
        Path("call_other/hinglish"),
    ):
        target_dir = eval_dir / rel_dir
        if not target_dir.is_dir():
            continue
        for clip_id in HELDOUT_CLIP_IDS:
            for txt_path in sorted(target_dir.rglob(f"{clip_id}.txt")):
                rel_key = txt_path.relative_to(eval_dir).as_posix()
                digest = hashlib.sha256(txt_path.read_bytes()).hexdigest()
                entries[rel_key] = digest

    lock_path = eval_dir / "heldout.lock"
    payload = {
        "version": 1,
        "notes": "SHA-256 hashes of frozen held-out references (clip_08..clip_10). Never tune on heldout.",
        "files": dict(sorted(entries.items())),
    }
    lock_path.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    return lock_path


def verify_asr_heldout_lock(eval_dir: Path = EVAL_DIR) -> dict[str, str]:
    """Verify every SHA-256 hash listed in ``data/asr_eval/heldout.lock``."""
    lock_path = eval_dir / "heldout.lock"
    if not lock_path.is_file():
        raise RuntimeError(f"Held-out lock missing: {lock_path}")
    data = json.loads(lock_path.read_text(encoding="utf-8"))
    files = data.get("files")
    if not isinstance(files, dict) or not files:
        raise RuntimeError(f"Held-out lock {lock_path} has no entries.")

    verified: dict[str, str] = {}
    for rel_path, expected_hash in files.items():
        target = (eval_dir / rel_path).resolve()
        if not target.is_file():
            raise RuntimeError(f"Held-out reference missing: {rel_path}")
        raw = target.read_bytes()
        actual = hashlib.sha256(raw).hexdigest()
        lf_actual = hashlib.sha256(raw.replace(b"\r\n", b"\n")).hexdigest()
        if expected_hash not in {actual, lf_actual}:
            raise RuntimeError(
                f"Held-out reference checksum mismatch on {rel_path} "
                f"(expected {expected_hash}, got {actual})"
            )
        verified[rel_path] = actual
    return verified


def ensure_scripts(
    overwrite: bool = False,
    eval_dir: Path = EVAL_DIR,
    include_call_other: bool = True,
) -> list[Path]:
    """Write lowercase ``.txt`` scripts, ``.json`` metadata, and ``heldout.lock``."""
    written: list[Path] = []
    targets: list[tuple[str, str, Path, str]] = [
        (lang, lang, eval_dir / lang, "mic") for lang in ASR_ROLEPLAY_SCRIPTS
    ]
    if include_call_other:
        targets.extend(
            (lang, f"call_other/{lang}", eval_dir / "call_other" / lang, "loopback")
            for lang in ASR_ROLEPLAY_SCRIPTS
        )

    for lang, dataset_name, target_dir, channel in targets:
        target_dir.mkdir(parents=True, exist_ok=True)
        for item in ASR_ROLEPLAY_SCRIPTS[lang]:
            txt_path = target_dir / f"{item['id']}.txt"
            if overwrite or not txt_path.exists():
                txt_path.write_text(
                    clean_reference_text(item["text"]) + "\n", encoding="utf-8"
                )
                written.append(txt_path)
            json_path = target_dir / f"{item['id']}.json"
            if overwrite or not json_path.exists():
                json_path.write_text(
                    json.dumps(
                        _default_clip_metadata(
                            clip_id=item["id"],
                            dataset=dataset_name,
                            channel=channel,
                        ),
                        indent=2,
                        ensure_ascii=False,
                    )
                    + "\n",
                    encoding="utf-8",
                )
                written.append(json_path)

    build_heldout_lock(eval_dir)
    return written


def _record_one_wav(
    wav_path: Path,
    device_index: int,
    channels: int,
    in_rate: int,
    pa: pyaudio.PyAudio,
) -> float:
    """Record microphone audio until user presses Enter; save 16 kHz mono int16 WAV."""
    stop_evt = threading.Event()
    chunks: list[bytes] = []
    latest_peak = [0.0]

    def _cb(
        in_data: bytes | None,
        _fc: int,
        _ti: dict[str, float],
        _st: int,
    ) -> tuple[None, int]:
        if in_data and not stop_evt.is_set():
            chunks.append(in_data)
            pcm = np.frombuffer(in_data, dtype=np.int16)
            latest_peak[0] = max(latest_peak[0], compute_rms_and_peak(pcm)[1])
        return (None, pyaudio.paContinue)

    stream = pa.open(
        format=pyaudio.paInt16,
        channels=channels,
        rate=in_rate,
        input=True,
        input_device_index=device_index,
        frames_per_buffer=1024,
        stream_callback=_cb,
    )
    stream.start_stream()
    t0 = time.monotonic()

    def _wait_enter() -> None:
        input()
        stop_evt.set()

    waiter = threading.Thread(target=_wait_enter, daemon=True)
    waiter.start()

    while not stop_evt.is_set():
        elapsed = time.monotonic() - t0
        bar = "#" * int(min(10, round(latest_peak[0] * 20)))
        print(
            f"\r  Recording... {elapsed:5.1f}s (target 20-60s) | peak={latest_peak[0]:.3f} [{bar:<10}]  (Press Enter to stop)",
            end="",
            flush=True,
        )
        latest_peak[0] = 0.0
        stop_evt.wait(0.25)

    print("", flush=True)
    stream.stop_stream()
    stream.close()

    resampler = AudioResampler(in_rate=in_rate, out_rate=16000, in_channels=channels)
    raw_all = b"".join(chunks)
    mono_16k = resampler.process_bytes(raw_all)
    tail = resampler.flush()
    if tail.size > 0:
        mono_16k = np.concatenate((mono_16k, tail)) if mono_16k.size else tail

    wav_path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(wav_path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(16000)
        wf.writeframes(mono_16k.astype(np.int16).tobytes())

    duration_s = mono_16k.size / 16000.0
    return round(duration_s, 2)


def _record_one_loopback_wav(
    wav_path: Path,
    preferred_device: str | None = None,
) -> tuple[float, str]:
    """Capture WASAPI loopback audio via OCCI's ``AudioStreamWorker`` and write 16 kHz WAV."""
    captured: list[np.ndarray] = []
    latest_peak = [0.0]
    saw_real_audio = False

    def _on_frame(frame: AudioFrame) -> None:
        nonlocal saw_real_audio
        if not frame.is_synthetic_silence:
            saw_real_audio = True
        if saw_real_audio:
            captured.append(frame.pcm16.copy())
            latest_peak[0] = max(latest_peak[0], float(frame.peak))

    worker = AudioStreamWorker(
        speaker="other",
        is_loopback=True,
        preferred_device=preferred_device,
        sample_rate=16000,
        chunk_samples=512,
        on_frame=_on_frame,
    )
    stop_evt = threading.Event()

    def _wait_enter() -> None:
        input()
        stop_evt.set()

    worker.start()
    threading.Thread(target=_wait_enter, daemon=True).start()
    t0 = time.monotonic()
    while not stop_evt.is_set():
        elapsed = time.monotonic() - t0
        bar = "#" * int(min(10, round(latest_peak[0] * 20)))
        print(
            f"\r  Loopback recording... {elapsed:5.1f}s | peak={latest_peak[0]:.3f} [{bar:<10}]  (Press Enter to stop)",
            end="",
            flush=True,
        )
        latest_peak[0] = 0.0
        stop_evt.wait(0.25)

    print("", flush=True)
    worker.stop()
    mono_16k = (
        np.concatenate(captured).astype(np.int16)
        if captured
        else np.zeros(0, dtype=np.int16)
    )
    wav_path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(wav_path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(16000)
        wf.writeframes(mono_16k.tobytes())
    return round(mono_16k.size / 16000.0, 2), (
        worker.connected_device_name or "default_loopback"
    )


def _clip_paths_for_speaker(
    base_dir: Path,
    clip_id: str,
    speaker_id: str | None,
) -> tuple[Path, Path, Path]:
    target_dir = base_dir / speaker_id if speaker_id else base_dir
    return (
        target_dir / f"{clip_id}.wav",
        target_dir / f"{clip_id}.txt",
        target_dir / f"{clip_id}.json",
    )


def record_dataset(
    only_lang: str | None = None,
    re_record: bool = False,
    use_loopback: bool = False,
    speaker_id: str = "spk_01",
    gender: str = "unknown",
    accent_region: str = "india",
    eval_dir: Path = EVAL_DIR,
) -> int:
    """Interactive guided CLI recorder for role-play mic or WASAPI loopback clips."""
    ensure_scripts(overwrite=False, eval_dir=eval_dir)
    consent = (
        input(
            "Confirm explicit informed consent from all recorded speakers to store local git-ignored WAVs [y/N]: "
        )
        .strip()
        .lower()
    )
    if consent not in {"y", "yes"}:
        print("Recording cancelled (informed consent required).")
        return 1

    cfg = load_config()
    langs = [only_lang] if only_lang else ["english", "hindi", "hinglish"]
    total_items = sum(len(ASR_ROLEPLAY_SCRIPTS[lg]) for lg in langs)
    done = 0

    pa: pyaudio.PyAudio | None = None
    dev_name = ""
    dev_idx = 0
    channels = 1
    in_rate = 16000
    if not use_loopback:
        pa = pyaudio.PyAudio()
        dev = resolve_input_device(cfg.audio.input_device, pa=pa)
        if dev is None:
            pa.terminate()
            print("ERROR: No microphone detected. Connect a mic and retry.")
            return 1
        dev_name = dev.display_name
        dev_idx = dev.index
        channels = max(1, min(2, dev.max_input_channels))
        in_rate = max(8000, dev.default_sample_rate)
        print(f"Using microphone: {dev_name}")
    else:
        print("Using OCCI AudioStreamWorker (WASAPI loopback) for call_other capture.")

    try:
        for lg in langs:
            base_dir = eval_dir / "call_other" / lg if use_loopback else eval_dir / lg
            dataset_name = f"call_other/{lg}" if use_loopback else lg
            channel = "loopback" if use_loopback else "mic"
            for item in ASR_ROLEPLAY_SCRIPTS[lg]:
                done += 1
                wav_path, txt_path, json_path = _clip_paths_for_speaker(
                    base_dir,
                    item["id"],
                    speaker_id if speaker_id and speaker_id != "default" else None,
                )
                if wav_path.exists() and not re_record:
                    print(f"[{done}/{total_items}] Skipping existing {wav_path}")
                    continue

                print("\n====================================================")
                print(
                    f"[{done}/{total_items}] {dataset_name}/{item['id']} ({clip_split_for_id(item['id'])}) — {item['role']}"
                )
                print("READ ALOUD (20-40 seconds naturally):")
                print(f"  {item['text']}\n")
                resp = (
                    input("Press Enter to START recording (or type 'skip'/'quit'): ")
                    .strip()
                    .lower()
                )
                if resp == "quit":
                    return 0
                if resp == "skip":
                    continue

                if use_loopback:
                    dur, used_device = _record_one_loopback_wav(
                        wav_path, preferred_device=cfg.audio.output_device
                    )
                else:
                    assert pa is not None
                    dur = _record_one_wav(wav_path, dev_idx, channels, in_rate, pa)
                    used_device = dev_name

                txt_path.parent.mkdir(parents=True, exist_ok=True)
                txt_path.write_text(
                    clean_reference_text(item["text"]) + "\n", encoding="utf-8"
                )
                meta = _default_clip_metadata(
                    clip_id=item["id"],
                    dataset=dataset_name,
                    speaker_id=speaker_id,
                    gender=gender,
                    accent_region=accent_region,
                    device=used_device,
                    channel=channel,
                    snr_db=None,
                    consent_recorded=True,
                    duration_seconds=dur,
                )
                json_path.write_text(
                    json.dumps(meta, indent=2, ensure_ascii=False) + "\n",
                    encoding="utf-8",
                )
                print(f"  Saved {wav_path} + {json_path.name} ({dur:.1f}s)")
    finally:
        if pa is not None:
            pa.terminate()
    return 0


class _NoLlmStub:
    """Lightweight non-LLM backend so tools/replay.py exercises only real VAD + ASR."""

    is_loaded = False

    def count_tokens(self, text: str) -> int:
        return max(1, len(text) // 3)


def _jiwer_transform() -> jiwer.Compose:
    return jiwer.Compose(
        [
            jiwer.ToLowerCase(),
            jiwer.RemovePunctuation(),
            jiwer.RemoveMultipleSpaces(),
            jiwer.Strip(),
            jiwer.ReduceToListOfListOfWords(),
        ]
    )


def _collect_alignment_errors(
    ref_text: str,
    hyp_text: str,
    counter: Counter[str],
    transform: jiwer.Compose,
) -> tuple[float, int]:
    """Compute WER and tally word-level substitution/deletion/insertion errors."""
    ref_tokens = transform(ref_text)[0]
    hyp_tokens = transform(hyp_text)[0]
    if not ref_tokens:
        return 0.0, 0
    if not hyp_tokens:
        for rw in ref_tokens:
            counter[f"DEL: {rw} -> <missing>"] += 1
        return 1.0, len(ref_tokens)

    out = jiwer.process_words(
        ref_text,
        hyp_text,
        reference_transform=transform,
        hypothesis_transform=transform,
    )
    for chunk in out.alignments[0]:
        if chunk.type == "substitute":
            r_slice = " ".join(
                out.references[0][chunk.ref_start_idx : chunk.ref_end_idx]
            )
            h_slice = " ".join(
                out.hypotheses[0][chunk.hyp_start_idx : chunk.hyp_end_idx]
            )
            counter[f"SUB: '{r_slice}' -> '{h_slice}'"] += 1
        elif chunk.type == "delete":
            for rw in out.references[0][chunk.ref_start_idx : chunk.ref_end_idx]:
                counter[f"DEL: '{rw}'"] += 1
        elif chunk.type == "insert":
            for hw in out.hypotheses[0][chunk.hyp_start_idx : chunk.hyp_end_idx]:
                counter[f"INS: '{hw}'"] += 1
    return float(out.wer), len(ref_tokens)


def _aggregate_bucket_metrics(
    records: list[dict[str, Any]],
) -> dict[str, Any]:
    """Compute WER/CER + 95% CIs, entity accuracy, latency, RTF, RAM, and drops."""
    if not records:
        return {
            "clip_count": 0,
            "audio_seconds": 0.0,
            "processing_seconds": 0.0,
            "rtf": None,
            "dropped_audio_count": 0,
            "wer_raw": None,
            "wer_raw_ci95": {"point": None, "ci95_low": None, "ci95_high": None},
            "wer_normalized": None,
            "wer_normalized_ci95": {"point": None, "ci95_low": None, "ci95_high": None},
            "cer_raw": None,
            "cer_raw_ci95": {"point": None, "ci95_low": None, "ci95_high": None},
            "cer_normalized": None,
            "cer_normalized_ci95": {"point": None, "ci95_low": None, "ci95_high": None},
            "entity_metrics": summarize_entity_metrics([]),
            "latency_ms": {
                "pass_1": {
                    "time_to_first_partial_audio_ms": compute_latency_summary([]),
                    "time_to_first_partial_proc_ms": compute_latency_summary([]),
                    "eot_to_final_ms": compute_latency_summary([]),
                },
                "pass_2": {
                    "time_to_first_partial_audio_ms": compute_latency_summary([]),
                    "time_to_first_partial_proc_ms": compute_latency_summary([]),
                    "eot_to_final_ms": compute_latency_summary([]),
                },
            },
        }

    audio_s = sum(float(r["audio_seconds"]) for r in records)
    proc_s = sum(float(r["processing_seconds"]) for r in records)
    dropped = sum(int(r.get("dropped_audio_count", 0)) for r in records)

    wer_raw_ci = bootstrap_ratio_ci(
        [int(r["wer_raw_edits"]) for r in records],
        [int(r["ref_words"]) for r in records],
    )
    wer_norm_ci = bootstrap_ratio_ci(
        [int(r["wer_norm_edits"]) for r in records],
        [int(r["ref_words"]) for r in records],
    )
    cer_raw_ci = bootstrap_ratio_ci(
        [int(r["cer_raw_edits"]) for r in records],
        [int(r["ref_chars"]) for r in records],
    )
    cer_norm_ci = bootstrap_ratio_ci(
        [int(r["cer_norm_edits"]) for r in records],
        [int(r["ref_chars"]) for r in records],
    )
    entity_metrics = summarize_entity_metrics([r["entity_scores"] for r in records])

    p1_ttfp_audio: list[float] = []
    p1_ttfp_proc: list[float] = []
    p1_eot_final: list[float] = []
    p2_eot_final: list[float] = []
    for r in records:
        lat = r.get("latency", {})
        p1 = lat.get("pass_1", {})
        p2 = lat.get("pass_2", {})
        p1_ttfp_audio.extend(float(x) for x in p1.get("ttfp_audio_ms", []))
        p1_ttfp_proc.extend(float(x) for x in p1.get("ttfp_proc_ms", []))
        p1_eot_final.extend(float(x) for x in p1.get("eot_to_final_ms", []))
        p2_eot_final.extend(float(x) for x in p2.get("eot_to_final_ms", []))

    return {
        "clip_count": len(records),
        "audio_seconds": round(audio_s, 2),
        "processing_seconds": round(proc_s, 3),
        "rtf": round(proc_s / audio_s, 4) if audio_s > 0 else None,
        "dropped_audio_count": dropped,
        "wer_raw": wer_raw_ci["point"],
        "wer_raw_ci95": wer_raw_ci,
        "wer_normalized": wer_norm_ci["point"],
        "wer_normalized_ci95": wer_norm_ci,
        "cer_raw": cer_raw_ci["point"],
        "cer_raw_ci95": cer_raw_ci,
        "cer_normalized": cer_norm_ci["point"],
        "cer_normalized_ci95": cer_norm_ci,
        "entity_metrics": entity_metrics,
        "latency_ms": {
            "pass_1": {
                "time_to_first_partial_audio_ms": compute_latency_summary(
                    p1_ttfp_audio
                ),
                "time_to_first_partial_proc_ms": compute_latency_summary(p1_ttfp_proc),
                "eot_to_final_ms": compute_latency_summary(p1_eot_final),
            },
            "pass_2": {
                "time_to_first_partial_audio_ms": compute_latency_summary([]),
                "time_to_first_partial_proc_ms": compute_latency_summary([]),
                "eot_to_final_ms": compute_latency_summary(p2_eot_final),
            },
        },
    }


def _runtime_environment_info(cfg: Any) -> dict[str, Any]:
    mem = psutil.virtual_memory()
    return {
        "evaluated_at_local": datetime.now().isoformat(timespec="seconds"),
        "cpu_model": platform.processor() or "unknown",
        "physical_cores": psutil.cpu_count(logical=False),
        "logical_cores": psutil.cpu_count(logical=True),
        "ram_bytes": int(mem.total),
        "ram_gb": round(mem.total / (1024**3), 2),
        "windows_version": platform.platform(),
        "models_configured": {
            "vad": cfg.vad.model_path,
            "vosk_english": cfg.asr.models.english,
            "vosk_hindi_hinglish": cfg.asr.models.hindi_hinglish,
        },
    }


def _run_clip_evaluation(
    clips: list[dict[str, Any]],
    *,
    cfg: Any,
    engine: str,
    model_dir: Path | None,
    lang_model_override: str,
    second_pass: bool,
    hotwords: bool,
    denoise: bool,
    expose_clip_text: bool = True,
) -> tuple[list[dict[str, Any]], Counter[str], dict[str, float]]:
    no_llm = _NoLlmStub()
    product_names, business_terms = load_pack_entity_vocab(APP_DIR / "packs")
    dev_errors: Counter[str] = Counter()
    records: list[dict[str, Any]] = []
    peak_mem = {"private_mb": 0.0, "uss_mb": 0.0, "rss_mb": 0.0}

    for entry in clips:
        wav_path: Path = entry["wav_path"]
        ref_text = entry["txt_path"].read_text(encoding="utf-8").strip()
        asr_lang = (
            lang_model_override
            if lang_model_override != "auto"
            else str(entry["asr_language"])
        )
        clip_split = str(entry["split"])

        report = run_replay(
            wav_you=None,
            wav_other=wav_path,
            pack_id="sales",
            language=asr_lang,
            config=cfg,
            llm_backend=no_llm,
            asr_engine=engine,
            asr_model_dir=model_dir,
            hotwords_enabled=hotwords,
            denoise_enabled=denoise,
            second_pass_enabled=second_pass,
        )
        raw_hyp = " ".join(u["raw_text"] for u in report["transcript"]).strip()
        norm_hyp = " ".join(u["text"] for u in report["transcript"]).strip()

        metrics = report["asr_metrics"]["other"]
        audio_s = float(metrics["audio_seconds"])
        proc_s = float(metrics["processing_seconds"])

        wer_raw_edits, ref_words = compute_word_edits(ref_text, raw_hyp)
        wer_norm_edits, _ = compute_word_edits(ref_text, norm_hyp)
        cer_raw_edits, ref_chars = compute_char_edits(ref_text, raw_hyp)
        cer_norm_edits, _ = compute_char_edits(ref_text, norm_hyp)
        ent_scores = score_clip_entities(
            ref_text, norm_hyp, product_names, business_terms
        )

        if clip_split == "dev":
            collect_alignment_errors(ref_text, norm_hyp, dev_errors)

        rep_mem = report.get("memory", {})
        for k in ("private_mb", "uss_mb", "rss_mb"):
            val = float(rep_mem.get(f"peak_{k}", 0.0))
            peak_mem[k] = max(peak_mem[k], val)

        is_heldout = clip_split == "heldout"
        rec: dict[str, Any] = {
            "dataset": entry["dataset"],
            "split": clip_split,
            "asr_language": asr_lang,
            "clip": wav_path.name,
            "audio_seconds": audio_s,
            "processing_seconds": proc_s,
            "rtf": float(metrics["rtf"]),
            "dropped_audio_count": int(report.get("dropped_audio_count", 0)),
            "wer_raw_edits": wer_raw_edits,
            "wer_norm_edits": wer_norm_edits,
            "ref_words": ref_words,
            "wer_before_normalizer": round(wer_raw_edits / max(1, ref_words), 4),
            "wer_after_normalizer": round(wer_norm_edits / max(1, ref_words), 4),
            "cer_raw_edits": cer_raw_edits,
            "cer_norm_edits": cer_norm_edits,
            "ref_chars": ref_chars,
            "cer_before_normalizer": round(cer_raw_edits / max(1, ref_chars), 4),
            "cer_after_normalizer": round(cer_norm_edits / max(1, ref_chars), 4),
            "entity_scores": ent_scores,
            "latency": report.get("asr_latency", {}),
        }
        if expose_clip_text and not is_heldout:
            rec["reference"] = ref_text
            rec["raw_hypothesis"] = raw_hyp
            rec["normalized_hypothesis"] = norm_hyp
        records.append(rec)

        if not is_heldout:
            print(
                f"  [{entry['dataset']}/{clip_split}/{wav_path.name}] "
                f"dur={audio_s:.1f}s RTF={metrics['rtf']:.3f} "
                f"WER={rec['wer_after_normalizer']*100:.1f}% "
                f"CER={rec['cer_after_normalizer']*100:.1f}%",
                flush=True,
            )

    return records, dev_errors, peak_mem


def _serialize_clip_records(records: list[dict[str, Any]]) -> list[dict[str, Any]]:
    cleaned: list[dict[str, Any]] = []
    for r in records:
        copy = {k: v for k, v in r.items() if k not in {"entity_scores", "latency"}}
        copy["language_group"] = r["dataset"]
        cleaned.append(copy)
    return cleaned


def _measure_ram_with_llm(
    cfg: Any,
    sample_wav: Path,
    sample_lang: str,
    engine: str,
    model_dir: Path | None,
) -> dict[str, Any]:
    """Measure process peak RAM with real local LLM loaded alongside VAD + ASR."""
    resolved_cfg = cfg.model_copy(deep=True)
    llm = LocalLlmEngine(resolved_cfg.llm, app_dir=APP_DIR)
    try:
        llm.load()
        report = run_replay(
            wav_you=None,
            wav_other=sample_wav,
            pack_id="sales",
            language=sample_lang,
            config=resolved_cfg,
            llm_backend=llm,
            asr_engine=engine,
            asr_model_dir=model_dir,
        )
        mem = report.get("memory", {})
        return {
            "status": "measured",
            "model_path": str(llm.active_profile.model_path),
            "peak_private_mb": mem.get("peak_private_mb"),
            "peak_uss_mb": mem.get("peak_uss_mb"),
            "peak_rss_mb": mem.get("peak_rss_mb"),
        }
    except Exception as exc:
        return {"status": f"failed: {exc}"}
    finally:
        llm.unload()


def evaluate_dataset(
    output_path: Path,
    *,
    eval_dir: Path = EVAL_DIR,
    engine: str = "vosk",
    model_dir: Path | None = None,
    lang_model: str = "auto",
    second_pass: bool = False,
    hotwords: bool = False,
    denoise: bool = False,
    split: str = "all",
    with_llm: bool = False,
    include_fixtures: bool = False,
) -> int:
    """Evaluate ASR accuracy, entities, latency, RTF, RAM, and dev-only top errors."""
    cfg = load_config()
    install_offline_guard(allow_loopback=cfg.system.allow_loopback)

    if split in ("heldout", "all") and (eval_dir / "heldout.lock").is_file():
        verify_asr_heldout_lock(eval_dir)

    clips = discover_eval_clips(eval_dir, split=split)
    records, dev_errors, peak_without_llm = _run_clip_evaluation(
        clips,
        cfg=cfg,
        engine=engine,
        model_dir=model_dir,
        lang_model_override=lang_model,
        second_pass=second_pass,
        hotwords=hotwords,
        denoise=denoise,
    )

    overall_agg = _aggregate_bucket_metrics(records)
    by_dataset: dict[str, Any] = {}
    for ds_name in (
        "english",
        "hindi",
        "hinglish",
        "call_other/english",
        "call_other/hindi",
        "call_other/hinglish",
        "noisy",
    ):
        ds_recs = [r for r in records if r["dataset"] == ds_name]
        by_dataset[ds_name] = _aggregate_bucket_metrics(ds_recs)
    by_dataset["call_other"] = _aggregate_bucket_metrics(
        [r for r in records if str(r["dataset"]).startswith("call_other/")]
    )

    by_split: dict[str, Any] = {
        "dev": _aggregate_bucket_metrics([r for r in records if r["split"] == "dev"]),
        "heldout": _aggregate_bucket_metrics(
            [r for r in records if r["split"] == "heldout"]
        ),
    }

    # Backwards-compatible per-language view for top-level english/hindi/hinglish.
    by_language: dict[str, Any] = {}
    for lg in ("english", "hindi", "hinglish"):
        ds = by_dataset[lg]
        by_language[lg] = {
            "clip_count": ds["clip_count"],
            "audio_seconds": ds["audio_seconds"],
            "processing_seconds": ds["processing_seconds"],
            "rtf": ds["rtf"],
            "wer_before_normalizer": ds["wer_raw"],
            "wer_after_normalizer": ds["wer_normalized"],
            "cer_before_normalizer": ds["cer_raw"],
            "cer_after_normalizer": ds["cer_normalized"],
        }

    with_llm_mem: dict[str, Any] = {"status": "not_measured_pass_--with-llm"}
    reg_payload: dict[str, Any] | None = None
    if include_fixtures:
        reg_payload = run_regression(
            output_path=APP_DIR / "reports" / "asr_regression_latest.json",
            engine=engine,
            model_dir=model_dir,
            lang_model=lang_model,
            second_pass=second_pass,
            hotwords=hotwords,
            denoise=denoise,
            with_llm=False,
        )
        with tempfile.NamedTemporaryFile(suffix=".json", delete=False) as tf:
            tmp_fix = Path(tf.name)
        try:
            fix_payload = evaluate_fixture_wavs(
                tmp_fix,
                engine=engine,
                model_dir=model_dir,
                hotwords=hotwords,
                denoise=denoise,
            )
        finally:
            tmp_fix.unlink(missing_ok=True)
    else:
        fix_payload = None

    # Measure with_llm strictly AFTER without_llm passes so mmap/allocations never bleed backward.
    if with_llm:
        sample_wav = APP_DIR / "tests" / "fixtures" / "replay_fixed_other.wav"
        sample_lang = "english"
        if clips:
            sample_wav = clips[0]["wav_path"]
            sample_lang = str(clips[0]["asr_language"])
        elif (APP_DIR / "tests" / "asr_regression" / "reg_en_clean_01.wav").is_file():
            sample_wav = APP_DIR / "tests" / "asr_regression" / "reg_en_clean_01.wav"
        if sample_wav.is_file():
            with_llm_mem = _measure_ram_with_llm(
                cfg, sample_wav, sample_lang, engine, model_dir
            )

    top_30_dev = [
        {"error": err, "count": cnt} for err, cnt in dev_errors.most_common(30)
    ]

    output_data = {
        "environment": _runtime_environment_info(cfg),
        "options": {
            "engine": engine,
            "model_dir": str(model_dir) if model_dir else None,
            "lang_model": lang_model,
            "second_pass": second_pass,
            "hotwords": hotwords,
            "denoise": denoise,
            "split": split,
        },
        "overall": {
            "total_clips": overall_agg["clip_count"],
            "total_audio_seconds": overall_agg["audio_seconds"],
            "total_processing_seconds": overall_agg["processing_seconds"],
            "overall_rtf": overall_agg["rtf"],
            "dropped_audio_count": overall_agg["dropped_audio_count"],
            "wer_before_normalizer": overall_agg["wer_raw"],
            "wer_after_normalizer": overall_agg["wer_normalized"],
            "wer_raw_ci95": overall_agg["wer_raw_ci95"],
            "wer_normalized_ci95": overall_agg["wer_normalized_ci95"],
            "cer_before_normalizer": overall_agg["cer_raw"],
            "cer_after_normalizer": overall_agg["cer_normalized"],
            "cer_raw_ci95": overall_agg["cer_raw_ci95"],
            "cer_normalized_ci95": overall_agg["cer_normalized_ci95"],
            "entity_metrics": overall_agg["entity_metrics"],
            "latency_ms": overall_agg["latency_ms"],
        },
        "rtf_by_engine": {"pass_1": {engine: overall_agg["rtf"]}},
        "memory_mb": {
            "without_llm": (
                {"status": "measured", **peak_without_llm}
                if records
                else {"status": "no_eval_clips"}
            ),
            "with_llm": with_llm_mem,
        },
        "by_split": by_split,
        "by_dataset": by_dataset,
        "by_language": by_language,
        "top_30_errors_dev_only": top_30_dev,
        "top_20_errors": top_30_dev[:20],
        "clips": _serialize_clip_records(records),
    }

    if include_fixtures and reg_payload is not None:
        reg_without_llm = reg_payload["memory_mb"]["without_llm"]
        if not records:
            output_data["memory_mb"] = {
                "without_llm": reg_without_llm,
                "with_llm": with_llm_mem,
            }
        reg_payload["memory_mb"] = output_data["memory_mb"]
        (APP_DIR / "reports" / "asr_regression_latest.json").write_text(
            json.dumps(reg_payload, indent=2, ensure_ascii=False) + "\n",
            encoding="utf-8",
        )
        output_data["ci_regression_summary"] = {
            "total_defined_clips": reg_payload["total_defined_clips"],
            "evaluated_clips": reg_payload["evaluated_clips"],
            "missing_clips": reg_payload["missing_clips"],
            "overall": reg_payload["overall"],
            "by_language_group": reg_payload["by_language_group"],
            "by_condition": reg_payload["by_condition"],
            "memory_mb": output_data["memory_mb"],
            "top_errors": reg_payload["top_errors"],
        }
        output_data["fixture_snr_baseline"] = fix_payload

    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(
        json.dumps(output_data, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    print(f"\nSaved ASR evaluation report to {output_path}", flush=True)
    return 0 if (records or include_fixtures) else 1


REGRESSION_DIR = APP_DIR / "tests" / "asr_regression"


def run_regression(
    output_path: Path = APP_DIR / "reports" / "asr_regression_latest.json",
    *,
    reg_dir: Path = REGRESSION_DIR,
    engine: str = "vosk",
    model_dir: Path | None = None,
    lang_model: str = "auto",
    second_pass: bool = False,
    hotwords: bool = False,
    denoise: bool = False,
    with_llm: bool = False,
) -> dict[str, Any]:
    """Run ``tests/asr_regression`` CI suite and write ``reports/asr_regression_latest.json``."""
    cfg = load_config()
    install_offline_guard(allow_loopback=cfg.system.allow_loopback)

    manifest_path = reg_dir / "manifest.json"
    if not manifest_path.is_file():
        raise FileNotFoundError(f"Regression manifest not found: {manifest_path}")
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))

    present_clips: list[dict[str, Any]] = []
    missing_clips: list[dict[str, str]] = []
    for item in manifest.get("clips", []):
        wav_path = reg_dir / item["wav"]
        txt_path = reg_dir / item["txt"]
        if wav_path.is_file() and txt_path.is_file():
            present_clips.append(
                {
                    "dataset": f"{item['language_group']}:{item['condition']}",
                    "language_group": item["language_group"],
                    "condition": item["condition"],
                    "asr_language": item["asr_language"],
                    "split": "dev",
                    "clip_id": item["id"],
                    "wav_path": wav_path,
                    "txt_path": txt_path,
                    "metadata": item,
                }
            )
        else:
            missing_clips.append(
                {
                    "id": str(item["id"]),
                    "language_group": str(item["language_group"]),
                    "condition": str(item["condition"]),
                    "expected_wav": str(wav_path),
                }
            )

    records, dev_errors, peak_without_llm = _run_clip_evaluation(
        present_clips,
        cfg=cfg,
        engine=engine,
        model_dir=model_dir,
        lang_model_override=lang_model,
        second_pass=second_pass,
        hotwords=hotwords,
        denoise=denoise,
    )
    overall_agg = _aggregate_bucket_metrics(records)

    by_language_group: dict[str, Any] = {}
    for lg in ("english", "hindi", "hinglish"):
        lg_recs = [r for r in records if str(r["dataset"]).startswith(f"{lg}:")]
        by_language_group[lg] = _aggregate_bucket_metrics(lg_recs)

    by_condition: dict[str, Any] = {}
    for cond in ("clean", "noisy"):
        cond_recs = [r for r in records if str(r["dataset"]).endswith(f":{cond}")]
        by_condition[cond] = _aggregate_bucket_metrics(cond_recs)

    with_llm_mem: dict[str, Any] = {"status": "not_measured_pass_--with-llm"}
    if with_llm and present_clips:
        with_llm_mem = _measure_ram_with_llm(
            cfg,
            present_clips[0]["wav_path"],
            str(present_clips[0]["asr_language"]),
            engine,
            model_dir,
        )

    payload = {
        "environment": _runtime_environment_info(cfg),
        "options": {
            "engine": engine,
            "model_dir": str(model_dir) if model_dir else None,
            "lang_model": lang_model,
            "second_pass": second_pass,
            "hotwords": hotwords,
            "denoise": denoise,
        },
        "total_defined_clips": len(manifest.get("clips", [])),
        "evaluated_clips": len(records),
        "missing_clips": missing_clips,
        "overall": {
            "clip_count": overall_agg["clip_count"],
            "audio_seconds": overall_agg["audio_seconds"],
            "processing_seconds": overall_agg["processing_seconds"],
            "rtf": overall_agg["rtf"],
            "dropped_audio_count": overall_agg["dropped_audio_count"],
            "wer_before_normalizer": overall_agg["wer_raw"],
            "wer_after_normalizer": overall_agg["wer_normalized"],
            "wer_normalized_ci95": overall_agg["wer_normalized_ci95"],
            "cer_before_normalizer": overall_agg["cer_raw"],
            "cer_after_normalizer": overall_agg["cer_normalized"],
            "cer_normalized_ci95": overall_agg["cer_normalized_ci95"],
            "entity_metrics": overall_agg["entity_metrics"],
            "latency_ms": overall_agg["latency_ms"],
        },
        "memory_mb": {
            "without_llm": (
                {"status": "measured", **peak_without_llm}
                if records
                else {"status": "no_eval_clips"}
            ),
            "with_llm": with_llm_mem,
        },
        "by_language_group": by_language_group,
        "by_condition": by_condition,
        "top_errors": [
            {"error": err, "count": cnt} for err, cnt in dev_errors.most_common(30)
        ],
        "clips": _serialize_clip_records(records),
    }

    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(
        json.dumps(payload, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    print(f"\nSaved ASR regression report to {output_path}", flush=True)
    return payload


def record_regression_clips(
    reg_dir: Path = REGRESSION_DIR,
    re_record: bool = False,
) -> int:
    """Record missing consented regression WAVs (generating paired 12 dB noisy WAVs automatically)."""
    manifest_path = reg_dir / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    consent = (
        input(
            "Confirm explicit informed consent to commit short test clips into tests/asr_regression/ [y/N]: "
        )
        .strip()
        .lower()
    )
    if consent not in {"y", "yes"}:
        print("Cancelled.")
        return 1

    pa = pyaudio.PyAudio()
    try:
        dev = resolve_input_device(pa=pa)
        if dev is None:
            print("ERROR: No microphone detected.")
            return 1
        channels = max(1, min(2, dev.max_input_channels))
        in_rate = max(8000, dev.default_sample_rate)

        clean_items = [c for c in manifest["clips"] if c["condition"] == "clean"]
        for item in clean_items:
            wav_path = reg_dir / item["wav"]
            if wav_path.is_file() and not re_record:
                print(f"[SKIP] {item['wav']} already exists")
                continue
            print(f"\n[{item['id']} ({item['language_group']})] Read aloud (3-6s):")
            print(f"  {item['text']}\n")
            ans = input("Press Enter to record (or 'skip'/'quit'): ").strip().lower()
            if ans == "quit":
                return 0
            if ans == "skip":
                continue
            dur = _record_one_wav(wav_path, dev.index, channels, in_rate, pa)
            print(f"  Saved {wav_path.name} ({dur:.1f}s)")

        # Generate paired noisy clips from clean clips of matching index if recorded.
        for noisy_item in [c for c in manifest["clips"] if c["condition"] == "noisy"]:
            noisy_wav = reg_dir / noisy_item["wav"]
            if noisy_wav.is_file() and not re_record:
                continue
            src_id = noisy_item["id"].replace("_noisy_", "_clean_")
            src_wav = reg_dir / f"{src_id}.wav"
            if src_wav.is_file():
                mix_wav_file_snr(
                    src_wav,
                    noisy_wav,
                    snr_db=float(noisy_item.get("snr_db", 12.0)),
                    seed=42,
                )
                print(f"  Generated noisy counterpart {noisy_wav.name} (12 dB SNR)")
    finally:
        pa.terminate()
    return 0


def mix_pcm16_with_noise_snr(
    pcm16: np.ndarray, snr_db: float, seed: int = 42
) -> np.ndarray:
    """Mix additive zero-mean Gaussian background noise into ``pcm16`` at target SNR (dB)."""
    if pcm16.size == 0:
        return pcm16.copy()
    sig = pcm16.astype(np.float64)
    active = np.abs(sig) > 100.0
    sig_rms = float(np.sqrt(np.mean((sig[active] if np.any(active) else sig) ** 2)))
    if sig_rms <= 1e-6:
        return pcm16.copy()
    target_noise_rms = sig_rms / (10.0 ** (snr_db / 20.0))
    rng = np.random.default_rng(seed)
    noise = rng.normal(loc=0.0, scale=target_noise_rms, size=sig.shape)
    mixed = np.clip(np.round(sig + noise), -32768.0, 32767.0)
    return mixed.astype(np.int16)


def mix_wav_file_snr(
    src_wav: Path, dst_wav: Path, snr_db: float, seed: int = 42
) -> None:
    """Create a noisy 16 kHz mono 16-bit copy of ``src_wav`` at ``snr_db`` dB SNR."""
    with wave.open(str(src_wav), "rb") as wf:
        if wf.getnchannels() != 1 or wf.getsampwidth() != 2:
            raise ValueError(f"Expected mono 16-bit PCM WAV: {src_wav}")
        rate = wf.getframerate()
        pcm = np.frombuffer(wf.readframes(wf.getnframes()), dtype=np.int16)
    mixed = mix_pcm16_with_noise_snr(pcm, snr_db=snr_db, seed=seed)
    dst_wav.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(dst_wav), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(rate)
        wf.writeframes(mixed.tobytes())


def evaluate_fixture_wavs(
    output_path: Path,
    snr_levels: tuple[float, ...] = (10.0, 5.0),
    *,
    engine: str = "vosk",
    model_dir: Path | None = None,
    hotwords: bool = False,
    denoise: bool = False,
) -> dict[str, Any]:
    """Measure clean vs 10 dB / 5 dB SNR real-audio WER, entity recall, and RTF on WAV fixtures."""
    cfg = load_config()
    install_offline_guard(allow_loopback=cfg.system.allow_loopback)
    transform = _jiwer_transform()
    no_llm = _NoLlmStub()
    product_names, business_terms = load_pack_entity_vocab(APP_DIR / "packs")

    you_wav = APP_DIR / "tests" / "fixtures" / "replay_fixed_you.wav"
    other_wav = APP_DIR / "tests" / "fixtures" / "replay_fixed_other.wav"
    ref_you = (
        "Hello, thanks for taking my call about the Rewards Card. "
        "What benefits matter most to you on your current card? "
        "Our Rewards Card has no joining fee in the first year."
    )
    ref_other = (
        "I already have an HDFC credit card, so why do I need another card? "
        "Your annual fee looks too expensive for my monthly budget right now. "
        "Okay, how much cashback do I earn on online shopping?"
    )

    conditions: list[dict[str, Any]] = []
    with tempfile.TemporaryDirectory() as tmp_dir:
        tmp_path = Path(tmp_dir)
        runs: list[tuple[str, Path, Path]] = [("clean", you_wav, other_wav)]
        for idx, snr in enumerate(snr_levels):
            noisy_y = tmp_path / f"you_{int(snr)}db.wav"
            noisy_o = tmp_path / f"other_{int(snr)}db.wav"
            mix_wav_file_snr(you_wav, noisy_y, snr_db=snr, seed=100 + idx)
            mix_wav_file_snr(other_wav, noisy_o, snr_db=snr, seed=200 + idx)
            runs.append((f"{int(snr)}dB_SNR", noisy_y, noisy_o))

        for label, y_path, o_path in runs:
            report = run_replay(
                wav_you=y_path,
                wav_other=o_path,
                pack_id="sales",
                language="english",
                config=cfg,
                llm_backend=no_llm,
                asr_engine=engine,
                asr_model_dir=model_dir,
                hotwords_enabled=hotwords,
                denoise_enabled=denoise,
            )
            you_lines = [
                u["text"] for u in report["transcript"] if u["speaker"] == "you"
            ]
            other_lines = [
                u["text"] for u in report["transcript"] if u["speaker"] == "other"
            ]
            hyp_you = " ".join(you_lines).strip()
            hyp_other = " ".join(other_lines).strip()
            wer_you = (
                float(
                    jiwer.wer(
                        ref_you,
                        hyp_you,
                        reference_transform=transform,
                        hypothesis_transform=transform,
                    )
                )
                if hyp_you
                else 1.0
            )
            wer_other = (
                float(
                    jiwer.wer(
                        ref_other,
                        hyp_other,
                        reference_transform=transform,
                        hypothesis_transform=transform,
                    )
                )
                if hyp_other
                else 1.0
            )
            combined_wer = float(
                jiwer.wer(
                    [ref_you, ref_other],
                    [hyp_you, hyp_other],
                    reference_transform=transform,
                    hypothesis_transform=transform,
                )
            )
            metrics = report["asr_metrics"]
            ent_raw = score_clip_entities(
                f"{ref_you} {ref_other}",
                f"{hyp_you} {hyp_other}".strip(),
                product_names,
                business_terms,
            )
            ent = summarize_entity_metrics([ent_raw])
            conditions.append(
                {
                    "condition": label,
                    "overall_wer": round(combined_wer, 4),
                    "wer_you": round(wer_you, 4),
                    "wer_other": round(wer_other, 4),
                    "entity_recall": ent["recall"],
                    "entity_precision": ent["precision"],
                    "entity_f1": ent["f1"],
                    "number_recall": ent["by_category"].get("number", {}).get("recall"),
                    "overall_rtf": metrics.get("overall_rtf"),
                    "you_utterances": you_lines,
                    "other_utterances": other_lines,
                }
            )
            print(
                f"  [fixtures/{label}] WER={combined_wer*100:.1f}% "
                f"(you={wer_you*100:.1f}%, other={wer_other*100:.1f}%) "
                f"RTF={metrics.get('overall_rtf')}",
                flush=True,
            )

    payload = {
        "note": (
            "Measured offline with Silero VAD + Vosk en-in on deterministic TTS WAV "
            "fixtures plus Gaussian background noise at 10 dB and 5 dB SNR. "
            "Human live-mic WER on data/asr_eval/ awaits user voice recordings."
        ),
        "conditions": conditions,
    }
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(
        json.dumps(payload, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    print(f"\nSaved fixture SNR WER report to {output_path}", flush=True)
    return payload


def main() -> int:
    """CLI entry point for V4 dataset setup, recording, and WER evaluation."""
    parser = argparse.ArgumentParser(description="OCCI V4 ASR Evaluation Tool")
    parser.add_argument(
        "--write-scripts",
        action="store_true",
        help="Write the 30 starter role-play .txt files into data/asr_eval/.",
    )
    parser.add_argument(
        "--overwrite-scripts",
        action="store_true",
        help="Regenerate lowercase reference .txt and .json metadata files cleanly.",
    )
    parser.add_argument(
        "--record",
        action="store_true",
        help="Interactively record missing WAV clips into data/asr_eval/.",
    )
    parser.add_argument(
        "--record-loopback",
        action="store_true",
        help="Capture call_other/ clips through OCCI's WASAPI loopback path.",
    )
    parser.add_argument(
        "--speaker-id",
        type=str,
        default="spk_01",
        help="Speaker ID recorded in clip_XX.json metadata and subfolder.",
    )
    parser.add_argument(
        "--gender",
        type=str,
        default="unknown",
        help="Speaker gender recorded in clip_XX.json metadata.",
    )
    parser.add_argument(
        "--accent-region",
        type=str,
        default="india",
        help="Speaker accent/region recorded in clip_XX.json metadata.",
    )
    parser.add_argument(
        "--lang",
        choices=["english", "hindi", "hinglish"],
        default=None,
        help="Restrict --record to one language folder.",
    )
    parser.add_argument(
        "--re-record",
        action="store_true",
        help="Overwrite already recorded WAV files during --record.",
    )
    parser.add_argument(
        "--evaluate",
        action="store_true",
        help="Run evaluation harness across recorded clips under data/asr_eval/.",
    )
    parser.add_argument(
        "--engine",
        choices=["vosk", "sherpa_zipformer", "sherpa_moonshine"],
        default="vosk",
        help="ASR engine identifier.",
    )
    parser.add_argument(
        "--model-dir",
        type=Path,
        default=None,
        help="Optional override path to ASR model folder.",
    )
    parser.add_argument(
        "--lang-model",
        choices=["auto", "english", "hindi_hinglish"],
        default="auto",
        help="Override language model selection.",
    )
    parser.add_argument(
        "--second-pass",
        choices=["on", "off"],
        default="off",
        help="Enable second-pass offline re-decoding (Phase 5).",
    )
    parser.add_argument(
        "--hotwords",
        choices=["on", "off"],
        default="off",
        help="Enable contextual hotword biasing (Phase 4).",
    )
    parser.add_argument(
        "--denoise",
        choices=["on", "off"],
        default="off",
        help="Enable RNNoise speech denoising front end (Phase 2).",
    )
    parser.add_argument(
        "--split",
        choices=["dev", "heldout", "all"],
        default="all",
        help="Dataset split to evaluate.",
    )
    parser.add_argument(
        "--with-llm",
        action="store_true",
        help="Also measure peak RAM with local LLM loaded alongside VAD + ASR.",
    )
    parser.add_argument(
        "--include-fixtures",
        action="store_true",
        help="Include tests/asr_regression/ and synthetic WAV fixture SNR baseline in --evaluate output.",
    )
    parser.add_argument(
        "--eval-fixtures",
        action="store_true",
        help="Run Silero VAD + Vosk at clean, 10 dB, and 5 dB SNR on WAV fixtures.",
    )
    parser.add_argument(
        "--regression",
        action="store_true",
        help="Evaluate tests/asr_regression/ and write reports/asr_regression_latest.json.",
    )
    parser.add_argument(
        "--record-regression",
        action="store_true",
        help="Record missing short Hindi/Hinglish WAV clips for tests/asr_regression/.",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=None,
        help="Output JSON report path.",
    )
    args = parser.parse_args()

    if args.write_scripts or args.overwrite_scripts:
        written = ensure_scripts(overwrite=bool(args.overwrite_scripts))
        print(
            f"Prepared {len(written)} script/metadata file(s) and updated heldout.lock in {EVAL_DIR}"
        )
        return 0
    if args.record_regression:
        return record_regression_clips(re_record=args.re_record)
    if args.record or args.record_loopback:
        return record_dataset(
            only_lang=args.lang,
            re_record=args.re_record,
            use_loopback=bool(args.record_loopback),
            speaker_id=args.speaker_id,
            gender=args.gender,
            accent_region=args.accent_region,
        )
    if args.regression:
        out = args.output or (APP_DIR / "reports" / "asr_regression_latest.json")
        res = run_regression(
            output_path=out,
            engine=args.engine,
            model_dir=args.model_dir,
            lang_model=args.lang_model,
            second_pass=(args.second_pass == "on"),
            hotwords=(args.hotwords == "on"),
            denoise=(args.denoise == "on"),
            with_llm=args.with_llm,
        )
        return 0 if res["evaluated_clips"] > 0 else 1
    if args.evaluate:
        out = args.output or (APP_DIR / "reports" / "asr_wer.json")
        return evaluate_dataset(
            out,
            engine=args.engine,
            model_dir=args.model_dir,
            lang_model=args.lang_model,
            second_pass=(args.second_pass == "on"),
            hotwords=(args.hotwords == "on"),
            denoise=(args.denoise == "on"),
            split=args.split,
            with_llm=args.with_llm,
            include_fixtures=args.include_fixtures,
        )
    if args.eval_fixtures:
        out = args.output or (APP_DIR / "reports" / "asr_wer.json")
        evaluate_fixture_wavs(out)
        return 0

    parser.print_help()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
