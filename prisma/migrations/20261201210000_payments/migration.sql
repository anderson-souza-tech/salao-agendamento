-- AlterTable
ALTER TABLE `Payment` ADD COLUMN `checkoutUrl` TEXT NULL;

-- AlterTable
ALTER TABLE `PaymentEvent` ADD COLUMN `attempts` INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE `Alert` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `dedupeKey` VARCHAR(191) NOT NULL,
    `kind` VARCHAR(40) NOT NULL,
    `details` JSON NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `resolvedAt` DATETIME(3) NULL,

    UNIQUE INDEX `Alert_dedupeKey_key`(`dedupeKey`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE UNIQUE INDEX `Payment_bookingId_key` ON `Payment`(`bookingId`);

