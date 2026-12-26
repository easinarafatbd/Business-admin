CREATE TABLE "site_events" (
	"id" serial PRIMARY KEY NOT NULL,
	"workspace_id" integer NOT NULL,
	"visitor_id" integer NOT NULL,
	"type" text NOT NULL,
	"path" text NOT NULL,
	"label" text,
	"view_key" text,
	"session" text,
	"source" text,
	"campaign" text,
	"ip" text,
	"seconds" integer,
	"scroll" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "site_events_view_key_unique" UNIQUE("view_key")
);
--> statement-breakpoint
CREATE TABLE "site_visitors" (
	"id" serial PRIMARY KEY NOT NULL,
	"workspace_id" integer NOT NULL,
	"key" text NOT NULL,
	"label" text,
	"mine" boolean DEFAULT false NOT NULL,
	"ip" text,
	"country" text,
	"city" text,
	"device" text,
	"browser" text,
	"os" text,
	"source" text DEFAULT 'Direct' NOT NULL,
	"first_seen" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "site_events" ADD CONSTRAINT "site_events_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_events" ADD CONSTRAINT "site_events_visitor_id_site_visitors_id_fk" FOREIGN KEY ("visitor_id") REFERENCES "public"."site_visitors"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_visitors" ADD CONSTRAINT "site_visitors_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "site_events_time_idx" ON "site_events" USING btree ("workspace_id","created_at");--> statement-breakpoint
CREATE INDEX "site_events_visitor_idx" ON "site_events" USING btree ("visitor_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "site_visitors_key_idx" ON "site_visitors" USING btree ("workspace_id","key");--> statement-breakpoint
CREATE INDEX "site_visitors_seen_idx" ON "site_visitors" USING btree ("workspace_id","last_seen");