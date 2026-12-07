ALTER TABLE "clientes" ADD COLUMN "editado_en" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "clientes" ADD COLUMN "actualizado_en" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "movimientos_de_cuenta_corriente" ADD COLUMN "medio" text;--> statement-breakpoint
ALTER TABLE "movimientos_de_cuenta_corriente" ADD COLUMN "turno_id" uuid;--> statement-breakpoint
ALTER TABLE "movimientos_de_cuenta_corriente" ADD COLUMN "caja_id" uuid;--> statement-breakpoint
ALTER TABLE "movimientos_de_cuenta_corriente" ADD CONSTRAINT "movimientos_de_cuenta_corriente_caja_id_cajas_id_fk" FOREIGN KEY ("caja_id") REFERENCES "public"."cajas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "clientes_comercio_actualizado_idx" ON "clientes" USING btree ("comercio_id","actualizado_en");--> statement-breakpoint
CREATE INDEX "movimientos_cc_comercio_recibido_idx" ON "movimientos_de_cuenta_corriente" USING btree ("comercio_id","creado_en");