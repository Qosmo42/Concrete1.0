from __future__ import annotations

from dataclasses import dataclass, field, asdict
from enum import Enum
from typing import List, Optional


class TopicCategory(Enum):
    TRENDING = ("인기", "HOT", "지금 가장 화제인 인기 급상승 영상", "한국 인기 급상승 동영상", "CAISBAgCEAE%3D")
    MUSIC = ("음악", "MUS", "광고 없는 음악 · 플레이리스트 · 백그라운드 감상", "인기 음악 플레이리스트 공식 MV", None)
    POLITICS = ("정치", "POL", "국내외 정치 뉴스 및 시사 분석", "정치 뉴스 시사 분석", "CAISBAgCEAE%3D")
    ECONOMY = ("경제", "ECO", "경제 동향, 증시, 재테크 이슈", "경제 뉴스 증시 재테크", "CAISBAgCEAE%3D")
    SCIENCE = ("과학", "SCI", "우주, 물리, 자연, 최신 과학 해설", "과학 다큐 우주 신기술 해설", "CAISBAgCEAE%3D")
    TECH = ("테크", "TEC", "IT 기기, AI, 가젯 리뷰", "IT 테크 신제품 AI 리뷰", "CAISBAgCEAE%3D")
    GAMING = ("게임", "GAM", "콘솔, 인디, 레트로 게임 소식", "게임 리뷰 신작 레트로 게임", "CAISBAgCEAE%3D")
    DOCUMENTARY = ("다큐", "DOC", "역사, 세계, 교양 다큐멘터리", "다큐멘터리 역사 교양 지식", "CAISBAgCEAE%3D")

    def __init__(self, label: str, short_code: str, description: str, query_keyword: str, sort_filter_param: Optional[str]):
        self.label = label
        self.short_code = short_code
        self.description = description
        self.query_keyword = query_keyword
        self.sort_filter_param = sort_filter_param

    @classmethod
    def from_name(cls, name: Optional[str]) -> "TopicCategory":
        if not name:
            return cls.TRENDING
        for item in cls:
            if item.name == name:
                return item
        return cls.TRENDING


class MusicSubGenre(Enum):
    ALL = ("인기 음악", "한국 인기 음악 플레이리스트 공식 MV")
    KPOP = ("K-POP", "최신 KPOP 인기곡 플레이리스트")
    LOFI = ("로파이·집중", "lofi hip hop study beats playlist")
    JAZZ = ("재즈·카페", "카페 재즈 플레이리스트 부드러운 음악")
    BALLAD = ("발라드", "감성 발라드 모음 플레이리스트")
    CLASSIC = ("클래식·피아노", "클래식 피아노 명곡 모음")

    def __init__(self, label: str, query_keyword: str):
        self.label = label
        self.query_keyword = query_keyword


class VideoQualityCap(Enum):
    P480 = (480, "480p", "최저 발열 · 초절전")
    P720 = (720, "720p", "균형 권장 화질")
    P1080 = (1080, "1080p", "Full HD 고화질")

    def __init__(self, height_px: int, label: str, description: str):
        self.height_px = height_px
        self.label = label
        self.description = description

    @classmethod
    def from_name(cls, name: Optional[str]) -> "VideoQualityCap":
        for item in cls:
            if item.name == name:
                return item
        return cls.P720


class AudioLanguageMode(Enum):
    ORIGINAL = "원어 (기본)"
    KOREAN = "한국어 우선"
    ENGLISH = "영어 우선"

    def __init__(self, label: str):
        self.label = label

    @classmethod
    def from_name(cls, name: Optional[str]) -> "AudioLanguageMode":
        for item in cls:
            if item.name == name:
                return item
        return cls.ORIGINAL


class FontSizeScale(Enum):
    NORMAL = (1.0, "보통", "기본 데스크탑 글자 크기")
    LARGE = (1.15, "크게", "편안하게 읽히는 큰 글씨")
    XLARGE = (1.30, "아주 크게", "시원하고 선명한 큰 글씨")

    def __init__(self, multiplier: float, label: str, description: str):
        self.multiplier = multiplier
        self.label = label
        self.description = description

    @classmethod
    def from_name(cls, name: Optional[str]) -> "FontSizeScale":
        for item in cls:
            if item.name == name:
                return item
        return cls.NORMAL


