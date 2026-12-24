"""VagaXcore command-line interface (``vagaxcore`` / ``vxcore``)."""
from __future__ import annotations

import argparse
import importlib.util
import os
import sys
from pathlib import Path

from vagaxcore import __version__
from vagaxcore.core import scheduler, update_check, updater
from vagaxcore.core.config import list_packs, load_config, load_env_vars, resolve_data_dir, validate_config
from vagaxcore.core.platform_utils import notify
from vagaxcore.onboarding.wizard import run_init
from vagaxcore.pipeline import run_pipeline
from vagaxcore.web.server import run_server

BANNER = (
    "                                   ██╗     ██╗                                  \n"
    "██╗   ██╗ █████╗  ██████╗  █████╗  ╚██╗   ██╔╝  ██████╗ ██████╗ ██████╗ ███████╗\n"
    "██║   ██║██╔══██╗██╔════╝ ██╔══██╗  ╚██╗ ██╔╝  ██╔════╝██╔═══██╗██╔══██╗██╔════╝\n"
    "██║   ██║███████║██║  ███╗███████║   ╚████╔╝   ██║     ██║   ██║██████╔╝█████╗  \n"
    "╚██╗ ██╔╝██╔══██║██║   ██║██╔══██║   ██╔═██╗   ██║     ██║   ██║██╔══██╗██╔══╝  \n"
    " ╚████╔╝ ██║  ██║╚██████╔╝██║  ██║  ██╔╝  ██╗  ╚██████╗╚██████╔╝██║  ██║███████╗\n"
    "  ╚═══╝  ╚═╝  ╚═╝ ╚═════╝ ╚═╝  ╚═╝ ██╔╝    ██╗  ╚═════╝ ╚═════╝ ╚═╝  ╚═╝╚══════╝\n"
    "                                   ╚═╝     ╚═╝                                  \n"
    "                  Local-First · Sem Login · Open Source (MIT)"
)


def _configure_stdio() -> None:
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            try:
                stream.reconfigure(encoding="utf-8", errors="replace")
            except OSError:
                continue


def _writes_to_journal() -> bool:
    """Whether systemd runs this command as a service, with the output going to its journal."""
    try:
        info = os.fstat(sys.stdout.fileno())
    except (OSError, ValueError, AttributeError):
        return False
    return os.environ.get("JOURNAL_STREAM") == f"{info.st_dev}:{info.st_ino}"


def _print_update_notice(
    data_dir: Path,
    *,
    config: dict | None = None,
    allow_network: bool = True,
    verbose: bool = False,
    scheduled: bool = False,
) -> None:
    """Show one update notice: always in ``doctor``, once a day in ``run``, on the desktop when scheduled."""
    cfg = config
    if cfg is None:
        try:
            cfg = load_config(data_dir)
        except Exception:
            cfg = {}
    info = update_check.check_for_update(
        data_dir,
        config=cfg,
        allow_network=allow_network,
    )
    latest = info.get("latest_version")
    if info["update_available"] and latest:
        if scheduled:
            if update_check.should_notify(data_dir, latest, "desktop"):
                notify(f"VagaXcore v{latest} disponível", "Abra o VagaXcore e clique em Atualizar agora.")
            return
        if not verbose and not update_check.should_notify(data_dir, latest, "terminal"):
            return
        print(
            f"\nNova versão disponível: v{info['latest_version']} "
            f"(atual: v{info['current_version']})."
        )
        print(f"  Notas: {info['release_url']}")
        print(f"  Atualizar: {info['update_command']}")
    elif verbose:
        if not info["enabled"]:
            print("  Atualizações: checagem desativada")
        elif info.get("latest_version"):
            print(f"  Atualizações: você já está na versão mais recente (v{info['current_version']})")
        else:
            print("  Atualizações: indisponível (sem conexão no momento)")


