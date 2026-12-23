"""All user-facing text in English and Tamil. Placeholders use str.format; callers HTML-escape names."""
from __future__ import annotations

import random
import re
from typing import Dict

LANGS = ("en", "ta")
DEFAULT_LANG = "en"

CATEGORIES = {  # letter -> emoji
    "F": "👫", "L": "❤️", "A": "💗", "M": "💍", "E": "😈", "S": "🫂",
}

EN: Dict[str, str] = {
    # ---- home
    "welcome": (
        "Hey <b>{name}</b> • &lt;3 🌷\n\n"
        "I'm your ⚡ fast and fun <b>FLAMES love calculator</b> 💘\n\n"
        "Enter any two names 💞 and discover their connection in seconds.\n\n"
        "👇 <b>Click on the help button for more info</b>"
    ),
    "btn_play": "Play FLAMES", "btn_how": "How to Play", "btn_about": "About Bot", "btn_reset": "Reset",
    "btn_random": "Random Couple", "btn_daily": "Daily Challenge", "btn_stats": "My Stats",
    "btn_recent": "Recent", "btn_lang": "Language", "btn_back": "Back", "btn_home": "Home",
    "btn_cancel": "Cancel", "btn_again": "Try Again", "btn_share": "Share Result",
    "btn_delete": "Delete My Data", "btn_help": "Help", "btn_group": "Add me to your group",
    # ---- input
    "ask_first": "💗 <b>Enter the First Person Name</b>\n\n<i>Just type a name and send it.</i>",
    "ask_second": "💕 <b>Enter the Second Person Name</b>\n\n✅ First name: <b>{n1}</b>",
    "ask_first_g": "💗 <b>Enter the First Person Name</b>\n\n<i>Reply to this message with the name.</i>",
    "ask_second_g": "💕 <b>Enter the Second Person Name</b>\n\n✅ First name: <b>{n1}</b>\n<i>Reply to this message with the name.</i>",
    "how_group": "👥 <b>In groups:</b> reply to the bot's message with each name, or send <code>/flames Name1 + Name2</code>.",
    "not_yours": "🔒 This menu belongs to the person who opened it. Send /start to open your own.",
    "err_empty": "😅 That looks empty. Please type a name using letters.",
    "err_no_letters": "🙈 I couldn't find any letters in that. Please type a real name (letters only).",
    "err_too_long": "✂️ That name is too long. Please keep it under {max} letters.",
    "note_special": "ℹ️ Special characters were removed.",
    # ---- loading
    "load_title": "Analyzing your names", "load_done": "Your result is ready!",
    "stage_1": "Reading names", "stage_2": "Matching letters",
    "stage_3": "Counting FLAMES", "stage_4": "Preparing your result card",
    # ---- result
    "result_title": "💕 FLAMES RESULT 💕", "lbl_first": "First Name", "lbl_second": "Second Name",
    "lbl_rel": "Relationship", "lbl_compat": "Compatibility", "lbl_left": "Letters left",
    "same_names": "💞 Same names! Every letter matched, so all letters were counted.",
    # ---- categories
    "cat_F": "FRIENDS", "cat_L": "LOVERS", "cat_A": "AFFECTION", "cat_M": "MARRIAGE", "cat_E": "ENEMIES", "cat_S": "SIBLINGS",
    "tag_F": "A true friend is a treasure of the heart.",
    "tag_L": "Two hearts, one beautiful connection!",
    "tag_A": "Sweet little feelings are blooming between you.",
    "tag_M": "Written in the stars: happily ever after.",
    "tag_E": "Rivals today, a great story tomorrow!",
    "tag_S": "Bound by family, joined by love.",
    "share_text": "💕 FLAMES: {n1} + {n2} = {cat} {emoji} ({pct}%)! Try yours 👉",
    # ---- pages
    "how": (
        "📖 <b>How to Play FLAMES</b>\n\n"
        "1️⃣ Tap <b>Play FLAMES</b> and send two names.\n"
        "2️⃣ Letters in <b>both</b> names are crossed out, one for one.\n"
        "3️⃣ Count the letters left, round <b>F-L-A-M-E-S</b>, and strike the letter you land on.\n"
        "4️⃣ Carry on until a single letter is left.\n\n"
        "<b>F</b> Friends 👫  <b>L</b> Lovers ❤️  <b>A</b> Affection 💗\n"
        "<b>M</b> Marriage 💍  <b>E</b> Enemies 😈  <b>S</b> Siblings 🫂\n\n"
        "👇 <b>Pick an option below</b>"
    ),
    "about": (
        "💌 <b>About FLAMES Love Calculator</b>\n\n"
        "A cute little game based on the classic FLAMES trick we all played at school. "
        "Enter two names and discover their playful connection ✨\n\n"
        "🎮 Games played so far: <b>{total}</b>\n"
        "🖼 Anime-style image cards\n"
        "🌐 English &amp; தமிழ்\n"
        "⚠️ Just for fun, not a real prediction!"
    ),
    # ---- daily
    "daily_intro": (
        "🌅 <b>Daily FLAMES Challenge</b>\n\nToday's pair:\n<b>{a}</b> 💞 <b>{b}</b>\n\n"
        "What will FLAMES say? Make your guess 👇"
    ),
    "daily_done": "🌅 You already played today's challenge ({guess} → {answer}). Come back tomorrow!",
    "daily_right": "🎉 <b>Correct!</b> You guessed it.", "daily_wrong": "😅 <b>Not this time.</b> Your guess was {guess}.",
    "daily_streak": "🔥 Daily streak: <b>{n}</b>",
    # ---- stats / recent
    "stats": (
        "📊 <b>Your FLAMES Stats</b>\n\n🎮 Games played: <b>{games}</b>\n"
        "🏆 Best match: <b>{best}</b>\n🌅 Daily wins: <b>{wins}</b>  🔥 Streak: <b>{streak}</b>\n\n{dist}"
    ),
    "stats_empty": "📊 <b>Your FLAMES Stats</b>\n\nNo games yet. Tap <b>PLAY FLAMES</b> to begin! 💖",
    "recent_title": "🕘 <b>Your Recent Results</b>\n\n{lines}",
    "recent_empty": "🕘 <b>Recent Results</b>\n\nNothing here yet. Play a game first! 💖",
    "recent_line": "{emoji} {n1} + {n2} → <b>{cat}</b> ({pct}%)",
    "data_deleted": "🗑 Your saved games and stats were deleted.",
    # ---- language
    "lang_title": "🌐 <b>Choose your language</b>\n\nஉங்கள் மொழியைத் தேர்ந்தெடுக்கவும்",
    "lang_set": "✅ Language set to English.",
    # ---- misc
    "reset_done": "🔄 <b>All reset!</b> A fresh start for you ✨",
    "slow_down": "⏳ Easy there! Please wait a moment.",
    "cooldown": "⏳ Please wait {s}s before the next game.",
    "muted": "🚫 Too many requests. Please try again in {s}s.",
    "nudge": "💬 Tap <b>PLAY FLAMES</b> to begin!",
    "private_only": "💌 Please chat with me in private to play FLAMES!",
    "open_private": "💌 OPEN BOT",
    "error": "😢 Something went wrong. Please try again.",
    "expired": "⌛ That session expired. Let's start again!",
}

