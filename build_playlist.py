
import urllib.request
import re

BASE_URL = "https://iptv-org.github.io/iptv/countries/"

SOURCES = {
    "Tyrkiske": "tr.m3u",
    "Danske": "dk.m3u",
    "Internationale": "uk.m3u",
}

playlist = ["#EXTM3U"]
seen = set()

for group, filename in SOURCES.items():
    print("Henter:", group)

    url = BASE_URL + filename

    request = urllib.request.Request(
        url,
        headers={"User-Agent": "My-IPTV"}
    )

    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            content = response.read().decode("utf-8-sig")

        lines = content.splitlines()
        current_info = None

        for line in lines:
            line = line.strip()

            if line.startswith("#EXTINF:"):
                current_info = line

            elif line.startswith("http") and current_info:
                stream = line

                if stream not in seen:
                    seen.add(stream)

                    current_info = re.sub(
                        r'group-title="[^"]*"',
                        f'group-title="{group}"',
                        current_info
                    )

                    if 'group-title=' not in current_info:
                        current_info = current_info.replace(
                            ",",
                            f' group-title="{group}",',
                            1
                        )

                    playlist.append(current_info)
                    playlist.append(stream)

                current_info = None

    except Exception as e:
        print(f"Fejl ved {group}: {e}")
        raise

with open("playlist.m3u", "w", encoding="utf-8") as file:
    file.write("\n".join(playlist) + "\n")

print("Færdig! Antal kanaler:", len(seen))
