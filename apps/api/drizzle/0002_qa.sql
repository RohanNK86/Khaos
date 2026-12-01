CREATE TABLE "hub_answers" (
	"id" text PRIMARY KEY NOT NULL,
	"question_id" text NOT NULL,
	"author_id" text NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "hub_questions" (
	"id" text PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"author_id" text NOT NULL,
	"tool_id" text,
	"site_url" text,
	"tags" jsonb NOT NULL,
	"accepted_answer_id" text,
	"explainer" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "hub_votes" (
	"user_id" text NOT NULL,
	"target_id" text NOT NULL,
	"kind" text NOT NULL,
	CONSTRAINT "hub_votes_user_id_target_id_kind_pk" PRIMARY KEY("user_id","target_id","kind")
);
--> statement-breakpoint
CREATE INDEX "hub_answers_question_idx" ON "hub_answers" USING btree ("question_id");--> statement-breakpoint
CREATE INDEX "hub_votes_target_idx" ON "hub_votes" USING btree ("target_id");