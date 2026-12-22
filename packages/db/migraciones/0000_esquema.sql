CREATE TYPE "public"."accion_consentimiento" AS ENUM('alta', 'baja');--> statement-breakpoint
CREATE TYPE "public"."canal" AS ENUM('whatsapp', 'instagram', 'messenger');--> statement-breakpoint
CREATE TYPE "public"."categoria_plantilla" AS ENUM('utilidad', 'marketing');--> statement-breakpoint
CREATE TYPE "public"."categoria_uso" AS ENUM('utilidad', 'marketing', 'servicio');--> statement-breakpoint
CREATE TYPE "public"."direccion_mensaje" AS ENUM('entrante', 'saliente');--> statement-breakpoint
CREATE TYPE "public"."estado_afiliado" AS ENUM('activo', 'inactivo');--> statement-breakpoint
CREATE TYPE "public"."estado_aprobacion_plantilla" AS ENUM('pendiente', 'aprobada', 'rechazada');--> statement-breakpoint
CREATE TYPE "public"."estado_aviso" AS ENUM('borrador', 'programado', 'enviando', 'enviado', 'cancelado');--> statement-breakpoint
CREATE TYPE "public"."estado_consulta" AS ENUM('nueva', 'en_atencion', 'derivada', 'escalada', 'respuesta_area', 'esperando_afiliado', 'resuelta', 'cerrada');--> statement-breakpoint
CREATE TYPE "public"."estado_cuenta_canal" AS ENUM('activa', 'inactiva');--> statement-breakpoint
CREATE TYPE "public"."estado_destinatario" AS ENUM('pendiente', 'enviado', 'entregado', 'leido', 'fallido', 'omitido');--> statement-breakpoint
CREATE TYPE "public"."estado_mensaje" AS ENUM('pendiente', 'enviado', 'entregado', 'leido', 'fallido');--> statement-breakpoint
CREATE TYPE "public"."estado_organizacion" AS ENUM('activa', 'suspendida');--> statement-breakpoint
CREATE TYPE "public"."estado_validacion_contacto" AS ENUM('sin_validar', 'pendiente', 'validado');--> statement-breakpoint
CREATE TYPE "public"."origen_consentimiento" AS ENUM('enlace', 'qr', 'delegado', 'papel', 'mensaje');--> statement-breakpoint
CREATE TYPE "public"."origen_mensaje" AS ENUM('afiliado', 'app', 'panel', 'sistema');--> statement-breakpoint
CREATE TYPE "public"."preferencia_contacto" AS ENUM('whatsapp', 'correo', 'telefono');--> statement-breakpoint
CREATE TYPE "public"."prioridad" AS ENUM('normal', 'urgente');--> statement-breakpoint
CREATE TYPE "public"."resultado_validacion" AS ENUM('validado', 'no_encontrado', 'bloqueado');--> statement-breakpoint
CREATE TYPE "public"."rol_miembro" AS ENUM('admin', 'operadora', 'suplente', 'area', 'comision');--> statement-breakpoint
CREATE TYPE "public"."tipo_consentimiento" AS ENUM('atencion', 'avisos');--> statement-breakpoint
CREATE TYPE "public"."tipo_mensaje" AS ENUM('texto', 'imagen', 'audio', 'video', 'documento', 'interactivo', 'plantilla');--> statement-breakpoint
CREATE TYPE "public"."tipo_plazo" AS ENUM('habiles', 'corridas');--> statement-breakpoint
CREATE TABLE "afiliados" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"numero" text,
	"dni_cif" "bytea" NOT NULL,
	"dni_hash" text NOT NULL,
	"nombre" text NOT NULL,
	"empleador" text,
	"zona" text,
	"fecha_afiliacion" date,
	"estado" "estado_afiliado" DEFAULT 'activo' NOT NULL,
	"preferencia_contacto" "preferencia_contacto" DEFAULT 'whatsapp' NOT NULL,
	"email" text,
	"telefono_alt_cif" "bytea",
	CONSTRAINT "afiliados_org_id_id_uq" UNIQUE("org_id","id"),
	CONSTRAINT "afiliados_org_dni_hash_uq" UNIQUE("org_id","dni_hash")
);
--> statement-breakpoint
CREATE TABLE "afiliados_historial" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"afiliado_id" uuid NOT NULL,
	"importacion_id" uuid,
	"campo" text NOT NULL,
	"valor_anterior" text,
	"valor_nuevo" text
);
--> statement-breakpoint
CREATE TABLE "importaciones" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"archivo" text NOT NULL,
	"filas" integer DEFAULT 0 NOT NULL,
	"altas" integer DEFAULT 0 NOT NULL,
	"cambios" integer DEFAULT 0 NOT NULL,
	"bajas" integer DEFAULT 0 NOT NULL,
	"usuario_id" uuid,
	CONSTRAINT "importaciones_org_id_id_uq" UNIQUE("org_id","id")
);
--> statement-breakpoint
CREATE TABLE "adjuntos" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"mensaje_id" uuid NOT NULL,
	"tipo_mime" text NOT NULL,
	"tamanio" integer NOT NULL,
	"ruta" text NOT NULL,
	"sha256" text NOT NULL,
	CONSTRAINT "adjuntos_tamanio_positivo" CHECK ("adjuntos"."tamanio" > 0)
);
--> statement-breakpoint
CREATE TABLE "consultas" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"conversacion_id" uuid NOT NULL,
	"tema_id" uuid,
	"estado" "estado_consulta" DEFAULT 'nueva' NOT NULL,
	"estado_desde" timestamp with time zone DEFAULT now() NOT NULL,
	"prioridad" "prioridad" DEFAULT 'normal' NOT NULL,
	"responsable_id" uuid,
	"area_id" uuid,
	"plazo_vence_en" timestamp with time zone,
	"escalada_en" timestamp with time zone,
	"reabierta_veces" integer DEFAULT 0 NOT NULL,
	"resuelta_en" timestamp with time zone,
	"cerrada_en" timestamp with time zone,
	CONSTRAINT "consultas_org_id_id_uq" UNIQUE("org_id","id"),
	CONSTRAINT "consultas_reabierta_no_negativa" CHECK ("consultas"."reabierta_veces" >= 0)
);
--> statement-breakpoint
CREATE TABLE "conversaciones" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"contacto_id" uuid NOT NULL,
	"canal" "canal" NOT NULL,
	"ultimo_entrante_en" timestamp with time zone,
	"ventana_vence_en" timestamp with time zone,
	"ultimo_mensaje_en" timestamp with time zone,
	"ultima_respuesta_automatica_en" timestamp with time zone,
	CONSTRAINT "conversaciones_org_id_id_uq" UNIQUE("org_id","id"),
	CONSTRAINT "conversaciones_org_contacto_canal_uq" UNIQUE("org_id","contacto_id","canal")
);
--> statement-breakpoint
CREATE TABLE "derivaciones" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"consulta_id" uuid NOT NULL,
	"area_id" uuid NOT NULL,
	"responsable_id" uuid,
	"nota" text NOT NULL,
	"respuesta" text,
	"respondida_en" timestamp with time zone,
	"revisada_por" uuid,
	"revisada_en" timestamp with time zone,
	"plazo_vence_en" timestamp with time zone,
	CONSTRAINT "derivaciones_nota_no_vacia" CHECK (length(trim("derivaciones"."nota")) > 0)
);
--> statement-breakpoint
CREATE TABLE "mensajes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"conversacion_id" uuid NOT NULL,
	"consulta_id" uuid,
	"direccion" "direccion_mensaje" NOT NULL,
	"origen" "origen_mensaje" NOT NULL,
	"tipo" "tipo_mensaje" DEFAULT 'texto' NOT NULL,
	"texto" text,
	"id_meta" text,
	"estado" "estado_mensaje" DEFAULT 'pendiente' NOT NULL,
	"estado_en" timestamp with time zone,
	"error" text,
	CONSTRAINT "mensajes_org_id_id_uq" UNIQUE("org_id","id"),
	CONSTRAINT "mensajes_org_id_meta_uq" UNIQUE("org_id","id_meta")
);
--> statement-breakpoint
CREATE TABLE "notas" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"consulta_id" uuid NOT NULL,
	"usuario_id" uuid,
	"texto" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "transiciones_consulta" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"consulta_id" uuid NOT NULL,
	"desde" "estado_consulta",
	"hasta" "estado_consulta" NOT NULL,
	"usuario_id" uuid,
	"motivo" text,
	"detalle" jsonb
);
--> statement-breakpoint
CREATE TABLE "aviso_destinatarios" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"aviso_id" uuid NOT NULL,
	"contacto_id" uuid NOT NULL,
	"envio_id" uuid,
	"estado" "estado_destinatario" DEFAULT 'pendiente' NOT NULL,
	"costo_estimado" numeric(12, 4),
	CONSTRAINT "aviso_destinatarios_aviso_contacto_uq" UNIQUE("org_id","aviso_id","contacto_id")
);
--> statement-breakpoint
CREATE TABLE "avisos" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"titulo" text NOT NULL,
	"plantilla_id" uuid NOT NULL,
	"segmento_id" uuid,
	"valores_variables" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"programado_para" timestamp with time zone,
	"estado" "estado_aviso" DEFAULT 'borrador' NOT NULL,
	"cuenta_cupo" boolean DEFAULT true NOT NULL,
	"creado_por" uuid,
	CONSTRAINT "avisos_org_id_id_uq" UNIQUE("org_id","id")
);
--> statement-breakpoint
CREATE TABLE "plantillas" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"nombre_meta" text NOT NULL,
	"idioma" text DEFAULT 'es_AR' NOT NULL,
	"categoria" "categoria_plantilla" NOT NULL,
	"estado_aprobacion" "estado_aprobacion_plantilla" DEFAULT 'pendiente' NOT NULL,
	"cuerpo" text NOT NULL,
	"variables" jsonb DEFAULT '[]'::jsonb NOT NULL,
	CONSTRAINT "plantillas_org_id_id_uq" UNIQUE("org_id","id"),
	CONSTRAINT "plantillas_org_nombre_idioma_uq" UNIQUE("org_id","nombre_meta","idioma")
);
--> statement-breakpoint
CREATE TABLE "publicaciones_canal" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"texto" text NOT NULL,
	"publicado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"usuario_id" uuid
);
--> statement-breakpoint
CREATE TABLE "uso_mensajeria" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"mes" date NOT NULL,
	"categoria" "categoria_uso" NOT NULL,
	"cantidad" integer DEFAULT 0 NOT NULL,
	"costo" numeric(12, 4) DEFAULT '0' NOT NULL,
	CONSTRAINT "uso_mensajeria_org_mes_categoria_uq" UNIQUE("org_id","mes","categoria"),
	CONSTRAINT "uso_mensajeria_cantidad_no_negativa" CHECK ("uso_mensajeria"."cantidad" >= 0)
);
--> statement-breakpoint
CREATE TABLE "areas" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"nombre" text NOT NULL,
	"email_aviso" text,
	"activa" boolean DEFAULT true NOT NULL,
	CONSTRAINT "areas_org_id_id_uq" UNIQUE("org_id","id"),
	CONSTRAINT "areas_org_nombre_uq" UNIQUE("org_id","nombre")
);
--> statement-breakpoint
CREATE TABLE "configuracion_atencion" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"texto_bienvenida" text DEFAULT '' NOT NULL,
	"mensaje_fuera_de_horario" text DEFAULT '' NOT NULL,
	"telefono_urgencias" text,
	"cupo_avisos_mensual" integer DEFAULT 0 NOT NULL,
	"dias_reapertura" integer DEFAULT 7 NOT NULL,
	"dias_cierre_automatico" integer DEFAULT 7 NOT NULL,
	"campo_validacion" text DEFAULT 'empleador' NOT NULL,
	CONSTRAINT "configuracion_atencion_org_uq" UNIQUE("org_id"),
	CONSTRAINT "configuracion_cupo_no_negativo" CHECK ("configuracion_atencion"."cupo_avisos_mensual" >= 0),
	CONSTRAINT "configuracion_campo_validacion" CHECK ("configuracion_atencion"."campo_validacion" in ('empleador', 'zona'))
);
--> statement-breakpoint
CREATE TABLE "conocimiento" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"titulo" text NOT NULL,
	"contenido" text NOT NULL,
	"tema_id" uuid
);
--> statement-breakpoint
CREATE TABLE "feriados" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"fecha" date NOT NULL,
	"nombre" text NOT NULL,
	CONSTRAINT "feriados_org_fecha_uq" UNIQUE("org_id","fecha")
);
--> statement-breakpoint
CREATE TABLE "horarios" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"dia_semana" smallint NOT NULL,
	"desde" time NOT NULL,
	"hasta" time NOT NULL,
	CONSTRAINT "horarios_org_dia_desde_uq" UNIQUE("org_id","dia_semana","desde"),
	CONSTRAINT "horarios_dia_valido" CHECK ("horarios"."dia_semana" between 0 and 6),
	CONSTRAINT "horarios_rango_valido" CHECK ("horarios"."desde" < "horarios"."hasta")
);
--> statement-breakpoint
CREATE TABLE "miembros" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"usuario_id" uuid NOT NULL,
	"rol" "rol_miembro" NOT NULL,
	"area_id" uuid,
	"activo" boolean DEFAULT true NOT NULL,
	CONSTRAINT "miembros_org_usuario_uq" UNIQUE("org_id","usuario_id"),
	CONSTRAINT "miembros_area_si_rol_area" CHECK (("miembros"."rol" <> 'area') or ("miembros"."area_id" is not null))
);
--> statement-breakpoint
CREATE TABLE "respuestas_rapidas" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"atajo" text NOT NULL,
	"texto" text NOT NULL,
	"variables" jsonb DEFAULT '[]'::jsonb NOT NULL,
	CONSTRAINT "respuestas_rapidas_org_atajo_uq" UNIQUE("org_id","atajo")
);
--> statement-breakpoint
CREATE TABLE "temas" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"nombre" text NOT NULL,
	"area_id" uuid,
	"prioridad_defecto" "prioridad" DEFAULT 'normal' NOT NULL,
	"plazo_horas" integer,
	"tipo_plazo" "tipo_plazo",
	"fuera_de_canal" boolean DEFAULT false NOT NULL,
	"orden" integer DEFAULT 0 NOT NULL,
	"activo" boolean DEFAULT true NOT NULL,
	CONSTRAINT "temas_org_id_id_uq" UNIQUE("org_id","id"),
	CONSTRAINT "temas_org_nombre_uq" UNIQUE("org_id","nombre"),
	CONSTRAINT "temas_plazo_positivo" CHECK ("temas"."plazo_horas" is null or "temas"."plazo_horas" > 0)
);
--> statement-breakpoint
CREATE TABLE "textos_consentimiento" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"tipo" "tipo_consentimiento" NOT NULL,
	"version" integer NOT NULL,
	"texto" text NOT NULL,
	"vigente_desde" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "textos_consentimiento_uq" UNIQUE("org_id","tipo","version")
);
--> statement-breakpoint
CREATE TABLE "consentimientos" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"contacto_id" uuid NOT NULL,
	"tipo" "tipo_consentimiento" NOT NULL,
	"accion" "accion_consentimiento" NOT NULL,
	"origen" "origen_consentimiento" NOT NULL,
	"version_texto" integer NOT NULL,
	"mensaje_id_meta" text
);
--> statement-breakpoint
CREATE TABLE "contacto_etiquetas" (
	"org_id" uuid NOT NULL,
	"contacto_id" uuid NOT NULL,
	"etiqueta_id" uuid NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "contacto_etiquetas_org_id_contacto_id_etiqueta_id_pk" PRIMARY KEY("org_id","contacto_id","etiqueta_id")
);
--> statement-breakpoint
CREATE TABLE "contactos" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"canal" "canal" NOT NULL,
	"id_canal" text NOT NULL,
	"bsuid" text,
	"telefono_cif" "bytea",
	"telefono_hash" text,
	"nombre_perfil" text,
	"afiliado_id" uuid,
	"estado_validacion" "estado_validacion_contacto" DEFAULT 'sin_validar' NOT NULL,
	"reemplazado_por_id" uuid,
	"dado_de_baja_en" timestamp with time zone,
	CONSTRAINT "contactos_org_id_id_uq" UNIQUE("org_id","id"),
	CONSTRAINT "contactos_org_canal_id_canal_uq" UNIQUE("org_id","canal","id_canal"),
	CONSTRAINT "contactos_validado_con_afiliado" CHECK ("contactos"."estado_validacion" <> 'validado' or "contactos"."afiliado_id" is not null)
);
--> statement-breakpoint
CREATE TABLE "etiquetas" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"nombre" text NOT NULL,
	"color" text,
	CONSTRAINT "etiquetas_org_id_id_uq" UNIQUE("org_id","id"),
	CONSTRAINT "etiquetas_org_nombre_uq" UNIQUE("org_id","nombre")
);
--> statement-breakpoint
CREATE TABLE "segmentos" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"nombre" text NOT NULL,
	"regla" jsonb DEFAULT '{}'::jsonb NOT NULL,
	CONSTRAINT "segmentos_org_id_id_uq" UNIQUE("org_id","id"),
	CONSTRAINT "segmentos_org_nombre_uq" UNIQUE("org_id","nombre")
);
--> statement-breakpoint
CREATE TABLE "validaciones" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"contacto_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"expira_en" timestamp with time zone NOT NULL,
	"usado_en" timestamp with time zone,
	"intentos" integer DEFAULT 0 NOT NULL,
	"resultado" "resultado_validacion",
	CONSTRAINT "validaciones_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "validaciones_intentos_no_negativos" CHECK ("validaciones"."intentos" >= 0)
);
--> statement-breakpoint
CREATE TABLE "auditoria" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"usuario_id" uuid,
	"accion" text NOT NULL,
	"entidad" text NOT NULL,
	"entidad_id" text,
	"detalle" jsonb,
	"ip" text
);
--> statement-breakpoint
CREATE TABLE "cuentas_canal" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"canal" "canal" NOT NULL,
	"id_externo" text NOT NULL,
	"token_cif" "bytea",
	"estado" "estado_cuenta_canal" DEFAULT 'activa' NOT NULL,
	CONSTRAINT "cuentas_canal_canal_id_externo_uq" UNIQUE("canal","id_externo")
);
--> statement-breakpoint
CREATE TABLE "envios" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"clave_idempotencia" text NOT NULL,
	"mensaje_id" uuid,
	"intentos" integer DEFAULT 0 NOT NULL,
	"ultimo_error" text,
	"enviado_en" timestamp with time zone,
	CONSTRAINT "envios_clave_idempotencia_unique" UNIQUE("clave_idempotencia"),
	CONSTRAINT "envios_org_id_id_uq" UNIQUE("org_id","id")
);
--> statement-breakpoint
CREATE TABLE "eventos_meta" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"id_evento" text NOT NULL,
	"canal" "canal" NOT NULL,
	"payload" jsonb NOT NULL,
	"recibido_en" timestamp with time zone DEFAULT now() NOT NULL,
	"procesado_en" timestamp with time zone,
	"error" text,
	CONSTRAINT "eventos_meta_id_evento_unique" UNIQUE("id_evento")
);
--> statement-breakpoint
CREATE TABLE "organizaciones" (
	"id" uuid PRIMARY KEY NOT NULL,
	"nombre" text NOT NULL,
	"slug" text NOT NULL,
	"dominio_propio" text,
	"nombre_producto" text,
	"logo_url" text,
	"favicon_url" text,
	"color_principal" text DEFAULT '#334155' NOT NULL,
	"color_acento" text DEFAULT '#0369a1' NOT NULL,
	"etiquetas_ui" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"zona_horaria" text DEFAULT 'America/Argentina/Buenos_Aires' NOT NULL,
	"plan" text,
	"estado" "estado_organizacion" DEFAULT 'activa' NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "organizaciones_slug_unique" UNIQUE("slug"),
	CONSTRAINT "organizaciones_dominio_propio_unique" UNIQUE("dominio_propio"),
	CONSTRAINT "organizaciones_color_principal_hex" CHECK ("organizaciones"."color_principal" ~ '^#[0-9a-fA-F]{6}$'),
	CONSTRAINT "organizaciones_color_acento_hex" CHECK ("organizaciones"."color_acento" ~ '^#[0-9a-fA-F]{6}$'),
	CONSTRAINT "organizaciones_slug_formato" CHECK ("organizaciones"."slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
);
--> statement-breakpoint
CREATE TABLE "sesiones" (
	"id" uuid PRIMARY KEY NOT NULL,
	"usuario_id" uuid NOT NULL,
	"expira_en" timestamp with time zone NOT NULL,
	"ultima_actividad_en" timestamp with time zone DEFAULT now() NOT NULL,
	"revocada" boolean DEFAULT false NOT NULL,
	"ip" text,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "usuarios" (
	"id" uuid PRIMARY KEY NOT NULL,
	"nombre" text NOT NULL,
	"email" text NOT NULL,
	"email_verificado" boolean DEFAULT false NOT NULL,
	"totp_activado" boolean DEFAULT false NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "usuarios_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "consulta_transiciones_validas" (
	"desde" "estado_consulta" NOT NULL,
	"hasta" "estado_consulta" NOT NULL,
	CONSTRAINT "consulta_transiciones_validas_desde_hasta_pk" PRIMARY KEY("desde","hasta")
);
--> statement-breakpoint
ALTER TABLE "afiliados" ADD CONSTRAINT "afiliados_org_id_organizaciones_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizaciones"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "afiliados_historial" ADD CONSTRAINT "afiliados_historial_org_id_organizaciones_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizaciones"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "afiliados_historial" ADD CONSTRAINT "fk_afiliados_historial_afiliado" FOREIGN KEY ("org_id","afiliado_id") REFERENCES "public"."afiliados"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "afiliados_historial" ADD CONSTRAINT "fk_afiliados_historial_importacion" FOREIGN KEY ("org_id","importacion_id") REFERENCES "public"."importaciones"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "importaciones" ADD CONSTRAINT "importaciones_org_id_organizaciones_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizaciones"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "importaciones" ADD CONSTRAINT "importaciones_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "adjuntos" ADD CONSTRAINT "adjuntos_org_id_organizaciones_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizaciones"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "adjuntos" ADD CONSTRAINT "fk_adjuntos_mensaje" FOREIGN KEY ("org_id","mensaje_id") REFERENCES "public"."mensajes"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consultas" ADD CONSTRAINT "consultas_org_id_organizaciones_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizaciones"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consultas" ADD CONSTRAINT "consultas_responsable_id_usuarios_id_fk" FOREIGN KEY ("responsable_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consultas" ADD CONSTRAINT "fk_consultas_conversacion" FOREIGN KEY ("org_id","conversacion_id") REFERENCES "public"."conversaciones"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consultas" ADD CONSTRAINT "fk_consultas_tema" FOREIGN KEY ("org_id","tema_id") REFERENCES "public"."temas"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consultas" ADD CONSTRAINT "fk_consultas_area" FOREIGN KEY ("org_id","area_id") REFERENCES "public"."areas"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversaciones" ADD CONSTRAINT "conversaciones_org_id_organizaciones_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizaciones"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversaciones" ADD CONSTRAINT "fk_conversaciones_contacto" FOREIGN KEY ("org_id","contacto_id") REFERENCES "public"."contactos"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "derivaciones" ADD CONSTRAINT "derivaciones_org_id_organizaciones_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizaciones"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "derivaciones" ADD CONSTRAINT "derivaciones_responsable_id_usuarios_id_fk" FOREIGN KEY ("responsable_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "derivaciones" ADD CONSTRAINT "derivaciones_revisada_por_usuarios_id_fk" FOREIGN KEY ("revisada_por") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "derivaciones" ADD CONSTRAINT "fk_derivaciones_consulta" FOREIGN KEY ("org_id","consulta_id") REFERENCES "public"."consultas"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "derivaciones" ADD CONSTRAINT "fk_derivaciones_area" FOREIGN KEY ("org_id","area_id") REFERENCES "public"."areas"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mensajes" ADD CONSTRAINT "mensajes_org_id_organizaciones_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizaciones"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mensajes" ADD CONSTRAINT "fk_mensajes_conversacion" FOREIGN KEY ("org_id","conversacion_id") REFERENCES "public"."conversaciones"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mensajes" ADD CONSTRAINT "fk_mensajes_consulta" FOREIGN KEY ("org_id","consulta_id") REFERENCES "public"."consultas"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notas" ADD CONSTRAINT "notas_org_id_organizaciones_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizaciones"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notas" ADD CONSTRAINT "notas_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notas" ADD CONSTRAINT "fk_notas_consulta" FOREIGN KEY ("org_id","consulta_id") REFERENCES "public"."consultas"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transiciones_consulta" ADD CONSTRAINT "transiciones_consulta_org_id_organizaciones_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizaciones"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transiciones_consulta" ADD CONSTRAINT "transiciones_consulta_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transiciones_consulta" ADD CONSTRAINT "fk_transiciones_consulta" FOREIGN KEY ("org_id","consulta_id") REFERENCES "public"."consultas"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aviso_destinatarios" ADD CONSTRAINT "aviso_destinatarios_org_id_organizaciones_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizaciones"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aviso_destinatarios" ADD CONSTRAINT "fk_aviso_destinatarios_aviso" FOREIGN KEY ("org_id","aviso_id") REFERENCES "public"."avisos"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aviso_destinatarios" ADD CONSTRAINT "fk_aviso_destinatarios_contacto" FOREIGN KEY ("org_id","contacto_id") REFERENCES "public"."contactos"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aviso_destinatarios" ADD CONSTRAINT "fk_aviso_destinatarios_envio" FOREIGN KEY ("org_id","envio_id") REFERENCES "public"."envios"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "avisos" ADD CONSTRAINT "avisos_org_id_organizaciones_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizaciones"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "avisos" ADD CONSTRAINT "avisos_creado_por_usuarios_id_fk" FOREIGN KEY ("creado_por") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "avisos" ADD CONSTRAINT "fk_avisos_plantilla" FOREIGN KEY ("org_id","plantilla_id") REFERENCES "public"."plantillas"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "avisos" ADD CONSTRAINT "fk_avisos_segmento" FOREIGN KEY ("org_id","segmento_id") REFERENCES "public"."segmentos"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plantillas" ADD CONSTRAINT "plantillas_org_id_organizaciones_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizaciones"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "publicaciones_canal" ADD CONSTRAINT "publicaciones_canal_org_id_organizaciones_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizaciones"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "publicaciones_canal" ADD CONSTRAINT "publicaciones_canal_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "uso_mensajeria" ADD CONSTRAINT "uso_mensajeria_org_id_organizaciones_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizaciones"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "areas" ADD CONSTRAINT "areas_org_id_organizaciones_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizaciones"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "configuracion_atencion" ADD CONSTRAINT "configuracion_atencion_org_id_organizaciones_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizaciones"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conocimiento" ADD CONSTRAINT "conocimiento_org_id_organizaciones_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizaciones"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conocimiento" ADD CONSTRAINT "fk_conocimiento_tema" FOREIGN KEY ("org_id","tema_id") REFERENCES "public"."temas"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feriados" ADD CONSTRAINT "feriados_org_id_organizaciones_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizaciones"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "horarios" ADD CONSTRAINT "horarios_org_id_organizaciones_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizaciones"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "miembros" ADD CONSTRAINT "miembros_org_id_organizaciones_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizaciones"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "miembros" ADD CONSTRAINT "miembros_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "miembros" ADD CONSTRAINT "fk_miembros_area" FOREIGN KEY ("org_id","area_id") REFERENCES "public"."areas"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "respuestas_rapidas" ADD CONSTRAINT "respuestas_rapidas_org_id_organizaciones_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizaciones"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "temas" ADD CONSTRAINT "temas_org_id_organizaciones_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizaciones"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "temas" ADD CONSTRAINT "fk_temas_area" FOREIGN KEY ("org_id","area_id") REFERENCES "public"."areas"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "textos_consentimiento" ADD CONSTRAINT "textos_consentimiento_org_id_organizaciones_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizaciones"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consentimientos" ADD CONSTRAINT "consentimientos_org_id_organizaciones_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizaciones"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consentimientos" ADD CONSTRAINT "fk_consentimientos_contacto" FOREIGN KEY ("org_id","contacto_id") REFERENCES "public"."contactos"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contacto_etiquetas" ADD CONSTRAINT "contacto_etiquetas_org_id_organizaciones_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizaciones"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contacto_etiquetas" ADD CONSTRAINT "fk_contacto_etiquetas_contacto" FOREIGN KEY ("org_id","contacto_id") REFERENCES "public"."contactos"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contacto_etiquetas" ADD CONSTRAINT "fk_contacto_etiquetas_etiqueta" FOREIGN KEY ("org_id","etiqueta_id") REFERENCES "public"."etiquetas"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contactos" ADD CONSTRAINT "contactos_org_id_organizaciones_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizaciones"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contactos" ADD CONSTRAINT "fk_contactos_afiliado" FOREIGN KEY ("org_id","afiliado_id") REFERENCES "public"."afiliados"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contactos" ADD CONSTRAINT "fk_contactos_reemplazado_por" FOREIGN KEY ("org_id","reemplazado_por_id") REFERENCES "public"."contactos"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "etiquetas" ADD CONSTRAINT "etiquetas_org_id_organizaciones_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizaciones"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "segmentos" ADD CONSTRAINT "segmentos_org_id_organizaciones_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizaciones"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "validaciones" ADD CONSTRAINT "validaciones_org_id_organizaciones_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizaciones"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "validaciones" ADD CONSTRAINT "fk_validaciones_contacto" FOREIGN KEY ("org_id","contacto_id") REFERENCES "public"."contactos"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auditoria" ADD CONSTRAINT "auditoria_org_id_organizaciones_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizaciones"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auditoria" ADD CONSTRAINT "auditoria_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cuentas_canal" ADD CONSTRAINT "cuentas_canal_org_id_organizaciones_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizaciones"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "envios" ADD CONSTRAINT "envios_org_id_organizaciones_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizaciones"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "envios" ADD CONSTRAINT "fk_envios_mensaje" FOREIGN KEY ("org_id","mensaje_id") REFERENCES "public"."mensajes"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eventos_meta" ADD CONSTRAINT "eventos_meta_org_id_organizaciones_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizaciones"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sesiones" ADD CONSTRAINT "sesiones_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "afiliados_historial_afiliado_idx" ON "afiliados_historial" USING btree ("org_id","afiliado_id");--> statement-breakpoint
CREATE INDEX "consultas_bandeja_idx" ON "consultas" USING btree ("org_id","estado","prioridad","plazo_vence_en");--> statement-breakpoint
CREATE INDEX "consultas_conversacion_idx" ON "consultas" USING btree ("org_id","conversacion_id");--> statement-breakpoint
CREATE INDEX "conversaciones_ultimo_mensaje_idx" ON "conversaciones" USING btree ("org_id","ultimo_mensaje_en");--> statement-breakpoint
CREATE INDEX "derivaciones_consulta_idx" ON "derivaciones" USING btree ("org_id","consulta_id");--> statement-breakpoint
CREATE INDEX "derivaciones_plazo_idx" ON "derivaciones" USING btree ("org_id","plazo_vence_en");--> statement-breakpoint
CREATE INDEX "mensajes_hilo_idx" ON "mensajes" USING btree ("org_id","conversacion_id","creado_en" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "mensajes_consulta_idx" ON "mensajes" USING btree ("org_id","consulta_id");--> statement-breakpoint
CREATE INDEX "notas_consulta_idx" ON "notas" USING btree ("org_id","consulta_id");--> statement-breakpoint
CREATE INDEX "transiciones_consulta_idx" ON "transiciones_consulta" USING btree ("org_id","consulta_id","creado_en");--> statement-breakpoint
CREATE INDEX "aviso_destinatarios_estado_idx" ON "aviso_destinatarios" USING btree ("org_id","aviso_id","estado");--> statement-breakpoint
CREATE INDEX "miembros_usuario_idx" ON "miembros" USING btree ("usuario_id");--> statement-breakpoint
CREATE INDEX "consentimientos_contacto_idx" ON "consentimientos" USING btree ("org_id","contacto_id","tipo","creado_en");--> statement-breakpoint
CREATE INDEX "contactos_org_telefono_hash_idx" ON "contactos" USING btree ("org_id","telefono_hash");--> statement-breakpoint
CREATE INDEX "auditoria_org_fecha_idx" ON "auditoria" USING btree ("org_id","creado_en" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "eventos_meta_pendientes_idx" ON "eventos_meta" USING btree ("org_id","procesado_en");