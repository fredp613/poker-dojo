CREATE TABLE `hands` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`session_id` text NOT NULL,
	`variant` text NOT NULL,
	`mode` text NOT NULL,
	`played_at` integer NOT NULL,
	`net_bb` real NOT NULL,
	`vpip` integer NOT NULL,
	`pfr` integer NOT NULL,
	`bets` integer NOT NULL,
	`calls` integer NOT NULL,
	`showdown` integer NOT NULL,
	`won` integer NOT NULL,
	`accuracy` real,
	`ev_loss_bb` real NOT NULL,
	`detail` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `hands_user` ON `hands` (`user_id`,`played_at`);--> statement-breakpoint
CREATE TABLE `invites` (
	`id` text PRIMARY KEY NOT NULL,
	`note` text NOT NULL,
	`created_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	`redeemed_at` integer,
	`redeemed_by` text,
	`revoked_at` integer
);
--> statement-breakpoint
CREATE TABLE `passkeys` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`public_key` text NOT NULL,
	`alg` integer NOT NULL,
	`counter` integer DEFAULT 0 NOT NULL,
	`transports` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `profiles` (
	`user_id` text PRIMARY KEY NOT NULL,
	`tournament_rating` integer NOT NULL,
	`tournament_games` integer DEFAULT 0 NOT NULL,
	`cash_rating` integer NOT NULL,
	`cash_games` integer DEFAULT 0 NOT NULL,
	`peak_rating` integer NOT NULL,
	`coach_id` text NOT NULL,
	`settings` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `saves` (
	`user_id` text PRIMARY KEY NOT NULL,
	`saved_at` integer NOT NULL,
	`state` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`variant` text NOT NULL,
	`mode` text NOT NULL,
	`level` integer NOT NULL,
	`players` integer NOT NULL,
	`started_at` integer NOT NULL,
	`ended_at` integer NOT NULL,
	`hands` integer NOT NULL,
	`place` integer,
	`net_bb` real NOT NULL,
	`accuracy` real NOT NULL,
	`score` integer NOT NULL,
	`rating_before` integer NOT NULL,
	`rating_after` integer NOT NULL,
	`assist` real NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `sessions_user` ON `sessions` (`user_id`,`ended_at`);--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`username` text NOT NULL,
	`role` text NOT NULL,
	`password_hash` text,
	`password_salt` text,
	`invite_id` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_username_unique` ON `users` (`username`);