TA: Dict[str, str] = {
    "welcome": (
        "ஹே <b>{name}</b> • &lt;3 🌷\n\n"
        "நான் உங்கள் ⚡ வேகமான, வேடிக்கையான <b>FLAMES காதல் கால்குலேட்டர்</b> 💘\n\n"
        "ஏதேனும் இரு பெயர்களை டைப் செய்யுங்கள் 💞 நொடியில் அவர்களின் பந்தத்தைக் காணுங்கள்.\n\n"
        "👇 <b>மேலும் அறிய உதவி பட்டனை அழுத்துங்கள்</b>"
    ),
    "btn_play": "FLAMES விளையாடு", "btn_how": "எப்படி விளையாடுவது", "btn_about": "பாட் பற்றி",
    "btn_reset": "ரீசெட்", "btn_random": "ரேண்டம் ஜோடி", "btn_daily": "தினசரி சவால்",
    "btn_stats": "என் புள்ளிவிவரம்", "btn_recent": "சமீபத்தியவை", "btn_lang": "மொழி",
    "btn_back": "பின்செல்", "btn_home": "முகப்பு", "btn_cancel": "ரத்து", "btn_again": "மீண்டும் முயற்சி",
    "btn_share": "முடிவைப் பகிர்", "btn_delete": "என் தரவை நீக்கு", "btn_help": "உதவி",
    "btn_group": "என்னை உங்கள் குழுவில் சேர்க்கவும்",
    "ask_first": "💗 <b>முதல் நபரின் பெயரை உள்ளிடவும்</b>\n\n<i>பெயரை டைப் செய்து அனுப்புங்கள்.</i>",
    "ask_second": "💕 <b>இரண்டாவது நபரின் பெயரை உள்ளிடவும்</b>\n\n✅ முதல் பெயர்: <b>{n1}</b>",
    "ask_first_g": "💗 <b>முதல் நபரின் பெயரை உள்ளிடவும்</b>\n\n<i>இந்த செய்திக்கு பதிலளித்து (Reply) பெயரை அனுப்புங்கள்.</i>",
    "ask_second_g": "💕 <b>இரண்டாவது நபரின் பெயரை உள்ளிடவும்</b>\n\n✅ முதல் பெயர்: <b>{n1}</b>\n<i>இந்த செய்திக்கு பதிலளித்து (Reply) பெயரை அனுப்புங்கள்.</i>",
    "how_group": "👥 <b>குழுக்களில்:</b> பாட்டின் செய்திக்கு Reply செய்து ஒவ்வொரு பெயரையும் அனுப்புங்கள், அல்லது <code>/flames Name1 + Name2</code> அனுப்புங்கள்.",
    "not_yours": "🔒 இந்த மெனு அதைத் திறந்தவருக்கு மட்டும். உங்களுக்காக /start அனுப்புங்கள்.",
    "err_empty": "😅 எதுவும் இல்லையே! எழுத்துகளால் ஒரு பெயரை டைப் செய்யுங்கள்.",
    "err_no_letters": "🙈 இதில் எழுத்துகள் எதுவும் இல்லை. சரியான பெயரை (எழுத்துகள் மட்டும்) டைப் செய்யுங்கள்.",
    "err_too_long": "✂️ பெயர் மிக நீளமாக உள்ளது. {max} எழுத்துகளுக்குள் வைக்கவும்.",
    "note_special": "ℹ️ சிறப்பு குறியீடுகள் நீக்கப்பட்டன.",
    "load_title": "உங்கள் பெயர்களை ஆராய்கிறது", "load_done": "உங்கள் முடிவு தயார்!",
    "stage_1": "பெயர்களைப் படிக்கிறது", "stage_2": "எழுத்துகளைப் பொருத்துகிறது",
    "stage_3": "FLAMES எண்ணுகிறது", "stage_4": "முடிவு கார்டைத் தயாரிக்கிறது",
    "result_title": "💕 FLAMES முடிவு 💕", "lbl_first": "முதல் பெயர்", "lbl_second": "இரண்டாம் பெயர்",
    "lbl_rel": "உறவு", "lbl_compat": "பொருத்தம்", "lbl_left": "மீதமுள்ள எழுத்துகள்",
    "same_names": "💞 ஒரே பெயர்கள்! எல்லா எழுத்தும் பொருந்தியதால், மொத்த எழுத்துகளும் எண்ணப்பட்டன.",
    "cat_F": "நண்பர்கள்", "cat_L": "காதலர்கள்", "cat_A": "பாசம்", "cat_M": "திருமணம்", "cat_E": "எதிரிகள்", "cat_S": "உடன்பிறப்புகள்",
    "tag_F": "உண்மையான நண்பன் இதயத்தின் பொக்கிஷம்.",
    "tag_L": "இரு இதயங்கள், ஒரே அழகான பந்தம்!",
    "tag_A": "உங்களுக்குள் இனிய உணர்வுகள் மலர்கின்றன.",
    "tag_M": "நட்சத்திரங்களில் எழுதப்பட்டது: இனிய இல்லற வாழ்வு.",
    "tag_E": "இன்று போட்டியாளர்கள், நாளை அழகான கதை!",
    "tag_S": "குடும்பத்தால் இணைந்தவர்கள், அன்பால் பிணைந்தவர்கள்.",
    "share_text": "💕 FLAMES: {n1} + {n2} = {cat} {emoji} ({pct}%)! உங்களுடையதை முயற்சிக்கவும் 👉",
    "how": (
        "📖 <b>FLAMES விளையாடுவது எப்படி</b>\n\n"
        "1️⃣ <b>FLAMES விளையாடு</b> அழுத்தி இரு பெயர்களை அனுப்புங்கள்.\n"
        "2️⃣ இரு பெயர்களிலும் உள்ள ஒரே எழுத்துகள் ஒன்றுக்கு ஒன்று நீக்கப்படும்.\n"
        "3️⃣ மீதமுள்ள எழுத்துகளை எண்ணி, <b>F-L-A-M-E-S</b> வரிசையில் வரும் எழுத்தை நீக்குங்கள்.\n"
        "4️⃣ ஒரே எழுத்து மிஞ்சும் வரை தொடருங்கள்.\n\n"
        "<b>F</b> நண்பர்கள் 👫  <b>L</b> காதலர்கள் ❤️  <b>A</b> பாசம் 💗\n"
        "<b>M</b> திருமணம் 💍  <b>E</b> எதிரிகள் 😈  <b>S</b> உடன்பிறப்புகள் 🫂\n\n"
        "👇 <b>கீழே ஒரு விருப்பத்தைத் தேர்ந்தெடுங்கள்</b>"
    ),
    "about": (
        "💌 <b>FLAMES லவ் கால்குலேட்டர் பற்றி</b>\n\n"
        "பள்ளியில் நாம் அனைவரும் விளையாடிய FLAMES விளையாட்டை அடிப்படையாகக் கொண்ட சிறிய அழகான விளையாட்டு. "
        "இரண்டு பெயர்களை உள்ளிட்டு அவர்களின் விளையாட்டுத்தனமான பந்தத்தைக் கண்டறியுங்கள் ✨\n\n"
        "🎮 இதுவரை விளையாடியவை: <b>{total}</b>\n"
        "🖼 அனிமே பாணி பட கார்டுகள்\n"
        "🌐 English &amp; தமிழ்\n"
        "⚠️ இது வேடிக்கைக்காக மட்டுமே, உண்மையான கணிப்பு அல்ல!"
    ),
    "daily_intro": (
        "🌅 <b>தினசரி FLAMES சவால்</b>\n\nஇன்றைய ஜோடி:\n<b>{a}</b> 💞 <b>{b}</b>\n\n"
        "FLAMES என்ன சொல்லும்? உங்கள் யூகத்தைத் தேர்ந்தெடுங்கள் 👇"
    ),
    "daily_done": "🌅 இன்றைய சவாலை ஏற்கனவே விளையாடிவிட்டீர்கள் ({guess} → {answer}). நாளை வாருங்கள்!",
    "daily_right": "🎉 <b>சரி!</b> சரியாக யூகித்தீர்கள்.", "daily_wrong": "😅 <b>இம்முறை இல்லை.</b> உங்கள் யூகம் {guess}.",
    "daily_streak": "🔥 தொடர் நாட்கள்: <b>{n}</b>",
    "stats": (
        "📊 <b>உங்கள் FLAMES புள்ளிவிவரம்</b>\n\n🎮 விளையாடிய ஆட்டங்கள்: <b>{games}</b>\n"
        "🏆 சிறந்த பொருத்தம்: <b>{best}</b>\n🌅 தினசரி வெற்றிகள்: <b>{wins}</b>  🔥 தொடர்: <b>{streak}</b>\n\n{dist}"
    ),
    "stats_empty": "📊 <b>உங்கள் FLAMES புள்ளிவிவரம்</b>\n\nஇன்னும் ஆட்டங்கள் இல்லை. <b>FLAMES விளையாடு</b> அழுத்துங்கள்! 💖",
    "recent_title": "🕘 <b>உங்கள் சமீபத்திய முடிவுகள்</b>\n\n{lines}",
    "recent_empty": "🕘 <b>சமீபத்திய முடிவுகள்</b>\n\nஇன்னும் எதுவும் இல்லை. முதலில் ஒரு ஆட்டம் விளையாடுங்கள்! 💖",
    "recent_line": "{emoji} {n1} + {n2} → <b>{cat}</b> ({pct}%)",
    "data_deleted": "🗑 உங்கள் சேமித்த ஆட்டங்களும் புள்ளிவிவரமும் நீக்கப்பட்டன.",
    "lang_title": "🌐 <b>உங்கள் மொழியைத் தேர்ந்தெடுக்கவும்</b>\n\nChoose your language",
    "lang_set": "✅ மொழி தமிழாக மாற்றப்பட்டது.",
    "reset_done": "🔄 <b>ரீசெட் ஆகிவிட்டது!</b> புதிய தொடக்கம் ✨",
    "slow_down": "⏳ கொஞ்சம் பொறுங்கள்! சற்று காத்திருக்கவும்.",
    "cooldown": "⏳ அடுத்த ஆட்டத்திற்கு {s} வினாடி காத்திருக்கவும்.",
    "muted": "🚫 அதிக கோரிக்கைகள். {s} வினாடி கழித்து முயற்சிக்கவும்.",
    "nudge": "💬 தொடங்க <b>FLAMES விளையாடு</b> என்பதை அழுத்துங்கள்!",
    "private_only": "💌 FLAMES விளையாட என்னுடன் தனிப்பட்ட அரட்டையில் பேசுங்கள்!",
    "open_private": "💌 பாட்டைத் திற",
    "error": "😢 ஏதோ தவறு நடந்துவிட்டது. மீண்டும் முயற்சிக்கவும்.",
    "expired": "⌛ அந்த அமர்வு காலாவதியானது. மீண்டும் தொடங்குவோம்!",
}

