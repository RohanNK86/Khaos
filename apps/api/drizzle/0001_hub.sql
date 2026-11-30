CREATE TABLE "hub_credits" (
	"key" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"amount" integer NOT NULL,
	"reason" text NOT NULL,
	"tool_id" text,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "hub_fixes" (
	"id" text PRIMARY KEY NOT NULL,
	"tool_id" text NOT NULL,
	"draft_tool_id" text NOT NULL,
	"author_id" text NOT NULL,
	"note" text NOT NULL,
	"status" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "hub_installs" (
	"user_id" text NOT NULL,
	"tool_id" text NOT NULL,
	CONSTRAINT "hub_installs_user_id_tool_id_pk" PRIMARY KEY("user_id","tool_id")
);
--> statement-breakpoint
CREATE TABLE "hub_listings" (
	"tool_id" text PRIMARY KEY NOT NULL,
	"author_id" text NOT NULL,
	"summary" text NOT NULL,
	"tags" jsonb NOT NULL,
	"example_inputs" jsonb NOT NULL,
	"verified" boolean DEFAULT false NOT NULL,
	"verified_by" text,
	"request_id" text,
	"health" jsonb NOT NULL,
	"check_run_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"published_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "hub_requests" (
	"id" text PRIMARY KEY NOT NULL,
	"site_url" text NOT NULL,
	"title" text NOT NULL,
	"detail" text NOT NULL,
	"author_id" text NOT NULL,
	"reward" integer NOT NULL,
	"status" text NOT NULL,
	"fulfilled_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "hub_sessions" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "hub_stars" (
	"user_id" text NOT NULL,
	"tool_id" text NOT NULL,
	CONSTRAINT "hub_stars_user_id_tool_id_pk" PRIMARY KEY("user_id","tool_id")
);
--> statement-breakpoint
CREATE TABLE "hub_users" (
	"id" text PRIMARY KEY NOT NULL,
	"github_id" text,
	"login" text NOT NULL,
	"name" text,
	"avatar_url" text,
	"mcp_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "hub_users_github_id_unique" UNIQUE("github_id"),
	CONSTRAINT "hub_users_login_unique" UNIQUE("login"),
	CONSTRAINT "hub_users_mcp_key_unique" UNIQUE("mcp_key")
);
--> statement-breakpoint
CREATE INDEX "hub_credits_user_idx" ON "hub_credits" USING btree ("user_id");