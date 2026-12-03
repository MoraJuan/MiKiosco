ALTER TABLE "productos" ADD COLUMN "margen_porcentaje" numeric(7, 2);--> statement-breakpoint
ALTER TABLE "productos" ADD COLUMN "acceso_directo" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "proveedores" ADD COLUMN "activo" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "proveedores" ADD COLUMN "actualizado_en" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "rubros" ADD COLUMN "activo" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "rubros" ADD COLUMN "actualizado_en" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
CREATE INDEX "proveedores_comercio_actualizado_idx" ON "proveedores" USING btree ("comercio_id","actualizado_en");--> statement-breakpoint
CREATE INDEX "rubros_comercio_actualizado_idx" ON "rubros" USING btree ("comercio_id","actualizado_en");