TABLE = {"en": EN, "ta": TA}

QUOTES = {
    "en": [
        "Love is composed of a single soul inhabiting two bodies.",
        "Every love story is beautiful, but ours is my favourite.",
        "You are my today and all of my tomorrows.",
        "Where there is love, there is life.",
        "In your smile I see something more beautiful than the stars.",
        "Home is wherever I'm with you.",
        "A heart that loves is always young.",
        "Love grows where kindness lives.",
    ],
    "ta": [
        "அன்பு என்பது இரண்டு உடலில் வாழும் ஒரே உயிர்.",
        "ஒவ்வொரு காதல் கதையும் அழகு, ஆனால் நம் கதை எனக்குப் பிடித்தது.",
        "நீ என் இன்றும் என் எல்லா நாளைகளும்.",
        "அன்பு இருக்கும் இடத்தில் உயிர் இருக்கும்.",
        "உன் புன்னகையில் நட்சத்திரங்களை விட அழகானதைக் காண்கிறேன்.",
        "நீ இருக்கும் இடமே என் வீடு.",
        "அன்பு செய்யும் இதயம் எப்போதும் இளமையானது.",
        "அன்பு உள்ள இடத்தில் கருணை வளரும்.",
    ],
}


_SC_SRC = "abcdefghijklmnopqrstuvwxyz"
_SC_DST = "ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘǫʀꜱᴛᴜᴠᴡxʏᴢ"
_SC = {ord(a): b for a, b in zip(_SC_SRC, _SC_DST)}
_SC.update({ord(a.upper()): b for a, b in zip(_SC_SRC, _SC_DST)})


def smallcaps(text: str) -> str:
    """Latin letters -> small-cap glyphs (ᴘʟᴀʏ ꜰʟᴀᴍᴇꜱ). Emoji, digits and Tamil are left untouched.
    Telegram can't style button text, so Unicode small caps is how buttons get that look."""
    return text.translate(_SC)


_SKIP = re.compile(r"(<[^>]*>|&#?\w+;|\{[^}]*\})")   # HTML tags, entities and {placeholders} must stay untouched


def smallcaps_markup(text: str) -> str:
    """Small caps for the readable text only: tags like <b>, entities like &lt; and {name} placeholders are kept."""
    return "".join(part if i % 2 else smallcaps(part) for i, part in enumerate(_SKIP.split(text)))


def norm_lang(lang: str | None) -> str:
    return lang if lang in TABLE else DEFAULT_LANG


def t(lang: str, key: str, **kw) -> str:
    text = TABLE[norm_lang(lang)].get(key) or EN[key]
    return text.format(**kw) if kw else text


def quote(lang: str, rng: random.Random | None = None) -> str:
    return (rng or random).choice(QUOTES[norm_lang(lang)])