def _cmd_init(args: argparse.Namespace) -> int:
    data_dir = resolve_data_dir(args.data_dir)
    tracks = [t.strip() for t in args.tracks.split(",") if t.strip()] if args.tracks else None
    cv_path = Path(args.cv).expanduser().resolve() if args.cv else None
    summary = run_init(
        data_dir,
        pack_name=args.pack,
        cv_path=cv_path,
        display_name=args.name,
        level=args.level,
        city=args.city,
        state_code=args.state,
        tracks=tracks,
        area=args.area,
        specialty=args.specialty,
        non_interactive=bool(args.non_interactive),
    )
    print(f"Configuração criada em: {summary['data_dir']}")
    print(f"  - config.yml: {summary['config_path']}")
    print(f"  - candidate_profile.yml: {summary['profile_path']}")
    print(
        f"  - Nível alvo: {', '.join(summary['target_levels'])} "
        f"(only_internships={summary['only_internships']})"
    )
    print(f"  - Competências carregadas: {summary['skills_count']}")
    print("\nPróximos passos:")
    print("  uv run vxcore doctor")
    print("  uv run vxcore run")
    print("  uv run vxcore serve")
    return 0


def _cmd_run(args: argparse.Namespace) -> int:
    data_dir = resolve_data_dir(args.data_dir)
    selected = [s.strip() for s in args.sources.split(",") if s.strip()] if args.sources else None
    status = run_pipeline(
        data_dir,
        refresh=bool(args.refresh),
        rerender=bool(args.rerender),
        selected_sources=selected,
        playwright=bool(args.playwright),
        open_browser=not bool(args.no_open),
        resolve_employer=bool(args.resolve_employer),
    )
    print(
        f"Concluído ({status['mode']}): {status['kept']} vagas mantidas "
        f"({status['recommended']} com Fit >= 75), {status['dropped']} descartadas."
    )
    # The journal check covers schedules installed before --scheduled existed.
    scheduled = bool(args.scheduled or _writes_to_journal())
    _print_update_notice(data_dir, allow_network=not bool(args.rerender), scheduled=scheduled)
    return 0


def _cmd_serve(args: argparse.Namespace) -> int:
    data_dir = resolve_data_dir(args.data_dir)
    run_server(
        data_dir,
        host=args.host,
        port=args.port,
        reload_watch=not bool(args.no_reload),
        new_key=bool(args.new_key),
    )
    return 0


def _cmd_doctor(args: argparse.Namespace) -> int:
    data_dir = resolve_data_dir(args.data_dir)
    print(BANNER)
    print(f"\nVagaXcore v{__version__} - Diagnóstico do ambiente")
    print(f"  Python: {sys.version.split()[0]} ({sys.platform})")
    print(f"  Dados locais: {data_dir}")
    print(f"  Packs disponíveis: {', '.join(list_packs()) or 'nenhum encontrado'}")

    has_jobspy = importlib.util.find_spec("jobspy") is not None
    has_playwright = importlib.util.find_spec("playwright") is not None
    print(f"  Opcional python-jobspy (Indeed/Glassdoor): {'OK' if has_jobspy else 'não instalado (uv sync --extra boards)'}")
    print(f"  Opcional playwright (render JS): {'OK' if has_playwright else 'não instalado (uv sync --extra playwright)'}")

    env = load_env_vars()
    byok = [k for k in ("TAVILY_API_KEY", "SERPER_API_KEY", "BRAVE_API_KEY") if env.get(k)]
    print(f"  BYOK linkedin_posts: {', '.join(byok) if byok else 'nenhuma chave (opcional; etapas core não exigem chave)'}")

    config_path = data_dir / "config.yml"
    if not config_path.exists():
        print("  Configuração: AUSENTE (execute `uv run vxcore init` para criar data/config.yml)")
        return 1

    try:
        cfg = load_config(data_dir)
        errors = validate_config(cfg)
    except Exception as exc:
        print(f"  Configuração: ERRO ao carregar ({exc})")
        return 1

    if errors:
        print("  Validação: FALHOU")
        for err in errors:
            print(f"    - {err}")
        return 1

    print("  Validação: OK")
    _print_update_notice(data_dir, config=cfg, allow_network=True, verbose=True)
    return 0


