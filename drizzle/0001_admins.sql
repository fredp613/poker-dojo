ALTER TABLE `invites` ADD `role` text DEFAULT 'player' NOT NULL;--> statement-breakpoint
ALTER TABLE `invites` ADD `created_by` text;--> statement-breakpoint
ALTER TABLE `users` ADD `admin_invite_id` text;--> statement-breakpoint
ALTER TABLE `users` ADD `admin_key` text;