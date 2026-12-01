CREATE TABLE "seal_credentials" (
	"id" text PRIMARY KEY NOT NULL,
	"user" text NOT NULL,
	"credential_id" text NOT NULL,
	"public_key" text NOT NULL,
	"counter" integer DEFAULT 0 NOT NULL,
	"transports" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "seal_credentials_credential_id_unique" UNIQUE("credential_id")
);