def _cmd_update(args: argparse.Namespace) -> int:
    data_dir = resolve_data_dir(args.data_dir)
    info = update_check.check_for_update(data_dir, force=True, ignore_opt_out=True)
    latest = info.get("latest_version")
    if info["source"] != "network" or not latest:
        print("Não foi possível consultar o GitHub agora. Verifique a conexão e tente de novo.", file=sys.stderr)
        return 1
    if not info["update_available"]:
        print(f"Você já está na versão mais recente (v{info['current_version']}).")
        return 0
    print(f"Nova versão disponível: v{latest} (atual: v{info['current_version']}).")
    print(f"  Notas: {info['release_url']}")
    if args.check or not info["can_update"]:
        print(f"  Atualizar: {info['update_command']}")
        return 0
    if not args.yes:
        try:
            answer = input("Atualizar agora? Seus dados serão preservados. [S/n] ").strip().lower()
        except EOFError:
            answer = "n"
        if answer not in ("", "s", "sim", "y", "yes"):
            return 0
    print("Baixando e verificando...")
    updater.hand_over(updater.prepare_update(data_dir))
    return 0


def _cmd_schedule(args: argparse.Namespace) -> int:
    data_dir = resolve_data_dir(args.data_dir)
    action = args.schedule_action
    if action == "install":
        result = scheduler.install_schedule(
            data_dir,
            run_time=args.time,
            frequency=args.frequency,
            weekday=args.weekday,
            dry_run=bool(args.dry_run),
        )
        freq_label = scheduler.FREQUENCIES.get(result["frequency"], result["frequency"])
        print(
            f"Agendamento ({result['platform']}), frequência {freq_label}, "
            f"horário {result['run_time']}:"
        )
        if args.dry_run:
            if result["platform"] == "windows":
                print(result["xml"])
            elif result["platform"] == "macos":
                print(result["plist"])
            else:
                print("--- service ---")
                print(result["service"])
                print("--- timer ---")
                print(result["timer"])
        else:
            print("  Instalado com sucesso.")
        return 0
    if action == "status":
        status = scheduler.schedule_status(data_dir=data_dir)
        print(
            f"Agendamento ({status['platform']}): instalado={status['installed']} "
            f"(disponível={status['available']}, frequência={status.get('frequency', 'daily')}, "
            f"horário={status.get('run_time', '08:30')})"
        )
        if status.get("in_container"):
            print(f"  Em container Docker, agende no host: {status['host_command']}")
        if status.get("output"):
            print(status["output"])
        return 0
    if action == "remove":
        result = scheduler.remove_schedule(data_dir=data_dir)
        print(f"Agendamento removido ({result['platform']}).")
        return 0
    return 1


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="vxcore",
        description="VagaXcore (Vaga Score + Vagas Core): Local-First, ATS-Aware Job Scout",
    )
    parser.add_argument("--version", action="version", version=f"vagaxcore {__version__}")
    sub = parser.add_subparsers(dest="command", required=True)

    p_init = sub.add_parser("init", help="Onboarding local (gera data/config.yml e candidate_profile.yml)")
    p_init.add_argument("--pack", default="tech-br", help="Pack de área (padrão: tech-br)")
    p_init.add_argument("--cv", help="Caminho opcional de currículo (.pdf, .txt ou .md)")
    p_init.add_argument("--name", help="Nome ou apelido do perfil")
    p_init.add_argument("--level", help="Nível alvo: estagio, trainee, junior, pleno ou senior")
    p_init.add_argument("--city", help="Cidade principal")
    p_init.add_argument("--state", help="Sigla do estado (UF)")
    p_init.add_argument("--tracks", help="Trilhas separadas por vírgula (ex: backend,data_ai)")
    p_init.add_argument("--area", help="Área de busca (ex: design, programming, security)")
    p_init.add_argument("--specialty", help="Especialidade que mais interessa (não exige experiência); outras da mesma área continuam na busca")
    p_init.add_argument("--non-interactive", action="store_true", help="Não perguntar no terminal")
    p_init.add_argument("--data-dir", help="Diretório de dados local (padrão: ./data)")
    p_init.set_defaults(func=_cmd_init)

    p_run = sub.add_parser("run", help="Coleta, deduplica, pontua e gera telas estáticas")
    p_run.add_argument("--refresh", action="store_true", help="Ignora cache e busca novamente")
    p_run.add_argument("--rerender", action="store_true", help="Apenas reavalia e renderiza dados locais")
    p_run.add_argument("--sources", help="Lista de fontes separadas por vírgula")
    p_run.add_argument("--playwright", action="store_true", help="Ativa Playwright opcional em fontes JS")
    p_run.add_argument("--resolve-employer", action="store_true", help="Abre páginas do empregador para confirmar modalidade/data")
    p_run.add_argument("--no-open", action="store_true", help="Não abre o navegador ao concluir")
    p_run.add_argument("--scheduled", action="store_true", help=argparse.SUPPRESS)
    p_run.add_argument("--data-dir", help="Diretório de dados local (padrão: ./data)")
    p_run.set_defaults(func=_cmd_run)

    p_serve = sub.add_parser("serve", help="Inicia o servidor web local (127.0.0.1:7433)")
    p_serve.add_argument("--host", help="Host de bind (padrão: config ou 127.0.0.1)")
    p_serve.add_argument("--port", type=int, help="Porta HTTP (padrão: config ou 7433)")
    p_serve.add_argument("--no-reload", action="store_true", help="Desativa auto-reload")
    p_serve.add_argument("--new-key", action="store_true", help="Gera nova chave de acesso para uso externo")
    p_serve.add_argument("--data-dir", help="Diretório de dados local (padrão: ./data)")
    p_serve.set_defaults(func=_cmd_serve)

    p_doctor = sub.add_parser("doctor", help="Verifica Python, dependências opcionais, pack e config")
    p_doctor.add_argument("--data-dir", help="Diretório de dados local (padrão: ./data)")
    p_doctor.set_defaults(func=_cmd_doctor)

    p_update = sub.add_parser("update", help="Verifica e instala a versão mais recente")
    p_update.add_argument("--check", action="store_true", help="Apenas verifica, sem instalar")
    p_update.add_argument("--yes", "-y", action="store_true", help="Atualiza sem perguntar")
    p_update.add_argument("--data-dir", help="Diretório de dados local (padrão: ./data)")
    p_update.set_defaults(func=_cmd_update)

    p_sched = sub.add_parser("schedule", help="Gerencia agendamento automático (systemd --user / Task Scheduler)")
    sched_sub = p_sched.add_subparsers(dest="schedule_action", required=True)
    for action in ("install", "status", "remove"):
        sp = sched_sub.add_parser(action)
        sp.add_argument("--data-dir", help="Diretório de dados local (padrão: ./data)")
        if action == "install":
            sp.add_argument(
                "--frequency",
                choices=tuple(scheduler.FREQUENCIES),
                default="daily",
                help="Frequência: daily, weekdays, every_12h, every_6h ou weekly (padrão: daily)",
            )
            sp.add_argument("--time", default="08:30", help="Horário base HH:MM (padrão: 08:30)")
            sp.add_argument(
                "--weekday",
                choices=tuple(scheduler.WEEKDAYS),
                default="mon",
                help="Dia da semana para --frequency weekly (padrão: mon)",
            )
            sp.add_argument("--dry-run", action="store_true", help="Mostra a definição sem instalar")
        sp.set_defaults(func=_cmd_schedule)

    return parser


def main(argv: list[str] | None = None) -> int:
    _configure_stdio()
    parser = build_parser()
    args = parser.parse_args(argv)
    try:
        return int(args.func(args))
    except Exception as exc:
        print(f"Erro: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