class AccentPalette(Enum):
    SIGNAL_ORANGE = ("시그널 오렌지", "#FF5A1F", "#3D1A0C")
    INDIGO = ("인디고", "#5C6BC0", "#1C2240")

    def __init__(self, display_name: str, primary: str, container: str):
        self.display_name = display_name
        self.primary = primary
        self.container = container

    @classmethod
    def from_name(cls, name: Optional[str]) -> "AccentPalette":
        for item in cls:
            if item.name == name:
                return item
        return cls.SIGNAL_ORANGE


class LibraryViewMode(Enum):
    NONE = "none"
    FAVORITES = "favorites"
    HISTORY = "history"


@dataclass
class BlockTubeSettings:
    ad_block_enabled: bool = True
    background_play_enabled: bool = True
    audio_only_mode: bool = False
    fill_aspect_ratio: bool = False
    show_topic_bar: bool = True
    default_topic: str = TopicCategory.TRENDING.name
    default_playback_rate: float = 1.0
    max_quality: str = VideoQualityCap.P720.name
    audio_language_mode: str = AudioLanguageMode.ORIGINAL.name
    font_size_scale: str = FontSizeScale.NORMAL.name
    accent_palette: str = AccentPalette.SIGNAL_ORANGE.name
    volume: int = 80

    @property
    def default_topic_enum(self) -> TopicCategory:
        return TopicCategory.from_name(self.default_topic)

    @property
    def max_quality_enum(self) -> VideoQualityCap:
        return VideoQualityCap.from_name(self.max_quality)

    @property
    def audio_language_enum(self) -> AudioLanguageMode:
        return AudioLanguageMode.from_name(self.audio_language_mode)

    @property
    def font_scale_enum(self) -> FontSizeScale:
        return FontSizeScale.from_name(self.font_size_scale)

    @property
    def accent_enum(self) -> AccentPalette:
        return AccentPalette.from_name(self.accent_palette)

    def to_dict(self) -> dict:
        return asdict(self)

    @classmethod
    def from_dict(cls, data: dict) -> "BlockTubeSettings":
        valid = {k: v for k, v in data.items() if k in cls.__dataclass_fields__}
        return cls(**valid)


@dataclass
class YouTubeVideoItem:
    video_id: str
    title: str
    channel_name: str = "YouTube"
    view_count_text: str = ""
    published_time_text: str = ""
    duration_text: str = ""
    channel_avatar_url: str = ""
    upload_date_text: str = ""

    @property
    def thumbnail_url(self) -> str:
        return f"https://i.ytimg.com/vi/{self.video_id}/hqdefault.jpg"

    @property
    def watch_url(self) -> str:
        return f"https://www.youtube.com/watch?v={self.video_id}"

    def to_dict(self) -> dict:
        return asdict(self)

    @classmethod
    def from_dict(cls, data: dict) -> Optional["YouTubeVideoItem"]:
        vid = str(data.get("video_id", "")).strip()
        title = str(data.get("title", "")).strip()
        if not vid or not title:
            return None
        return cls(
            video_id=vid,
            title=title,
            channel_name=str(data.get("channel_name", "YouTube")),
            view_count_text=str(data.get("view_count_text", "")),
            published_time_text=str(data.get("published_time_text", "")),
            duration_text=str(data.get("duration_text", "")),
            channel_avatar_url=str(data.get("channel_avatar_url", "")),
            upload_date_text=str(data.get("upload_date_text", "")),
        )


@dataclass
class YouTubeVideoDetail:
    video_id: str
    title: str
    channel_name: str
    view_count_text: str
    published_time_text: str
    description: str
    related_videos: List[YouTubeVideoItem] = field(default_factory=list)
    channel_avatar_url: str = ""
    elapsed_time_text: str = ""


@dataclass
class AudioTrackOption:
    id: str
    label: str
    language_code: str
    is_original: bool
    url: str


@dataclass
class YouTubeStreamInfo:
    video_id: str
    video_url: Optional[str] = None
    audio_url: Optional[str] = None
    hls_url: Optional[str] = None
    fallback_muxed_url: Optional[str] = None
    is_muxed: bool = False
    quality_label: str = "자동"
    available_audio_tracks: List[AudioTrackOption] = field(default_factory=list)
    selected_audio_track_label: str = "원어"
    duration_sec: int = 0
