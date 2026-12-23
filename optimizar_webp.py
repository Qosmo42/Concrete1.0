"""
Optimizador y Auditor de WebP Animados — Shiro-ls
-------------------------------------------------
En 3 líneas, ¿qué hace este archivo?
1. Convierte y comprime grabaciones crudas (.mp4, .mov, .mkv, .gif o .webp pesados) a WebP animado ultraligero usando FFmpeg con perfil de texto/UI.
2. Audita tus archivos JSON en 'datos/' ('pasos_base_*.json' y guías) para listar qué archivos .gif ya existen, cuánto pesan y cuáles faltan por grabar.
3. Te avisa automáticamente si alguna animación supera el umbral de 250 KB para mantener rápida tu KAMRUI E3B.

Ejemplos de uso:
  • Auditar avance y pesos actuales:
      python optimizar_webp.py --auditar
  • Comprimir todos los videos de una carpeta a WebP (10 FPS, máx. 640 px para menús comunes):
      python optimizar_webp.py crudos_comunes media/illustrator/comunes --fps 10 --ancho 640
  • Comprimir pasos de lienzo (12 FPS, máx. 720 px):
      python optimizar_webp.py crudos_pasos media/illustrator --fps 12 --ancho 720
"""

import argparse
import json
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Dict, List, Set, Tuple

EXTENSIONES_SOPORTADAS = {".mp4", ".mov", ".mkv", ".avi", ".webm", ".gif", ".webp"}
EXTENSIONES_SALIDA_VALIDAS = (".mp4", ".webm", ".webp", ".gif")
LIMITE_KB_RECOMENDADO = 250.0


def verificar_ffmpeg() -> str:
    """Comprueba que ffmpeg esté disponible en el PATH del sistema."""
    ruta = shutil.which("ffmpeg")
    if not ruta:
        print("\n❌ No se encontró 'ffmpeg' en tu sistema.")
        print("👉 En Windows puedes instalarlo en 1 comando con:")
        print("   winget install Gyan.FFmpeg")
        print("   (Luego cierra y vuelve a abrir tu terminal).\n")
        sys.exit(1)
    return ruta


def convertir_a_webp(
    origen: Path,
    destino: Path,
    fps: int = 12,
    ancho_max: int = 720,
    calidad: int = 72,
    sobrescribir: bool = False,
) -> Tuple[bool, str]:
    """Convierte un video o GIF a WebP animado optimizado para interfaces Adobe."""
    if destino.exists() and not sobrescribir:
        return False, f"⏭️  Omitido (ya existe): {destino.name} (usa --sobrescribir para reemplazar)"

    destino.parent.mkdir(parents=True, exist_ok=True)

    # Filtro: ajusta FPS, reduce solo si excede ancho_max (sin agrandar ni deformar)
    # y mantiene dimensiones pares con escalado Lanczos (texto nítido).
    filtro_video = f"fps={fps},scale='min({ancho_max},iw)':-2:flags=lanczos"

    comando = [
        "ffmpeg",
        "-y",
        "-loglevel",
        "error",
        "-i",
        str(origen),
        "-vf",
        filtro_video,
        "-c:v",
        "libwebp",
        "-lossless",
        "0",
        "-compression_level",
        "6",
        "-q:v",
        str(calidad),
        "-preset",
        "text",
        "-loop",
        "0",
        "-an",
        str(destino),
    ]

    resultado = subprocess.run(comando, capture_output=True, text=True)
    if resultado.returncode != 0:
        return False, f"❌ Error convirtiendo '{origen.name}': {resultado.stderr.strip()}"

    kb_origen = origen.stat().st_size / 1024
    kb_destino = destino.stat().st_size / 1024
    ahorro = (1 - (kb_destino / kb_origen)) * 100 if kb_origen > 0 else 0
    alerta = " ⚠️ (>250 KB, prueba bajar --fps o --calidad)" if kb_destino > LIMITE_KB_RECOMENDADO else ""

    return (
        True,
        f"✅ {origen.name} ({kb_origen:.1f} KB) → {destino.name} ({kb_destino:.1f} KB | ahorro {ahorro:+.0f}%){alerta}",
    )


