-- AlterTable
ALTER TABLE `Booking` ADD COLUMN `slotChosenAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3);

-- AlterTable
ALTER TABLE `Payment` ADD COLUMN `checkedAt` DATETIME(3) NULL;

-- AlterTable
ALTER TABLE `PaymentEvent` ADD COLUMN `nextAttempt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3);

-- CreateTable
CREATE TABLE `RateCounter` (
    `key` CHAR(64) NOT NULL,
    `count` INTEGER NOT NULL,
    `expiresAt` DATETIME(3) NOT NULL,

    INDEX `RateCounter_expiresAt_idx`(`expiresAt`),
    PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

