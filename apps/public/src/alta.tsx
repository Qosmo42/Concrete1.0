import { construirTema, type ModoTema } from '@plataforma/shared';
import { AlertTriangle } from 'lucide-react';
import { MotionConfig, motion } from 'motion/react';
import { type FormEvent, type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { Campo, Permiso } from './campos';
import { Carcasa, type Marca } from './carcasa';
import { ReglaRota, SelloRecibida, SobreVencido } from './ilustraciones';
import { ReglaAvance } from './regla';
import { t } from './textos';

type Datos = {
  marca: Marca;
  etiquetaCampo: string;
  textos: {
    atencion: { version: number; texto: string } | null;
    avisos: { version: number; texto: string } | null;
  };
};

type Carga =
  { tipo: 'cargando' } | { tipo: 'invalido' } | { tipo: 'error' } | { tipo: 'listo'; datos: Datos };

const token = () => window.location.pathname.split('/v/')[1]?.split('/')[0] ?? '';
const oscuro = () => matchMedia('(prefers-color-scheme: dark)').matches;
const modoActual = (): ModoTema => (oscuro() ? 'oscuro' : 'claro');
const mayuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function aplicarTema(colores: { colorPrincipal: string; colorAcento: string }) {
  const modo = modoActual();
  document.documentElement.dataset.tema = modo;
  for (const [k, v] of Object.entries(construirTema(colores, modo)))
    document.documentElement.style.setProperty(k, v);
}

// Referencia corta y estable derivada del enlace: el token completo nunca se muestra.
function referencia(valor: string): string {
  let h = 2166136261;
  for (const c of valor) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return (h >>> 0).toString(16).toUpperCase().padStart(8, '0').slice(0, 6);
}

const base =
  'inline-flex h-12 items-center justify-center rounded-full px-6 text-base font-semibold focus-visible:outline-offset-2';
const primario = `${base} flex-1 bg-principal text-sobre-principal outline-sobre-principal hover:bg-principal-hover disabled:bg-papel-3 disabled:text-tinta-suave`;
const secundario =
  'inline-flex h-12 items-center justify-center rounded-full border border-linea bg-papel-2 px-5 text-base font-medium text-tinta hover:bg-papel-3';

function Pantalla({ children }: { children: ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.16, ease: [0.2, 0, 0, 1] }}
      className="flex flex-col gap-6"
    >
      {children}
    </motion.div>
  );
}

function Capitulo({
  numero,
  titulo,
  bajada,
  refTitulo,
}: {
  numero?: string;
  titulo: string;
  bajada?: string;
  refTitulo: React.RefObject<HTMLHeadingElement | null>;
}) {
  return (
    <div className="flex flex-col gap-3">
      {numero ? (
        <p
          aria-hidden="true"
          className="font-display text-[56px] leading-none text-principal-texto"
        >
          {numero}
        </p>
      ) : null}
      <h1
        ref={refTitulo}
        tabIndex={-1}
        className="text-balance text-[28px] leading-[1.15] outline-offset-8"
      >
        {titulo}
      </h1>
      {bajada ? <p className="text-base text-tinta-suave">{bajada}</p> : null}
    </div>
  );
}

