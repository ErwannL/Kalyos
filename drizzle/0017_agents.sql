CREATE TABLE `agent_conversations` (
	`id` text PRIMARY KEY NOT NULL,
	`agent` text NOT NULL,
	`player_id` text,
	`user_id` text,
	`visitor_id` text,
	`lang` text DEFAULT 'fr' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`player_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `agent_conv_player_idx` ON `agent_conversations` (`agent`,`player_id`);--> statement-breakpoint
CREATE INDEX `agent_conv_user_idx` ON `agent_conversations` (`agent`,`user_id`);--> statement-breakpoint
CREATE INDEX `agent_conv_visitor_idx` ON `agent_conversations` (`agent`,`visitor_id`);--> statement-breakpoint
CREATE INDEX `agent_conv_updated_idx` ON `agent_conversations` (`updated_at`);--> statement-breakpoint
CREATE TABLE `agent_messages` (
	`id` text PRIMARY KEY NOT NULL,
	`conversation_id` text NOT NULL,
	`role` text NOT NULL,
	`content` text NOT NULL,
	`sources` text DEFAULT '[]' NOT NULL,
	`tools` text DEFAULT '[]' NOT NULL,
	`model` text,
	`input_tokens` integer DEFAULT 0 NOT NULL,
	`output_tokens` integer DEFAULT 0 NOT NULL,
	`cost_micro_usd` integer DEFAULT 0 NOT NULL,
	`outcome` text,
	`feedback` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`conversation_id`) REFERENCES `agent_conversations`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `agent_msg_conv_idx` ON `agent_messages` (`conversation_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `agent_pending_actions` (
	`id` text PRIMARY KEY NOT NULL,
	`conversation_id` text NOT NULL,
	`agent` text NOT NULL,
	`tool` text NOT NULL,
	`input` text NOT NULL,
	`summary` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`created_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	`decided_at` integer,
	`result` text,
	FOREIGN KEY (`conversation_id`) REFERENCES `agent_conversations`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `agent_action_conv_idx` ON `agent_pending_actions` (`conversation_id`);--> statement-breakpoint
CREATE TABLE `agent_usage_daily` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`agent` text NOT NULL,
	`day` text NOT NULL,
	`messages` integer DEFAULT 0 NOT NULL,
	`input_tokens` integer DEFAULT 0 NOT NULL,
	`output_tokens` integer DEFAULT 0 NOT NULL,
	`cost_micro_usd` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `agent_usage_agent_day_uq` ON `agent_usage_daily` (`agent`,`day`);