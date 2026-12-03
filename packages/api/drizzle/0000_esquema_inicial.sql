CREATE TABLE "cajas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"comercio_id" uuid NOT NULL,
	"nombre" text NOT NULL,
	"token_hash" text NOT NULL,
	"activa" boolean DEFAULT true NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cajas_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "clientes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"comercio_id" uuid NOT NULL,
	"nombre" text NOT NULL,
	"telefono" text,
	"limite_centavos" bigint,
	"activo" boolean DEFAULT true NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "codigos_de_barra" (
	"comercio_id" uuid NOT NULL,
	"codigo" text NOT NULL,
	"producto_id" uuid NOT NULL,
	CONSTRAINT "codigos_de_barra_comercio_id_codigo_pk" PRIMARY KEY("comercio_id","codigo")
);
--> statement-breakpoint
CREATE TABLE "comercios" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nombre" text NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "items_de_venta" (
	"id" uuid PRIMARY KEY NOT NULL,
	"comercio_id" uuid NOT NULL,
	"venta_id" uuid NOT NULL,
	"producto_id" uuid,
	"descripcion" text NOT NULL,
	"cantidad" integer NOT NULL,
	"precio_unitario_centavos" bigint NOT NULL,
	"subtotal_centavos" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "movimientos_de_caja" (
	"id" uuid PRIMARY KEY NOT NULL,
	"comercio_id" uuid NOT NULL,
	"turno_id" uuid NOT NULL,
	"tipo" text NOT NULL,
	"monto_centavos" bigint NOT NULL,
	"motivo" text NOT NULL,
	"fecha" timestamp with time zone NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "movimientos_de_caja_monto_positivo" CHECK ("movimientos_de_caja"."monto_centavos" > 0)
);
--> statement-breakpoint
CREATE TABLE "movimientos_de_cuenta_corriente" (
	"id" uuid PRIMARY KEY NOT NULL,
	"comercio_id" uuid NOT NULL,
	"cliente_id" uuid NOT NULL,
	"venta_id" uuid,
	"monto_centavos" bigint NOT NULL,
	"nota" text,
	"fecha" timestamp with time zone NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pagos_de_venta" (
	"id" uuid PRIMARY KEY NOT NULL,
	"comercio_id" uuid NOT NULL,
	"venta_id" uuid NOT NULL,
	"medio" text NOT NULL,
	"monto_centavos" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "productos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"comercio_id" uuid NOT NULL,
	"nombre" text NOT NULL,
	"rubro_id" uuid,
	"proveedor_id" uuid,
	"costo_centavos" bigint,
	"precio_centavos" bigint NOT NULL,
	"stock" integer,
	"stock_minimo" integer,
	"activo" boolean DEFAULT true NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "productos_precio_no_negativo" CHECK ("productos"."precio_centavos" >= 0)
);
--> statement-breakpoint
CREATE TABLE "proveedores" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"comercio_id" uuid NOT NULL,
	"nombre" text NOT NULL,
	"telefono" text,
	"notas" text
);
--> statement-breakpoint
CREATE TABLE "rubros" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"comercio_id" uuid NOT NULL,
	"nombre" text NOT NULL,
	CONSTRAINT "rubros_comercio_nombre_uq" UNIQUE("comercio_id","nombre")
);
--> statement-breakpoint
CREATE TABLE "turnos" (
	"id" uuid PRIMARY KEY NOT NULL,
	"comercio_id" uuid NOT NULL,
	"caja_id" uuid NOT NULL,
	"abierto_en" timestamp with time zone NOT NULL,
	"efectivo_inicial_centavos" bigint NOT NULL,
	"cerrado_en" timestamp with time zone,
	"efectivo_contado_centavos" bigint,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "usuarios" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"comercio_id" uuid NOT NULL,
	"nombre" text NOT NULL,
	"email" text NOT NULL,
	"rol" text NOT NULL,
	"activo" boolean DEFAULT true NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "usuarios_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "ventas" (
	"id" uuid PRIMARY KEY NOT NULL,
	"comercio_id" uuid NOT NULL,
	"caja_id" uuid NOT NULL,
	"turno_id" uuid,
	"fecha" timestamp with time zone NOT NULL,
	"total_centavos" bigint NOT NULL,
	"anula_venta_id" uuid,
	"cliente_id" uuid,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "cajas" ADD CONSTRAINT "cajas_comercio_id_comercios_id_fk" FOREIGN KEY ("comercio_id") REFERENCES "public"."comercios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clientes" ADD CONSTRAINT "clientes_comercio_id_comercios_id_fk" FOREIGN KEY ("comercio_id") REFERENCES "public"."comercios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "codigos_de_barra" ADD CONSTRAINT "codigos_de_barra_comercio_id_comercios_id_fk" FOREIGN KEY ("comercio_id") REFERENCES "public"."comercios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "codigos_de_barra" ADD CONSTRAINT "codigos_de_barra_producto_id_productos_id_fk" FOREIGN KEY ("producto_id") REFERENCES "public"."productos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "items_de_venta" ADD CONSTRAINT "items_de_venta_comercio_id_comercios_id_fk" FOREIGN KEY ("comercio_id") REFERENCES "public"."comercios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "items_de_venta" ADD CONSTRAINT "items_de_venta_venta_id_ventas_id_fk" FOREIGN KEY ("venta_id") REFERENCES "public"."ventas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "items_de_venta" ADD CONSTRAINT "items_de_venta_producto_id_productos_id_fk" FOREIGN KEY ("producto_id") REFERENCES "public"."productos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimientos_de_caja" ADD CONSTRAINT "movimientos_de_caja_comercio_id_comercios_id_fk" FOREIGN KEY ("comercio_id") REFERENCES "public"."comercios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimientos_de_caja" ADD CONSTRAINT "movimientos_de_caja_turno_id_turnos_id_fk" FOREIGN KEY ("turno_id") REFERENCES "public"."turnos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimientos_de_cuenta_corriente" ADD CONSTRAINT "movimientos_de_cuenta_corriente_comercio_id_comercios_id_fk" FOREIGN KEY ("comercio_id") REFERENCES "public"."comercios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimientos_de_cuenta_corriente" ADD CONSTRAINT "movimientos_de_cuenta_corriente_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimientos_de_cuenta_corriente" ADD CONSTRAINT "movimientos_de_cuenta_corriente_venta_id_ventas_id_fk" FOREIGN KEY ("venta_id") REFERENCES "public"."ventas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pagos_de_venta" ADD CONSTRAINT "pagos_de_venta_comercio_id_comercios_id_fk" FOREIGN KEY ("comercio_id") REFERENCES "public"."comercios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pagos_de_venta" ADD CONSTRAINT "pagos_de_venta_venta_id_ventas_id_fk" FOREIGN KEY ("venta_id") REFERENCES "public"."ventas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "productos" ADD CONSTRAINT "productos_comercio_id_comercios_id_fk" FOREIGN KEY ("comercio_id") REFERENCES "public"."comercios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "productos" ADD CONSTRAINT "productos_rubro_id_rubros_id_fk" FOREIGN KEY ("rubro_id") REFERENCES "public"."rubros"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "productos" ADD CONSTRAINT "productos_proveedor_id_proveedores_id_fk" FOREIGN KEY ("proveedor_id") REFERENCES "public"."proveedores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proveedores" ADD CONSTRAINT "proveedores_comercio_id_comercios_id_fk" FOREIGN KEY ("comercio_id") REFERENCES "public"."comercios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rubros" ADD CONSTRAINT "rubros_comercio_id_comercios_id_fk" FOREIGN KEY ("comercio_id") REFERENCES "public"."comercios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "turnos" ADD CONSTRAINT "turnos_comercio_id_comercios_id_fk" FOREIGN KEY ("comercio_id") REFERENCES "public"."comercios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "turnos" ADD CONSTRAINT "turnos_caja_id_cajas_id_fk" FOREIGN KEY ("caja_id") REFERENCES "public"."cajas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "usuarios" ADD CONSTRAINT "usuarios_comercio_id_comercios_id_fk" FOREIGN KEY ("comercio_id") REFERENCES "public"."comercios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ventas" ADD CONSTRAINT "ventas_comercio_id_comercios_id_fk" FOREIGN KEY ("comercio_id") REFERENCES "public"."comercios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ventas" ADD CONSTRAINT "ventas_caja_id_cajas_id_fk" FOREIGN KEY ("caja_id") REFERENCES "public"."cajas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ventas" ADD CONSTRAINT "ventas_turno_id_turnos_id_fk" FOREIGN KEY ("turno_id") REFERENCES "public"."turnos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ventas" ADD CONSTRAINT "ventas_anula_venta_id_ventas_id_fk" FOREIGN KEY ("anula_venta_id") REFERENCES "public"."ventas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ventas" ADD CONSTRAINT "ventas_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cajas_comercio_idx" ON "cajas" USING btree ("comercio_id");--> statement-breakpoint
CREATE INDEX "clientes_comercio_idx" ON "clientes" USING btree ("comercio_id");--> statement-breakpoint
CREATE INDEX "codigos_de_barra_producto_idx" ON "codigos_de_barra" USING btree ("producto_id");--> statement-breakpoint
CREATE INDEX "items_de_venta_comercio_idx" ON "items_de_venta" USING btree ("comercio_id");--> statement-breakpoint
CREATE INDEX "items_de_venta_venta_idx" ON "items_de_venta" USING btree ("venta_id");--> statement-breakpoint
CREATE INDEX "movimientos_de_caja_comercio_idx" ON "movimientos_de_caja" USING btree ("comercio_id");--> statement-breakpoint
CREATE INDEX "movimientos_de_caja_turno_idx" ON "movimientos_de_caja" USING btree ("turno_id");--> statement-breakpoint
CREATE INDEX "movimientos_cc_comercio_idx" ON "movimientos_de_cuenta_corriente" USING btree ("comercio_id");--> statement-breakpoint
CREATE INDEX "movimientos_cc_cliente_idx" ON "movimientos_de_cuenta_corriente" USING btree ("cliente_id");--> statement-breakpoint
CREATE INDEX "pagos_de_venta_comercio_idx" ON "pagos_de_venta" USING btree ("comercio_id");--> statement-breakpoint
CREATE INDEX "pagos_de_venta_venta_idx" ON "pagos_de_venta" USING btree ("venta_id");--> statement-breakpoint
CREATE INDEX "productos_comercio_idx" ON "productos" USING btree ("comercio_id");--> statement-breakpoint
CREATE INDEX "productos_comercio_actualizado_idx" ON "productos" USING btree ("comercio_id","actualizado_en");--> statement-breakpoint
CREATE INDEX "proveedores_comercio_idx" ON "proveedores" USING btree ("comercio_id");--> statement-breakpoint
CREATE INDEX "turnos_comercio_idx" ON "turnos" USING btree ("comercio_id");--> statement-breakpoint
CREATE INDEX "turnos_caja_idx" ON "turnos" USING btree ("caja_id");--> statement-breakpoint
CREATE INDEX "usuarios_comercio_idx" ON "usuarios" USING btree ("comercio_id");--> statement-breakpoint
CREATE INDEX "ventas_comercio_fecha_idx" ON "ventas" USING btree ("comercio_id","fecha");--> statement-breakpoint
CREATE INDEX "ventas_turno_idx" ON "ventas" USING btree ("turno_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ventas_anula_venta_uq" ON "ventas" USING btree ("anula_venta_id");