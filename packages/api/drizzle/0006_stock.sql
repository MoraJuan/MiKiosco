CREATE TABLE "movimientos_de_stock" (
	"id" uuid PRIMARY KEY NOT NULL,
	"comercio_id" uuid NOT NULL,
	"producto_id" uuid NOT NULL,
	"tipo" text NOT NULL,
	"cantidad" integer NOT NULL,
	"fecha" timestamp with time zone NOT NULL,
	"usuario_id" uuid,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "movimientos_de_stock_cantidad_no_negativa" CHECK ("movimientos_de_stock"."cantidad" >= 0)
);
--> statement-breakpoint
ALTER TABLE "movimientos_de_stock" ADD CONSTRAINT "movimientos_de_stock_comercio_id_comercios_id_fk" FOREIGN KEY ("comercio_id") REFERENCES "public"."comercios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimientos_de_stock" ADD CONSTRAINT "movimientos_de_stock_producto_id_productos_id_fk" FOREIGN KEY ("producto_id") REFERENCES "public"."productos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimientos_de_stock" ADD CONSTRAINT "movimientos_de_stock_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "movimientos_de_stock_comercio_idx" ON "movimientos_de_stock" USING btree ("comercio_id");--> statement-breakpoint
CREATE INDEX "movimientos_de_stock_producto_fecha_idx" ON "movimientos_de_stock" USING btree ("producto_id","fecha");--> statement-breakpoint
CREATE INDEX "items_de_venta_producto_idx" ON "items_de_venta" USING btree ("producto_id");