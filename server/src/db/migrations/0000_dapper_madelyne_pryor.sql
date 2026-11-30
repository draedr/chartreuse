CREATE TABLE "alternate_greetings" (
	"character_id" integer NOT NULL,
	"position" integer NOT NULL,
	"content" text NOT NULL,
	CONSTRAINT "alternate_greetings_character_id_position_pk" PRIMARY KEY("character_id","position")
);
--> statement-breakpoint
CREATE TABLE "character_tags" (
	"character_id" integer NOT NULL,
	"tag_id" integer NOT NULL,
	CONSTRAINT "character_tags_character_id_tag_id_pk" PRIMARY KEY("character_id","tag_id")
);
--> statement-breakpoint
CREATE TABLE "characters" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"personality" text DEFAULT '' NOT NULL,
	"scenario" text DEFAULT '' NOT NULL,
	"first_mes" text DEFAULT '' NOT NULL,
	"mes_example" text DEFAULT '' NOT NULL,
	"creator_notes" text DEFAULT '' NOT NULL,
	"system_prompt" text DEFAULT '' NOT NULL,
	"post_history_instructions" text DEFAULT '' NOT NULL,
	"creator" text DEFAULT '' NOT NULL,
	"character_version" text DEFAULT '' NOT NULL,
	"spec" text NOT NULL,
	"spec_version" text DEFAULT '' NOT NULL,
	"extensions_json" text DEFAULT '{}' NOT NULL,
	"raw_json" text NOT NULL,
	"source_hash" text NOT NULL,
	"original_hash" text NOT NULL,
	"original_ext" text NOT NULL,
	"original_filename" text NOT NULL,
	"has_avatar" boolean DEFAULT false NOT NULL,
	"text_length" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "chats" (
	"id" serial PRIMARY KEY NOT NULL,
	"character_id" integer NOT NULL,
	"original_filename" text NOT NULL,
	"user_name" text DEFAULT '' NOT NULL,
	"character_name" text DEFAULT '' NOT NULL,
	"create_date" text DEFAULT '' NOT NULL,
	"message_count" integer DEFAULT 0 NOT NULL,
	"file_size" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "entry_keys" (
	"entry_id" integer NOT NULL,
	"key" text NOT NULL,
	"secondary" boolean DEFAULT false NOT NULL,
	CONSTRAINT "entry_keys_entry_id_key_secondary_pk" PRIMARY KEY("entry_id","key","secondary")
);
--> statement-breakpoint
CREATE TABLE "import_files" (
	"id" serial PRIMARY KEY NOT NULL,
	"path" text NOT NULL,
	"kind" text NOT NULL,
	"file_hash" text NOT NULL,
	"source_hash" text,
	"entity_type" text,
	"entity_id" integer,
	"status" text NOT NULL,
	"error" text,
	"first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_processed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "import_log" (
	"id" serial PRIMARY KEY NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"path" text NOT NULL,
	"kind" text NOT NULL,
	"action" text NOT NULL,
	"detail" text,
	"entity_type" text,
	"entity_id" integer
);
--> statement-breakpoint
CREATE TABLE "lorebook_entries" (
	"id" serial PRIMARY KEY NOT NULL,
	"lorebook_id" integer NOT NULL,
	"position_idx" integer NOT NULL,
	"source_uid" text,
	"content" text DEFAULT '' NOT NULL,
	"comment" text DEFAULT '' NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"constant" boolean DEFAULT false NOT NULL,
	"selective" boolean DEFAULT false NOT NULL,
	"insertion_order" integer DEFAULT 0 NOT NULL,
	"insert_position" text DEFAULT '' NOT NULL,
	"case_sensitive" boolean,
	"priority" integer,
	"probability" integer,
	"keys_json" text DEFAULT '[]' NOT NULL,
	"secondary_keys_json" text DEFAULT '[]' NOT NULL,
	"extensions_json" text DEFAULT '{}' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lorebooks" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"origin" text NOT NULL,
	"character_id" integer,
	"scan_depth" integer,
	"token_budget" integer,
	"recursive_scanning" boolean,
	"extensions_json" text DEFAULT '{}' NOT NULL,
	"raw_json" text NOT NULL,
	"source_hash" text NOT NULL,
	"original_hash" text,
	"original_filename" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "persona_characters" (
	"persona_id" integer NOT NULL,
	"character_id" integer NOT NULL,
	CONSTRAINT "persona_characters_persona_id_character_id_pk" PRIMARY KEY("persona_id","character_id")
);
--> statement-breakpoint
CREATE TABLE "persona_groups" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"color" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "personas" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"subtitle" text DEFAULT '' NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"group_id" integer,
	"has_avatar" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tags" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "alternate_greetings" ADD CONSTRAINT "alternate_greetings_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "character_tags" ADD CONSTRAINT "character_tags_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "character_tags" ADD CONSTRAINT "character_tags_tag_id_tags_id_fk" FOREIGN KEY ("tag_id") REFERENCES "public"."tags"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chats" ADD CONSTRAINT "chats_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entry_keys" ADD CONSTRAINT "entry_keys_entry_id_lorebook_entries_id_fk" FOREIGN KEY ("entry_id") REFERENCES "public"."lorebook_entries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lorebook_entries" ADD CONSTRAINT "lorebook_entries_lorebook_id_lorebooks_id_fk" FOREIGN KEY ("lorebook_id") REFERENCES "public"."lorebooks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lorebooks" ADD CONSTRAINT "lorebooks_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "persona_characters" ADD CONSTRAINT "persona_characters_persona_id_personas_id_fk" FOREIGN KEY ("persona_id") REFERENCES "public"."personas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "persona_characters" ADD CONSTRAINT "persona_characters_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "personas" ADD CONSTRAINT "personas_group_id_persona_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."persona_groups"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_character_tags_tag" ON "character_tags" USING btree ("tag_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_characters_source_hash" ON "characters" USING btree ("source_hash");--> statement-breakpoint
CREATE INDEX "idx_characters_name_lower" ON "characters" USING btree (lower("name"));--> statement-breakpoint
CREATE INDEX "idx_characters_creator_lower" ON "characters" USING btree (lower("creator"));--> statement-breakpoint
CREATE INDEX "idx_characters_original_hash" ON "characters" USING btree ("original_hash");--> statement-breakpoint
CREATE INDEX "idx_characters_created_at" ON "characters" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "idx_characters_updated_at" ON "characters" USING btree ("updated_at");--> statement-breakpoint
CREATE INDEX "idx_characters_text_length" ON "characters" USING btree ("text_length");--> statement-breakpoint
CREATE INDEX "idx_chats_character" ON "chats" USING btree ("character_id");--> statement-breakpoint
CREATE INDEX "idx_chats_created_at" ON "chats" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "idx_entry_keys_key_lower" ON "entry_keys" USING btree (lower("key"));--> statement-breakpoint
CREATE UNIQUE INDEX "ux_import_files_path" ON "import_files" USING btree ("path");--> statement-breakpoint
CREATE INDEX "idx_import_files_status" ON "import_files" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_import_log_at" ON "import_log" USING btree ("at");--> statement-breakpoint
CREATE INDEX "idx_import_log_id_desc" ON "import_log" USING btree ("id");--> statement-breakpoint
CREATE INDEX "idx_entries_lorebook" ON "lorebook_entries" USING btree ("lorebook_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_lorebooks_source_hash" ON "lorebooks" USING btree ("source_hash");--> statement-breakpoint
CREATE INDEX "idx_lorebooks_character" ON "lorebooks" USING btree ("character_id");--> statement-breakpoint
CREATE INDEX "idx_lorebooks_name_lower" ON "lorebooks" USING btree (lower("name"));--> statement-breakpoint
CREATE INDEX "idx_lorebooks_created_at" ON "lorebooks" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "idx_lorebooks_updated_at" ON "lorebooks" USING btree ("updated_at");--> statement-breakpoint
CREATE INDEX "idx_persona_characters_character" ON "persona_characters" USING btree ("character_id");--> statement-breakpoint
CREATE INDEX "idx_personas_name_lower" ON "personas" USING btree (lower("name"));--> statement-breakpoint
CREATE INDEX "idx_personas_group" ON "personas" USING btree ("group_id");--> statement-breakpoint
CREATE INDEX "idx_personas_created_at" ON "personas" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "idx_personas_updated_at" ON "personas" USING btree ("updated_at");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_tags_name_lower" ON "tags" USING btree (lower("name"));