def convertir_a_mp4(
    origen: Path,
    destino: Path,
    fps: int = 15,
    ancho_max: int = 720,
    crf: int = 28,
    sobrescribir: bool = False,
) -> Tuple[bool, str]:
    """
    Convierte una grabación cruda a MP4 H.264 mudo ultraligero (yuv420p + faststart)
    ideal para la interfaz oscura de Adobe (permite pausa, reinicio y 0.5x en el navegador).
    """
    if destino.exists() and not sobrescribir:
        return False, f"⏭️  Omitido (ya existe): {destino.name} (usa --sobrescribir para reemplazar)"

    destino.parent.mkdir(parents=True, exist_ok=True)
    filtro_video = f"fps={fps},scale='min({ancho_max},iw)':-2:flags=lanczos"

    comando = [
        "ffmpeg",
        "-y",
        "-loglevel",
        "error",
        "-i",
        str(origen),
        "-vf",
        filtro_video,
        "-c:v",
        "libx264",
        "-preset",
        "slow",
        "-crf",
        str(crf),
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        "-an",
        str(destino),
    ]

    resultado = subprocess.run(comando, capture_output=True, text=True)
    if resultado.returncode != 0:
        return False, f"❌ Error convirtiendo '{origen.name}': {resultado.stderr.strip()}"

    kb_origen = origen.stat().st_size / 1024
    kb_destino = destino.stat().st_size / 1024
    ahorro = (1 - (kb_destino / kb_origen)) * 100 if kb_origen > 0 else 0
    alerta = " ⚠️ (>250 KB, prueba subir --crf o bajar --fps)" if kb_destino > LIMITE_KB_RECOMENDADO else ""

    return (
        True,
        f"✅ {origen.name} ({kb_origen:.1f} KB) → {destino.name} ({kb_destino:.1f} KB | ahorro {ahorro:+.0f}%){alerta}",
    )


def _resolver_media_existente(ruta_media: str) -> Path | None:
    """Busca en disco .mp4 -> .webm -> .webp -> .gif para el mismo nombre base."""
    p = Path(ruta_media.replace("\\", "/"))
    for ext in EXTENSIONES_SALIDA_VALIDAS:
        candidato = p.with_suffix(ext)
        if candidato.is_file():
            return candidato
    return p if p.is_file() else None


def _ruta_como_gif(ruta_media: str) -> str:
    """Normaliza la ruta multimedia para auditar siempre archivos .gif."""
    ruta_limpia = ruta_media.replace("\\", "/")
    p = Path(ruta_limpia)
    if p.suffix.lower() != ".gif":
        return str(p.with_suffix(".gif")).replace("\\", "/")
    return ruta_limpia


def extraer_medias_de_pasos(pasos: List[dict], destino: Set[str]) -> None:
    """Recorre recursivamente pasos y bifurcaciones para recolectar rutas 'media' (.gif)."""
    for item in pasos:
        if not isinstance(item, dict):
            continue
        if item.get("tipo") == "bifurcacion":
            for rama in item.get("ramas", []):
                extraer_medias_de_pasos(rama.get("pasos", []), destino)
        elif item.get("media"):
            destino.add(_ruta_como_gif(str(item["media"])))


