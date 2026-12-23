CREATE TABLE `house_games` (
	`user_id` text NOT NULL,
	`game` text NOT NULL,
	`rating` integer NOT NULL,
	`games` integer NOT NULL,
	`peak` integer NOT NULL,
	`coach_id` text,
	`save` text,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `game`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
