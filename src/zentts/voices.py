"""Curated voice catalogs for local kokoro-onnx and online edge-tts."""

KOKORO_VOICES: list[tuple[str, str, str]] = [
    ("af_heart", "Female, US", "Warm, highest-rated natural voice"),
    ("am_michael", "Male, US", "Clear, steady, natural narrator"),
    ("af_bella", "Female, US", "Bright, expressive, clear storytelling"),
    ("am_adam", "Male, US", "Deep, grounded, confident"),
    ("bf_emma", "Female, UK", "Crisp, composed, British narrator"),
    ("bm_george", "Male, UK", "Deep, classic, refined British"),
    ("af_sarah", "Female, US", "Soft, calm, gentle narration"),
    ("am_fenrir", "Male, US", "Bold, energetic, dramatic"),
    ("af_nicole", "Female, US", "Smooth, intimate, relaxed"),
]

EDGE_VOICES: list[tuple[str, str, str]] = [
    ("en-US-AvaMultilingualNeural", "Female, US", "Expressive, smooth storytelling"),
    ("en-US-AndrewMultilingualNeural", "Male, US", "Warm, engaging, natural narrator"),
    ("en-US-AriaNeural", "Female, US", "Crisp, friendly, balanced narration"),
    ("en-US-GuyNeural", "Male, US", "Calm, steady, explainer tone"),
    ("en-US-JennyNeural", "Female, US", "Warm, conversational, natural"),
    ("en-US-ChristopherNeural", "Male, US", "Deep, authoritative, documentary"),
    ("en-GB-SoniaNeural", "Female, UK", "Clear, polite, classic British"),
    ("en-GB-RyanNeural", "Male, UK", "Articulate, upbeat, British"),
]

SINHALA_VOICES: list[tuple[str, str, str]] = [
    ("si-LK-ThiliniNeural", "Female, LK", "Clear, natural Sri Lankan Sinhala"),
    ("si-LK-SameeraNeural", "Male, LK", "Steady, warm Sri Lankan Sinhala"),
]
