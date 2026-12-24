SERVICE_CATEGORIES = {

    "Игры": {
        "Steam Store": "https://store.steampowered.com/",
        "Steam Community": "https://steamcommunity.com/",
        "Steam Workshop": "https://steamcommunity.com/workshop/",
        "Steam Support": "https://help.steampowered.com/",

        "EA": "https://www.ea.com/",
        "EA Help": "https://help.ea.com/",
        "EA Account": "https://myaccount.ea.com/",
        "Apex Legends": "https://www.ea.com/games/apex-legends",

        "Ubisoft": "https://www.ubisoft.com/",
        "Ubisoft Connect": "https://ubisoftconnect.com/",
        "Rainbow Six Siege": "https://www.ubisoft.com/en-us/game/rainbow-six/siege",

        "Helldivers 2": "https://www.playstation.com/en-us/games/helldivers-2/",
        "Arrowhead": "https://www.arrowheadgamestudios.com/",

        "Epic Games": "https://store.epicgames.com/",
        "Battle.net": "https://www.battle.net/",
        "Rockstar Games": "https://www.rockstargames.com/",
        "Xbox": "https://www.xbox.com/",
        "PlayStation": "https://www.playstation.com/",
        "GOG": "https://www.gog.com/",
        "Riot Games": "https://www.riotgames.com/",
    },

    "Искусственный интеллект": {
        "ChatGPT": "https://chatgpt.com/",
        "OpenAI": "https://openai.com/",
        "OpenAI Platform": "https://platform.openai.com/",

        "Gemini": "https://gemini.google.com/",
        "Google AI Studio": "https://aistudio.google.com/",
        "Google AI": "https://ai.google.dev/",
        "NotebookLM": "https://notebooklm.google.com/",

        "Claude": "https://claude.ai/",
        "Anthropic": "https://www.anthropic.com/",

        "Grok": "https://grok.com/",
        "Perplexity": "https://www.perplexity.ai/",
        "Microsoft Copilot": "https://copilot.microsoft.com/",
        "GitHub Copilot": "https://github.com/features/copilot",

        "DeepSeek": "https://chat.deepseek.com/",
        "Qwen": "https://chat.qwen.ai/",
        "Mistral": "https://chat.mistral.ai/",

        "Hugging Face": "https://huggingface.co/",
        "OpenRouter": "https://openrouter.ai/",
        "Cursor": "https://cursor.com/",
        "Character AI": "https://character.ai/",

        "Midjourney": "https://www.midjourney.com/",
        "Leonardo AI": "https://leonardo.ai/",
        "ElevenLabs": "https://elevenlabs.io/",
        "Suno": "https://suno.com/",
        "Runway": "https://runwayml.com/",
        "Blackbox AI": "https://www.blackbox.ai/",
    },

    "Мультимедиа": {
        "YouTube": "https://www.youtube.com/",
        "YouTube Music": "https://music.youtube.com/",
        "Twitch": "https://www.twitch.tv/",
        "Spotify": "https://open.spotify.com/",
        "SoundCloud": "https://soundcloud.com/",
        "TikTok": "https://www.tiktok.com/",
        "Vimeo": "https://vimeo.com/",
    },

    "Социальные сети": {
        "Telegram Web": "https://web.telegram.org/",
        "Telegram": "https://telegram.org/",
        "Telegram Links": "https://t.me/",
        "Discord": "https://discord.com/",
        "Discord Status": "https://discordstatus.com/",
        "Instagram": "https://www.instagram.com/",
        "WhatsApp": "https://web.whatsapp.com/",
        "Facebook": "https://www.facebook.com/",
        "X": "https://x.com/",
        "Reddit": "https://www.reddit.com/",
    },

    "Контрольные сайты": {
        "Google": "https://www.google.com/",
        "Yandex": "https://ya.ru/",
        "Microsoft": "https://www.microsoft.com/",
        "GitHub": "https://github.com/",
        "Wikipedia": "https://www.wikipedia.org/",
        "Ubuntu": "https://ubuntu.com/",
    },
}


def get_all_services():
    result = {}

    for category in SERVICE_CATEGORIES.values():
        result.update(category)

    return result


def get_service_count():
    return sum(
        len(category)
        for category in SERVICE_CATEGORIES.values()
    )


if __name__ == "__main__":

    print("FreeNet Service Catalog")
    print("=" * 45)

    for name, category in SERVICE_CATEGORIES.items():
        print(f"{name}: {len(category)}")

    print("=" * 45)
    print(f"Всего сервисов: {get_service_count()}")