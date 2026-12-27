-- Hand-edited after drizzle-kit: every table gets InnoDB + utf8mb4_bin (git refs are case-sensitive),
-- whatever the database default collation is (e.g. a database created in phpMyAdmin).
CREATE TABLE `audit_log` (
	`id` int AUTO_INCREMENT NOT NULL,
	`at` datetime(3) NOT NULL,
	`action` varchar(64) NOT NULL,
	`target_type` varchar(32),
	`target_id` int,
	`ip` varchar(64),
	`details_json` text,
	CONSTRAINT `audit_log_id` PRIMARY KEY(`id`),
	CONSTRAINT `audit_log_details_json` CHECK(`audit_log`.`details_json` IS NULL OR JSON_VALID(`audit_log`.`details_json`))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE `branch_mappings` (
	`id` int AUTO_INCREMENT NOT NULL,
	`job_id` int NOT NULL,
	`source_branch` varchar(255) NOT NULL,
	`destination_branch` varchar(255) NOT NULL,
	`position` int NOT NULL,
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `branch_mappings_id` PRIMARY KEY(`id`),
	CONSTRAINT `branch_mappings_job_source_uq` UNIQUE(`job_id`,`source_branch`),
	CONSTRAINT `branch_mappings_job_destination_uq` UNIQUE(`job_id`,`destination_branch`),
	CONSTRAINT `branch_mappings_src_safe` CHECK(CHAR_LENGTH(`branch_mappings`.`source_branch`) BETWEEN 1 AND 255 AND `branch_mappings`.`source_branch` NOT LIKE '-%'),
	CONSTRAINT `branch_mappings_dst_safe` CHECK(CHAR_LENGTH(`branch_mappings`.`destination_branch`) BETWEEN 1 AND 255 AND `branch_mappings`.`destination_branch` NOT LIKE '-%')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE `credentials` (
	`id` int AUTO_INCREMENT NOT NULL,
	`public_id` varchar(64) NOT NULL,
	`label` varchar(100) NOT NULL,
	`provider` varchar(16) NOT NULL DEFAULT 'github',
	`github_login` varchar(100) NOT NULL,
	`github_user_id` int NOT NULL,
	`token_type` varchar(16) NOT NULL,
	`token_ciphertext` text NOT NULL,
	`key_id` varchar(64) NOT NULL,
	`token_last4` char(4) NOT NULL,
	`scopes` text,
	`expires_at` datetime(3),
	`last_validated_at` datetime(3) NOT NULL,
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `credentials_id` PRIMARY KEY(`id`),
	CONSTRAINT `credentials_public_id_unique` UNIQUE(`public_id`),
	CONSTRAINT `credentials_label_unique` UNIQUE(`label`),
	CONSTRAINT `credentials_provider` CHECK(`credentials`.`provider` IN ('github')),
	CONSTRAINT `credentials_token_type` CHECK(`credentials`.`token_type` IN ('fine-grained', 'classic', 'unknown')),
	CONSTRAINT `credentials_envelope` CHECK(`credentials`.`token_ciphertext` LIKE 'v1.%'),
	CONSTRAINT `credentials_last4` CHECK(CHAR_LENGTH(`credentials`.`token_last4`) = 4),
	CONSTRAINT `credentials_label_len` CHECK(CHAR_LENGTH(`credentials`.`label`) BETWEEN 1 AND 100)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE `jobs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(100) NOT NULL,
	`source_repository_id` int NOT NULL,
	`source_credential_id` int,
	`destination_repository_id` int NOT NULL,
	`destination_credential_id` int,
	`source_ref_prefix` varchar(150) NOT NULL DEFAULT 'refs/heads/',
	`source_fetch_first` boolean NOT NULL DEFAULT false,
	`watch_changes` boolean NOT NULL DEFAULT false,
	`destination_ownership` varchar(16) NOT NULL,
	`allow_public_destination` boolean NOT NULL DEFAULT false,
	`schedule_kind` varchar(16) NOT NULL,
	`schedule_interval_minutes` int,
	`schedule_time` varchar(5),
	`schedule_cron` varchar(100),
	`schedule_tz` varchar(64),
	`schedule_anchor_at` datetime(3) NOT NULL,
	`next_run_at` datetime(3) NOT NULL,
	`authorized_by` varchar(200) NOT NULL,
	`authorization_note` text,
	`enabled` boolean NOT NULL DEFAULT true,
	`archived_at` datetime(3),
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `jobs_id` PRIMARY KEY(`id`),
	CONSTRAINT `jobs_name_len` CHECK(CHAR_LENGTH(`jobs`.`name`) BETWEEN 1 AND 100),
	CONSTRAINT `jobs_source_ref_prefix` CHECK(`jobs`.`source_ref_prefix` = 'refs/heads/' OR REGEXP_LIKE(`jobs`.`source_ref_prefix`, '^refs/remotes/[A-Za-z0-9._-]+/$', 'c')),
	CONSTRAINT `jobs_ownership` CHECK(`jobs`.`destination_ownership` IN ('owned', 'shared')),
	CONSTRAINT `jobs_authorized_by` CHECK(CHAR_LENGTH(TRIM(`jobs`.`authorized_by`)) > 0),
	CONSTRAINT `jobs_schedule_shape` CHECK(
    (`jobs`.`schedule_kind` = 'interval' AND `jobs`.`schedule_interval_minutes` >= 15
       AND `jobs`.`schedule_time` IS NULL AND `jobs`.`schedule_cron` IS NULL)
    OR (`jobs`.`schedule_kind` = 'daily' AND REGEXP_LIKE(`jobs`.`schedule_time`, '^[0-2][0-9]:[0-5][0-9]$')
       AND `jobs`.`schedule_tz` IS NOT NULL AND `jobs`.`schedule_interval_minutes` IS NULL AND `jobs`.`schedule_cron` IS NULL)
    OR (`jobs`.`schedule_kind` = 'cron' AND `jobs`.`schedule_cron` IS NOT NULL
       AND `jobs`.`schedule_tz` IS NOT NULL AND `jobs`.`schedule_interval_minutes` IS NULL AND `jobs`.`schedule_time` IS NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE `login_attempts` (
	`id` int AUTO_INCREMENT NOT NULL,
	`ip` varchar(64) NOT NULL,
	`username` varchar(64),
	`success` boolean NOT NULL,
	`attempted_at` datetime(3) NOT NULL,
	CONSTRAINT `login_attempts_id` PRIMARY KEY(`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE `mirrors` (
	`id` int AUTO_INCREMENT NOT NULL,
	`repository_id` int NOT NULL,
	`path` varchar(255) NOT NULL,
	`status` varchar(16) NOT NULL DEFAULT 'ok',
	`last_fetch_at` datetime(3),
	`last_fsck_at` datetime(3),
	`last_used_at` datetime(3) NOT NULL,
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `mirrors_id` PRIMARY KEY(`id`),
	CONSTRAINT `mirrors_repository_id_unique` UNIQUE(`repository_id`),
	CONSTRAINT `mirrors_path_unique` UNIQUE(`path`),
	CONSTRAINT `mirrors_status` CHECK(`mirrors`.`status` IN ('ok', 'corrupt'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE `owner` (
	`id` int NOT NULL,
	`username` varchar(64) NOT NULL,
	`password_hash` varchar(255) NOT NULL,
	`password_changed_at` datetime(3) NOT NULL,
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `owner_id` PRIMARY KEY(`id`),
	CONSTRAINT `owner_single_row` CHECK(`owner`.`id` = 1),
	CONSTRAINT `owner_username_len` CHECK(CHAR_LENGTH(`owner`.`username`) BETWEEN 1 AND 64)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE `repositories` (
	`id` int AUTO_INCREMENT NOT NULL,
	`provider` varchar(16) NOT NULL DEFAULT 'github',
	`github_id` int,
	`location` varchar(4096),
	`location_hash` char(64) GENERATED ALWAYS AS (SHA2(location, 256)) STORED,
	`owner_login` varchar(100) NOT NULL,
	`name` varchar(255) NOT NULL,
	`owner_type` varchar(16),
	`visibility` varchar(16),
	`default_branch` varchar(255),
	`archived` boolean NOT NULL DEFAULT false,
	`last_refreshed_at` datetime(3) NOT NULL,
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `repositories_id` PRIMARY KEY(`id`),
	CONSTRAINT `repositories_provider_github_id_uq` UNIQUE(`provider`,`github_id`),
	CONSTRAINT `repositories_provider_location_uq` UNIQUE(`provider`,`location_hash`),
	CONSTRAINT `repositories_provider` CHECK(`repositories`.`provider` IN ('github', 'local', 'git')),
	CONSTRAINT `repositories_shape` CHECK(
    (`repositories`.`provider` = 'github' AND `repositories`.`github_id` IS NOT NULL AND `repositories`.`owner_type` IS NOT NULL
       AND `repositories`.`visibility` IS NOT NULL AND `repositories`.`location` IS NULL)
    OR (`repositories`.`provider` IN ('local', 'git') AND `repositories`.`location` IS NOT NULL AND `repositories`.`github_id` IS NULL)),
	CONSTRAINT `repositories_owner_type` CHECK(`repositories`.`owner_type` IS NULL OR `repositories`.`owner_type` IN ('User', 'Organization')),
	CONSTRAINT `repositories_visibility` CHECK(`repositories`.`visibility` IS NULL OR `repositories`.`visibility` IN ('public', 'private', 'internal'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE `run_branch_results` (
	`id` int AUTO_INCREMENT NOT NULL,
	`run_id` int NOT NULL,
	`source_branch` varchar(255) NOT NULL,
	`destination_branch` varchar(255) NOT NULL,
	`action` varchar(32) NOT NULL,
	`attention_reason` varchar(32),
	`src_tip` varchar(64),
	`old_dst_tip` varchar(64),
	`new_dst_tip` varchar(64),
	`commits_added` int,
	`verified` boolean NOT NULL DEFAULT false,
	`lfs_detected` boolean NOT NULL DEFAULT false,
	`submodules_detected` boolean NOT NULL DEFAULT false,
	`error_category` varchar(32),
	`error_message` text,
	CONSTRAINT `run_branch_results_id` PRIMARY KEY(`id`),
	CONSTRAINT `run_branch_results_run_dst_uq` UNIQUE(`run_id`,`destination_branch`),
	CONSTRAINT `rbr_action` CHECK(`run_branch_results`.`action` IN ('create', 'noop', 'fast-forward', 'needs-attention', 'error')),
	CONSTRAINT `rbr_attention_reason` CHECK((`run_branch_results`.`action` = 'needs-attention') = (`run_branch_results`.`attention_reason` IS NOT NULL)),
	CONSTRAINT `rbr_src_tip` CHECK(`run_branch_results`.`src_tip` IS NULL OR CHAR_LENGTH(`run_branch_results`.`src_tip`) IN (40, 64)),
	CONSTRAINT `rbr_old_dst_tip` CHECK(`run_branch_results`.`old_dst_tip` IS NULL OR CHAR_LENGTH(`run_branch_results`.`old_dst_tip`) IN (40, 64)),
	CONSTRAINT `rbr_new_dst_tip` CHECK(`run_branch_results`.`new_dst_tip` IS NULL OR CHAR_LENGTH(`run_branch_results`.`new_dst_tip`) IN (40, 64)),
	CONSTRAINT `rbr_commits_added` CHECK(`run_branch_results`.`commits_added` IS NULL OR `run_branch_results`.`commits_added` >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE `run_steps` (
	`id` int AUTO_INCREMENT NOT NULL,
	`run_id` int NOT NULL,
	`seq` int NOT NULL,
	`at` datetime(3) NOT NULL,
	`level` varchar(8) NOT NULL,
	`message` text NOT NULL,
	CONSTRAINT `run_steps_id` PRIMARY KEY(`id`),
	CONSTRAINT `run_steps_run_seq_uq` UNIQUE(`run_id`,`seq`),
	CONSTRAINT `run_steps_level` CHECK(`run_steps`.`level` IN ('info', 'warn', 'error')),
	CONSTRAINT `run_steps_message_len` CHECK(CHAR_LENGTH(`run_steps`.`message`) <= 4000)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE `runs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`job_id` int NOT NULL,
	`source_repository_id` int NOT NULL,
	`attempt` int NOT NULL DEFAULT 1,
	`previous_run_id` int,
	`trigger` varchar(16) NOT NULL,
	`state` varchar(32) NOT NULL,
	`not_before` datetime(3) NOT NULL,
	`queued_at` datetime(3) NOT NULL,
	`started_at` datetime(3),
	`finished_at` datetime(3),
	`worker_id` varchar(100),
	`error_category` varchar(32),
	`error_message` text,
	`branches_total` int,
	`branches_changed` int,
	`commits_added` int,
	`active_job_id` int GENERATED ALWAYS AS ((IF(state IN ('queued', 'running'), job_id, NULL))) VIRTUAL,
	`running_source_id` int GENERATED ALWAYS AS ((IF(state = 'running', source_repository_id, NULL))) VIRTUAL,
	CONSTRAINT `runs_id` PRIMARY KEY(`id`),
	CONSTRAINT `runs_one_active_per_job_uq` UNIQUE(`active_job_id`),
	CONSTRAINT `runs_one_running_per_source_uq` UNIQUE(`running_source_id`),
	CONSTRAINT `runs_state` CHECK(`runs`.`state` IN ('queued', 'running', 'succeeded', 'succeeded_with_warnings', 'needs_attention', 'failed', 'retrying', 'interrupted', 'cancelled')),
	CONSTRAINT `runs_trigger` CHECK(`runs`.`trigger` IN ('scheduled', 'catch_up', 'manual', 'retry', 'recovery', 'change')),
	CONSTRAINT `runs_attempt_range` CHECK(`runs`.`attempt` BETWEEN 1 AND 10),
	CONSTRAINT `runs_queued_shape` CHECK(`runs`.`state` <> 'queued' OR (`runs`.`started_at` IS NULL AND `runs`.`finished_at` IS NULL)),
	CONSTRAINT `runs_running_shape` CHECK(`runs`.`state` <> 'running' OR (`runs`.`started_at` IS NOT NULL AND `runs`.`finished_at` IS NULL)),
	CONSTRAINT `runs_finished_shape` CHECK(`runs`.`state` IN ('queued', 'running', 'cancelled') OR `runs`.`finished_at` IS NOT NULL)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`token_hash` char(64) NOT NULL,
	`created_at` datetime(3) NOT NULL,
	`last_seen_at` datetime(3) NOT NULL,
	`idle_expires_at` datetime(3) NOT NULL,
	`absolute_expires_at` datetime(3) NOT NULL,
	`ip` varchar(64),
	`user_agent` varchar(512),
	CONSTRAINT `sessions_id` PRIMARY KEY(`id`),
	CONSTRAINT `sessions_token_hash_unique` UNIQUE(`token_hash`),
	CONSTRAINT `sessions_token_hash_len` CHECK(CHAR_LENGTH(`sessions`.`token_hash`) = 64)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE `settings` (
	`key` varchar(64) NOT NULL,
	`value_json` text NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `settings_key` PRIMARY KEY(`key`),
	CONSTRAINT `settings_value_json` CHECK(JSON_VALID(`settings`.`value_json`))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE `worker_heartbeats` (
	`worker_id` varchar(100) NOT NULL,
	`started_at` datetime(3) NOT NULL,
	`last_beat_at` datetime(3) NOT NULL,
	`version` varchar(32) NOT NULL,
	CONSTRAINT `worker_heartbeats_worker_id` PRIMARY KEY(`worker_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
ALTER TABLE `branch_mappings` ADD CONSTRAINT `branch_mappings_job_id_jobs_id_fk` FOREIGN KEY (`job_id`) REFERENCES `jobs`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `jobs` ADD CONSTRAINT `jobs_source_repository_id_repositories_id_fk` FOREIGN KEY (`source_repository_id`) REFERENCES `repositories`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `jobs` ADD CONSTRAINT `jobs_source_credential_id_credentials_id_fk` FOREIGN KEY (`source_credential_id`) REFERENCES `credentials`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `jobs` ADD CONSTRAINT `jobs_destination_repository_id_repositories_id_fk` FOREIGN KEY (`destination_repository_id`) REFERENCES `repositories`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `jobs` ADD CONSTRAINT `jobs_destination_credential_id_credentials_id_fk` FOREIGN KEY (`destination_credential_id`) REFERENCES `credentials`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `mirrors` ADD CONSTRAINT `mirrors_repository_id_repositories_id_fk` FOREIGN KEY (`repository_id`) REFERENCES `repositories`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `run_branch_results` ADD CONSTRAINT `run_branch_results_run_id_runs_id_fk` FOREIGN KEY (`run_id`) REFERENCES `runs`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `run_steps` ADD CONSTRAINT `run_steps_run_id_runs_id_fk` FOREIGN KEY (`run_id`) REFERENCES `runs`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `runs` ADD CONSTRAINT `runs_job_id_jobs_id_fk` FOREIGN KEY (`job_id`) REFERENCES `jobs`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `runs` ADD CONSTRAINT `runs_source_repository_id_repositories_id_fk` FOREIGN KEY (`source_repository_id`) REFERENCES `repositories`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `runs` ADD CONSTRAINT `runs_previous_run_id_runs_id_fk` FOREIGN KEY (`previous_run_id`) REFERENCES `runs`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `audit_log_at_idx` ON `audit_log` (`at`);--> statement-breakpoint
CREATE INDEX `credentials_expires_idx` ON `credentials` (`expires_at`);--> statement-breakpoint
CREATE INDEX `jobs_due_idx` ON `jobs` (`enabled`,`next_run_at`);--> statement-breakpoint
CREATE INDEX `jobs_source_repo_idx` ON `jobs` (`source_repository_id`);--> statement-breakpoint
CREATE INDEX `jobs_destination_repo_idx` ON `jobs` (`destination_repository_id`);--> statement-breakpoint
CREATE INDEX `jobs_source_cred_idx` ON `jobs` (`source_credential_id`);--> statement-breakpoint
CREATE INDEX `jobs_destination_cred_idx` ON `jobs` (`destination_credential_id`);--> statement-breakpoint
CREATE INDEX `login_attempts_ip_time_idx` ON `login_attempts` (`ip`,`attempted_at`);--> statement-breakpoint
CREATE INDEX `runs_claimable_idx` ON `runs` (`state`,`not_before`,`id`);--> statement-breakpoint
CREATE INDEX `runs_job_history_idx` ON `runs` (`job_id`,`queued_at`);--> statement-breakpoint
CREATE INDEX `runs_job_success_idx` ON `runs` (`job_id`,`state`,`finished_at`);--> statement-breakpoint
CREATE INDEX `runs_finished_idx` ON `runs` (`finished_at`);--> statement-breakpoint
CREATE INDEX `sessions_absolute_expires_idx` ON `sessions` (`absolute_expires_at`);