def auditar_media(carpeta_datos: Path) -> None:
    """Compara las rutas 'media' (.gif) declaradas en datos/ contra los archivos en disco."""
    if not carpeta_datos.exists():
        print(f"\n❌ No se encontró la carpeta '{carpeta_datos}/'. Ejecuta este script desde la raíz de Shiro-ls.\n")
        sys.exit(1)

    rutas_comunes: Set[str] = set()
    rutas_guias: Set[str] = set()

    # 1. Leer pasos_base_*.json
    for archivo in sorted(carpeta_datos.glob("pasos_base_*.json")):
        try:
            datos = json.loads(archivo.read_text(encoding="utf-8"))
            if isinstance(datos, dict):
                for bloque in datos.values():
                    if isinstance(bloque, dict) and bloque.get("media"):
                        rutas_comunes.add(_ruta_como_gif(str(bloque["media"])))
        except Exception as err:
            print(f"⚠️ No se pudo leer {archivo.name}: {err}")

    # 2. Leer guías (illustrator.json, photoshop.json, indesign.json; ignorar bloques/sinónimos)
    for archivo in sorted(carpeta_datos.glob("*.json")):
        if archivo.name.startswith(("pasos_base_", "bloque_", "sinonimos_")):
            continue
        try:
            datos = json.loads(archivo.read_text(encoding="utf-8"))
            if isinstance(datos, list):
                for ficha in datos:
                    extraer_medias_de_pasos(ficha.get("pasos", []), rutas_guias)
        except Exception as err:
            print(f"⚠️ No se pudo leer {archivo.name}: {err}")

    def reportar_grupo(titulo: str, rutas: Set[str]) -> Tuple[int, int, float]:
        existentes: List[Tuple[str, float]] = []
        faltantes: List[str] = []
        pesados: List[Tuple[str, float]] = []

        for r in sorted(rutas):
            p = _resolver_media_existente(r)
            if p is not None:
                kb = p.stat().st_size / 1024
                existentes.append((str(p).replace("\\", "/"), kb))
                if kb > LIMITE_KB_RECOMENDADO:
                    pesados.append((str(p).replace("\\", "/"), kb))
            else:
                faltantes.append(r)

        total_kb = sum(kb for _, kb in existentes)
        print(f"\n📂 {titulo}")
        print(f"   • Listos: {len(existentes)} / {len(rutas)} | Peso acumulado: {total_kb / 1024:.2f} MB")

        if pesados:
            print(f"   • ⚠️ Archivos por encima de {LIMITE_KB_RECOMENDADO:.0f} KB ({len(pesados)}):")
            for r, kb in pesados[:10]:
                print(f"     - {r} ({kb:.1f} KB)")

        if faltantes:
            mostrar = faltantes[:10]
            print(f"   • ⏳ Pendientes por grabar ({len(faltantes)}):")
            for r in mostrar:
                print(f"     - {r}")
            if len(faltantes) > len(mostrar):
                print(f"     ... y {len(faltantes) - len(mostrar)} más.")

        return len(existentes), len(rutas), total_kb

    print("=" * 68)
    print("🔎 AUDITORÍA MULTIMEDIA (.mp4 / .webm / .webp / .gif) — SHIRO-LS")
    print("=" * 68)

    ok_c, tot_c, kb_c = reportar_grupo("Bloques comunes (pasos_base_*.json)", rutas_comunes)
    ok_g, tot_g, kb_g = reportar_grupo("Pasos particulares (guías activas)", rutas_guias)

    print("\n" + "-" * 68)
    print(
        f"📊 TOTAL GLOBAL: {ok_c + ok_g} / {tot_c + tot_g} archivos .gif listos "
        f"| Peso total en disco: {(kb_c + kb_g) / 1024:.2f} MB"
    )
    print("=" * 68 + "\n")


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Convierte videos/GIFs a WebP optimizado para Shiro-ls o audita archivos faltantes."
    )
    parser.add_argument("entrada", nargs="?", help="Archivo o carpeta con grabaciones crudas (.mp4, .gif, etc.)")
    parser.add_argument("salida", nargs="?", help="Carpeta destino para los clips optimizados")
    parser.add_argument("--formato", choices=["mp4", "webp"], default="mp4", help="Formato de salida: mp4 (recomendado, con pausa/0.5x) o webp")
    parser.add_argument("--fps", type=int, default=12, help="Cuadros por segundo (10 para menús, 12-15 para lienzo)")
    parser.add_argument("--ancho", type=int, default=720, help="Ancho máximo en píxeles (640 para menús, 720 para lienzo)")
    parser.add_argument("--calidad", type=int, default=72, help="Calidad WebP de 0 a 100 (recomendado: 70-75)")
    parser.add_argument("--crf", type=int, default=28, help="Factor CRF para MP4 H.264 (26-30 recomendado para UI)")
    parser.add_argument("--sobrescribir", action="store_true", help="Reemplaza archivos si ya existen en destino")
    parser.add_argument("--auditar", action="store_true", help="Revisa qué clips existen (.mp4/.webp/.gif), cuánto pesan y cuáles faltan")
    parser.add_argument("--datos", default="datos", help="Carpeta con los JSON del proyecto (por defecto: datos)")

    args = parser.parse_args()

    if args.auditar:
        auditar_media(Path(args.datos))
        return

    if not args.entrada or not args.salida:
        parser.print_help()
        print("\n💡 Tip rápido: ejecuta 'python optimizar_webp.py --auditar' para ver tus pendientes.\n")
        return

    verificar_ffmpeg()

    ruta_entrada = Path(args.entrada)
    ruta_salida = Path(args.salida)

    if not ruta_entrada.exists():
        print(f"\n❌ No existe la ruta de entrada: {ruta_entrada}\n")
        sys.exit(1)

    archivos: List[Path] = []
    if ruta_entrada.is_file():
        archivos = [ruta_entrada]
    else:
        archivos = [
            p for p in sorted(ruta_entrada.iterdir())
            if p.is_file() and p.suffix.lower() in EXTENSIONES_SOPORTADAS
        ]

    if not archivos:
        print(f"\n⚠️ No se encontraron archivos compatibles en '{ruta_entrada}'.\n")
        return

    print(f"\n🎞️  Procesando {len(archivos)} archivo(s) → {ruta_salida} (formato={args.formato}, FPS={args.fps}, ancho≤{args.ancho}px)\n")
    convertidos = 0
    for archivo in archivos:
        if args.formato == "mp4":
            destino = ruta_salida / f"{archivo.stem}.mp4"
            ok, mensaje = convertir_a_mp4(
                origen=archivo,
                destino=destino,
                fps=args.fps,
                ancho_max=args.ancho,
                crf=args.crf,
                sobrescribir=args.sobrescribir,
            )
        else:
            destino = ruta_salida / f"{archivo.stem}.webp"
            ok, mensaje = convertir_a_webp(
                origen=archivo,
                destino=destino,
                fps=args.fps,
                ancho_max=args.ancho,
                calidad=args.calidad,
                sobrescribir=args.sobrescribir,
            )
        print(mensaje)
        if ok:
            convertidos += 1

    print(f"\n🏁 Listo: {convertidos} de {len(archivos)} archivos optimizados.\n")


if __name__ == "__main__":
    main()