CREATE TABLE "alert_events" (
	"id" serial PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"run_date" date NOT NULL,
	"card_id" text,
	"variant" text,
	"set_id" text,
	"price_usd" numeric(10, 2),
	"previous_usd" numeric(10, 2),
	"threshold_usd" numeric(10, 2),
	"seen_at" timestamp with time zone,
	"notified_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "alert_rules" (
	"id" serial PRIMARY KEY NOT NULL,
	"card_id" text NOT NULL,
	"variant" text NOT NULL,
	"kind" text NOT NULL,
	"threshold_usd" numeric(10, 2) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "alert_rules_kind" CHECK ("alert_rules"."kind" in ('above', 'below'))
);
--> statement-breakpoint
CREATE TABLE "app_settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "watchlist" ADD COLUMN "added_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "watchlist" ADD COLUMN "added_usd" numeric(10, 2);--> statement-breakpoint
ALTER TABLE "alert_events" ADD CONSTRAINT "alert_events_card_id_cards_id_fk" FOREIGN KEY ("card_id") REFERENCES "public"."cards"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alert_events" ADD CONSTRAINT "alert_events_set_id_sets_id_fk" FOREIGN KEY ("set_id") REFERENCES "public"."sets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alert_rules" ADD CONSTRAINT "alert_rules_card_id_cards_id_fk" FOREIGN KEY ("card_id") REFERENCES "public"."cards"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "alert_events_once" ON "alert_events" USING btree ("kind",coalesce("card_id", ''),coalesce("variant", ''),coalesce("set_id", ''),"run_date");--> statement-breakpoint
CREATE INDEX "alert_events_unseen" ON "alert_events" USING btree ("seen_at");--> statement-breakpoint
CREATE UNIQUE INDEX "alert_rules_card_kind" ON "alert_rules" USING btree ("card_id","variant","kind");