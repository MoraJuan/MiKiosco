CREATE TABLE "arqueos_de_turno" (
	"comercio_id" uuid NOT NULL,
	"turno_id" uuid NOT NULL,
	"medio" text NOT NULL,
	"esperado_centavos" bigint NOT NULL,
	"contado_centavos" bigint NOT NULL,
	"diferencia_centavos" bigint NOT NULL,
	CONSTRAINT "arqueos_de_turno_turno_id_medio_pk" PRIMARY KEY("turno_id","medio")
);
--> statement-breakpoint
ALTER TABLE "arqueos_de_turno" ADD CONSTRAINT "arqueos_de_turno_comercio_id_comercios_id_fk" FOREIGN KEY ("comercio_id") REFERENCES "public"."comercios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "arqueos_de_turno" ADD CONSTRAINT "arqueos_de_turno_turno_id_turnos_id_fk" FOREIGN KEY ("turno_id") REFERENCES "public"."turnos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "arqueos_de_turno_comercio_idx" ON "arqueos_de_turno" USING btree ("comercio_id");