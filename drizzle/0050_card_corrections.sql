CREATE TABLE "import_ignores" (
	"account_id" uuid NOT NULL,
	"checksum" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "import_ignores_account_id_checksum_pk" PRIMARY KEY("account_id","checksum")
);
--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "corrected_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "card_settlements" ADD COLUMN "amount_set" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "import_ignores" ADD CONSTRAINT "import_ignores_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;