ALTER TABLE "items_de_venta" ADD COLUMN "orden" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "pagos_de_venta" ADD COLUMN "orden" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "ventas" ADD COLUMN "vuelto_centavos" bigint DEFAULT 0 NOT NULL;