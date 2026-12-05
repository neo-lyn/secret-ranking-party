-- 파티 상태 전체를 JSON 한 덩어리로 저장합니다. revision으로 동시 수정 충돌을 막아요.
CREATE TABLE `parties` (
	`code` text PRIMARY KEY NOT NULL,
	`state` text NOT NULL,
	`revision` integer DEFAULT 0 NOT NULL,
	`expires_at` integer NOT NULL
);

-- 같은 IP의 반복 시도(파티 만들기, 틀린 개인 코드·방 비밀번호) 횟수. 15분 단위로 세고, 지나면 지워요.
CREATE TABLE `rate_limits` (
	`id` text PRIMARY KEY NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`expires_at` integer DEFAULT 0 NOT NULL
);

-- 만료 삭제가 표 전체를 훑지 않도록 만료 시각에 인덱스를 둬요.
CREATE INDEX `parties_expires_at` ON `parties` (`expires_at`);
CREATE INDEX `rate_limits_expires_at` ON `rate_limits` (`expires_at`);
