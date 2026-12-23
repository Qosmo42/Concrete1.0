# ============================================================
# Umoni — Worker local de transcrição de voz (faster-whisper)
# Mantém o modelo Whisper carregado em memória e recebe caminhos
# de arquivos WAV via stdin (JSON por linha), respondendo via stdout.
# ============================================================
import sys
import json
import os

# Garante UTF-8 no Windows
sys.stdin.reconfigure(encoding='utf-8')
sys.stdout.reconfigure(encoding='utf-8')
sys.stderr.reconfigure(encoding='utf-8')

def send(obj):
    sys.stdout.write(json.dumps(obj, ensure_ascii=False) + '\n')
    sys.stdout.flush()

def main():
    model_size = os.environ.get('UMONI_WHISPER_MODEL', 'base')
    try:
        from faster_whisper import WhisperModel
        model = WhisperModel(model_size, device='cpu', compute_type='int8')
        send({'status': 'ready', 'model': model_size})
    except Exception as e:
        send({'status': 'fatal', 'message': f'Erro ao carregar Whisper local: {e}'})
        sys.exit(1)

    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            req = json.loads(line)
            wav_path = req.get('path')
            lang = req.get('language', 'pt')
            agent_name = str(req.get('agentName') or 'Umoni').strip() or 'Umoni'
            if not wav_path or not os.path.exists(wav_path):
                send({'status': 'error', 'message': 'Arquivo de áudio não encontrado.'})
                continue

            segments, _info = model.transcribe(
                wav_path,
                language=lang,
                initial_prompt=f'{agent_name}, Hey {agent_name}, Ok {agent_name}, Ei {agent_name}, Oi {agent_name}.',
                vad_filter=True,
                condition_on_previous_text=False,
                no_speech_threshold=0.6,
                beam_size=3
            )
            text = ' '.join(seg.text.strip() for seg in segments if seg.text).strip()
            if text:
                send({'status': 'ok', 'text': text})
            else:
                send({'status': 'error', 'message': 'Não entendi o áudio.'})
        except Exception as e:
            send({'status': 'error', 'message': str(e)})

if __name__ == '__main__':
    main()