export function Alta() {
  const [carga, setCarga] = useState<Carga>({ tipo: 'cargando' });
  const [paso, setPaso] = useState(0);
  const [permisoAtencion, setPermisoAtencion] = useState(false);
  const [permisoAvisos, setPermisoAvisos] = useState(false);
  const [dni, setDni] = useState('');
  const [dato, setDato] = useState('');
  const [errores, setErrores] = useState<{ dni?: string; dato?: string }>({});
  const [enviando, setEnviando] = useState(false);
  const [errorEnvio, setErrorEnvio] = useState('');
  const [recibidaA, setRecibidaA] = useState<Date | null>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const primeraVez = useRef(true);

  const cargar = useCallback(() => {
    setCarga({ tipo: 'cargando' });
    fetch(`/api/publico/validacion/${encodeURIComponent(token())}`)
      .then(async (r) => {
        if (r.status === 404) return setCarga({ tipo: 'invalido' });
        if (!r.ok) return setCarga({ tipo: 'error' });
        const datos = (await r.json()) as Datos;
        document.title = datos.marca.nombreProducto;
        setCarga({ tipo: 'listo', datos });
      })
      .catch(() => setCarga({ tipo: 'error' }));
  }, []);
  useEffect(cargar, [cargar]);

  // Tema: neutro hasta conocer la marca; sigue el modo del sistema en vivo.
  const colores =
    carga.tipo === 'listo'
      ? {
          colorPrincipal: carga.datos.marca.colorPrincipal,
          colorAcento: carga.datos.marca.colorAcento,
        }
      : { colorPrincipal: '#334155', colorAcento: '#0369A1' };
  const { colorPrincipal, colorAcento } = colores;
  useEffect(() => {
    const aplicar = () => aplicarTema({ colorPrincipal, colorAcento });
    aplicar();
    const mq = matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', aplicar);
    return () => mq.removeEventListener('change', aplicar);
  }, [colorPrincipal, colorAcento]);

  // Al cambiar de pantalla, el foco va al título (teclado y lector de pantalla).
  // biome-ignore lint/correctness/useExhaustiveDependencies: solo reacciona al cambio de paso
  useEffect(() => {
    if (primeraVez.current) {
      primeraVez.current = false;
      return;
    }
    window.scrollTo(0, 0);
    titulo.current?.focus({ preventScroll: true });
  }, [paso]);

  if (carga.tipo === 'cargando')
    return (
      <Carcasa marca={null} cargando>
        <div role="status" aria-busy="true" className="flex flex-col gap-6 pt-4">
          <span className="sr-only">{t.cargando}</span>
          <div aria-hidden="true" className="flex flex-col gap-6">
            <div className="animar-pulso h-3 w-full bg-papel-3" />
            <div className="animar-pulso h-14 w-16 bg-papel-3" />
            <div className="flex flex-col gap-3">
              <div className="animar-pulso h-7 w-5/6 bg-papel-3" />
              <div className="animar-pulso h-7 w-2/3 bg-papel-3" />
            </div>
            <div className="flex flex-col gap-2">
              <div className="animar-pulso h-4 w-full bg-papel-2" />
              <div className="animar-pulso h-4 w-11/12 bg-papel-2" />
            </div>
            <div className="animar-pulso h-12 w-full bg-papel-3" />
          </div>
        </div>
      </Carcasa>
    );

  if (carga.tipo === 'invalido' || carga.tipo === 'error') {
    const esInvalido = carga.tipo === 'invalido';
    return (
      <MotionConfig reducedMotion="user">
        <Carcasa
          marca={null}
          pie={
            esInvalido ? undefined : (
              <button type="button" className={primario} onClick={cargar}>
                {t.reintentar}
              </button>
            )
          }
        >
          <Pantalla>
            {esInvalido ? (
              <SobreVencido className="w-full max-w-[16rem] text-tinta" />
            ) : (
              <ReglaRota className="w-full max-w-[16rem] text-tinta" />
            )}
            <p className="folio inline-flex w-fit items-center gap-1.5 rounded-full border border-current px-3 py-1 text-peligro">
              <AlertTriangle className="size-4" strokeWidth={1.5} aria-hidden="true" />
              {esInvalido ? t.invalidoSello : t.errorCargaSello}
            </p>
            <div role="alert" className="flex flex-col gap-3">
              <h1 ref={titulo} tabIndex={-1} className="text-balance text-[28px] leading-[1.15]">
                {esInvalido ? t.invalidoTitulo : t.errorCargaTitulo}
              </h1>
              <p className="text-base text-tinta">{esInvalido ? t.enlaceInvalido : t.errorCarga}</p>
              {esInvalido ? <p className="text-sm text-tinta-suave">{t.invalidoAyuda}</p> : null}
            </div>
          </Pantalla>
        </Carcasa>
      </MotionConfig>
    );
  }

  const { datos } = carga;
  const campo = mayuscula(datos.etiquetaCampo);

  function avanzarPermisos(e: FormEvent) {
    e.preventDefault();
    if (permisoAtencion) setPaso(2);
  }

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const nuevos: { dni?: string; dato?: string } = {};
    if (dni.length < 7 || dni.length > 9) nuevos.dni = t.dniError;
    if (dato.trim() === '') nuevos.dato = t.datoError(campo);
    setErrores(nuevos);
    if (nuevos.dni || nuevos.dato) {
      document.getElementById(nuevos.dni ? 'dni' : 'dato')?.focus();
      return;
    }
    setEnviando(true);
    setErrorEnvio('');
    try {
      const r = await fetch(`/api/publico/validacion/${encodeURIComponent(token())}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ dni, dato, permisoAtencion, permisoAvisos }),
      });
      if (!r.ok) throw new Error('fallo');
      setRecibidaA(new Date());
      setPaso(3);
    } catch {
      setErrorEnvio(t.errorGeneral);
    } finally {
      setEnviando(false);
    }
  }

  const pie =
    paso === 0 ? (
      <button type="button" className={primario} onClick={() => setPaso(1)}>
        {t.empezar}
      </button>
    ) : paso === 1 ? (
      <>
        <button type="button" className={secundario} onClick={() => setPaso(0)}>
          {t.volver}
        </button>
        <button type="submit" form="f-permisos" className={primario} disabled={!permisoAtencion}>
          {t.continuar}
        </button>
      </>
    ) : paso === 2 ? (
      <>
        <button type="button" className={secundario} onClick={() => setPaso(1)}>
          {t.volver}
        </button>
        <button type="submit" form="f-datos" className={primario} disabled={enviando}>
          {enviando ? t.enviando : t.enviar}
        </button>
      </>
    ) : undefined;

  return (
    <MotionConfig reducedMotion="user">
      <Carcasa marca={datos.marca} pie={pie}>
        <ReglaAvance paso={paso} />
        <div className="pt-8">
          {paso === 0 ? (
            <Pantalla key="0">
              <div className="flex flex-col gap-3">
                <p className="folio">{t.portadaMeta}</p>
                <h1
                  ref={titulo}
                  tabIndex={-1}
                  className="text-balance break-words text-[34px] leading-[1.1] outline-offset-8"
                >
                  {t.bienvenidaTitulo(datos.marca.nombre)}
                </h1>
                <p className="text-base text-tinta-suave">{t.bienvenidaTexto}</p>
              </div>
              <div>
                <p className="folio pb-2">{t.indiceTitulo}</p>
                <ol className="mt-4 flex flex-col">
                  {t.indice.map((linea, i) => (
                    <li
                      key={linea}
                      className="flex items-baseline gap-4 border-b border-linea py-3 text-base"
                    >
                      <span className="font-display text-2xl leading-none text-principal-texto">
                        {String(i + 1).padStart(2, '0')}
                      </span>
                      {linea}
                    </li>
                  ))}
                </ol>
              </div>
              <p className="rounded-2xl bg-papel-3 px-4 py-3 text-sm text-tinta">{t.garantia}</p>
            </Pantalla>
          ) : null}

          {paso === 1 ? (
            <Pantalla key="1">
              <Capitulo
                numero="01"
                titulo={t.permisosTitulo}
                bajada={t.permisosBajada}
                refTitulo={titulo}
              />
              <form id="f-permisos" onSubmit={avanzarPermisos} className="flex flex-col">
                <Permiso
                  marca={t.necesario}
                  texto={datos.textos.atencion?.texto}
                  etiqueta={t.permisoAtencion}
                  checked={permisoAtencion}
                  onChange={setPermisoAtencion}
                />
                <Permiso
                  marca={t.opcional}
                  texto={datos.textos.avisos?.texto}
                  etiqueta={t.permisoAvisos}
                  checked={permisoAvisos}
                  onChange={setPermisoAvisos}
                />
                <p aria-live="polite" className="text-sm text-tinta-suave">
                  {permisoAtencion ? '' : t.permisoFalta}
                </p>
              </form>
            </Pantalla>
          ) : null}

          {paso === 2 ? (
            <Pantalla key="2">
              <Capitulo
                numero="02"
                titulo={t.datosTitulo}
                bajada={t.datosBajada}
                refTitulo={titulo}
              />
              <form id="f-datos" onSubmit={enviar} noValidate className="flex flex-col gap-4">
                <Campo
                  id="dni"
                  etiqueta={t.dni}
                  ayuda={t.dniAyuda}
                  error={errores.dni}
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={9}
                  value={dni}
                  onChange={(e) => setDni(e.target.value.replace(/\D/g, ''))}
                />
                <Campo
                  id="dato"
                  etiqueta={campo}
                  error={errores.dato}
                  autoComplete="off"
                  value={dato}
                  onChange={(e) => setDato(e.target.value)}
                />
                <div aria-live="polite">
                  {errorEnvio ? (
                    <div className="flex flex-col gap-2 rounded-2xl bg-papel-3 px-4 py-3">
                      <p className="folio flex items-center gap-1.5 text-peligro">
                        <AlertTriangle className="size-4" strokeWidth={1.5} aria-hidden="true" />
                        {t.selloErrorEnvio}
                      </p>
                      <p className="text-sm text-tinta">{errorEnvio}</p>
                    </div>
                  ) : null}
                </div>
              </form>
            </Pantalla>
          ) : null}

          {paso === 3 ? (
            <Pantalla key="3">
              <SelloRecibida
                texto={t.selloRecibida}
                detalle={`${t.folio} ${referencia(token())}`}
              />
              <div className="flex flex-col gap-3" aria-live="polite">
                <h1
                  ref={titulo}
                  tabIndex={-1}
                  className="text-balance text-[28px] leading-[1.15] outline-offset-8"
                >
                  {t.listoTitulo}
                </h1>
                <p className="text-base text-tinta">{t.listoTexto}</p>
              </div>
              <div className="doble-regla pb-2" />
              <dl className="mt-2 flex flex-col gap-1">
                <dt className="folio">{t.folioNota}</dt>
                <dd className="folio text-base text-tinta">
                  {t.folio} {referencia(token())}
                  {recibidaA
                    ? ` · ${recibidaA.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })}`
                    : ''}
                </dd>
              </dl>
            </Pantalla>
          ) : null}
        </div>
      </Carcasa>
    </MotionConfig>
  );
}
