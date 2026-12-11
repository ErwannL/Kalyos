CREATE TABLE `admin_history` (
	`id` text PRIMARY KEY NOT NULL,
	`actor_id` text,
	`actor_name` text NOT NULL,
	`via` text NOT NULL,
	`action` text NOT NULL,
	`resource_type` text NOT NULL,
	`resource_id` text NOT NULL,
	`resource_label` text NOT NULL,
	`before` text,
	`after` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `admin_history_created_idx` ON `admin_history` (`created_at`);--> statement-breakpoint
CREATE INDEX `admin_history_resource_idx` ON `admin_history` (`resource_type`,`resource_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `admin_history_actor_idx` ON `admin_history` (`actor_id`,`created_at`);--> statement-breakpoint
-- Ajout seul : toute modification ou suppression d'une entrée est refusée par la base elle-même, quel que soit l'appelant.
CREATE TRIGGER `admin_history_no_update` BEFORE UPDATE ON `admin_history`
BEGIN
	SELECT RAISE(ABORT, 'admin_history est en ajout seul : modification interdite');
END;--> statement-breakpoint
CREATE TRIGGER `admin_history_no_delete` BEFORE DELETE ON `admin_history`
BEGIN
	SELECT RAISE(ABORT, 'admin_history est en ajout seul : suppression interdite');
END;
