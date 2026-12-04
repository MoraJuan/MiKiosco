CREATE TABLE "actualizaciones_de_precios" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"comercio_id" uuid NOT NULL,
	"usuario_id" uuid NOT NULL,
	"descripcion" text NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cambios_de_precio" (
	"comercio_id" uuid NOT NULL,
	"actualizacion_id" uuid NOT NULL,
	"producto_id" uuid NOT NULL,
	"costo_antes_centavos" bigint,
	"precio_antes_centavos" bigint,
	"costo_despues_centavos" bigint,
	"precio_despues_centavos" bigint NOT NULL,
	"nuevo" boolean DEFAULT false NOT NULL,
	CONSTRAINT "cambios_de_precio_actualizacion_id_producto_id_pk" PRIMARY KEY("actualizacion_id","producto_id")
);
--> statement-breakpoint
ALTER TABLE "actualizaciones_de_precios" ADD CONSTRAINT "actualizaciones_de_precios_comercio_id_comercios_id_fk" FOREIGN KEY ("comercio_id") REFERENCES "public"."comercios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "actualizaciones_de_precios" ADD CONSTRAINT "actualizaciones_de_precios_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cambios_de_precio" ADD CONSTRAINT "cambios_de_precio_comercio_id_comercios_id_fk" FOREIGN KEY ("comercio_id") REFERENCES "public"."comercios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cambios_de_precio" ADD CONSTRAINT "cambios_de_precio_actualizacion_id_actualizaciones_de_precios_id_fk" FOREIGN KEY ("actualizacion_id") REFERENCES "public"."actualizaciones_de_precios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cambios_de_precio" ADD CONSTRAINT "cambios_de_precio_producto_id_productos_id_fk" FOREIGN KEY ("producto_id") REFERENCES "public"."productos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "actualizaciones_de_precios_comercio_fecha_idx" ON "actualizaciones_de_precios" USING btree ("comercio_id","creado_en");--> statement-breakpoint
CREATE INDEX "cambios_de_precio_comercio_idx" ON "cambios_de_precio" USING btree ("comercio_id");--> statement-breakpoint
CREATE INDEX "cambios_de_precio_producto_idx" ON "cambios_de_precio" USING btree ("producto_id");