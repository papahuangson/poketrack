CREATE TABLE "value_snapshots" (
	"date" date PRIMARY KEY NOT NULL,
	"total_cents" integer NOT NULL,
	"priced_copies" integer NOT NULL,
	"unpriced_copies" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
