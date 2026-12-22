CREATE TABLE "graficos_guardados" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"usuario_id" uuid NOT NULL,
	"titulo" text NOT NULL,
	"medida" text NOT NULL,
	"tipo" text NOT NULL,
	"orden" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "graficos_guardados" ADD CONSTRAINT "graficos_guardados_org_id_organizaciones_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizaciones"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "graficos_guardados" ADD CONSTRAINT "graficos_guardados_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "graficos_guardados_org_usuario_idx" ON "graficos_guardados" USING btree ("org_id","usuario_id","orden");
--> statement-breakpoint
alter table graficos_guardados enable row level security
--> statement-breakpoint
alter table graficos_guardados force row level security
--> statement-breakpoint
create policy org_aislada on graficos_guardados for all to app using (org_id = org_actual()) with check (org_id = org_actual())
--> statement-breakpoint
grant select, insert, update, delete on graficos_guardados to app
