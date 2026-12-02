-- DropIndex
DROP INDEX `Booking_manageTokenHash_key` ON `Booking`;

-- AlterTable
ALTER TABLE `Booking` DROP COLUMN `manageTokenHash`;

-- CreateTable
CREATE TABLE `ManageToken` (
    `hash` CHAR(64) NOT NULL,
    `bookingId` CHAR(36) NOT NULL,

    INDEX `ManageToken_bookingId_idx`(`bookingId`),
    PRIMARY KEY (`hash`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `ManageToken` ADD CONSTRAINT `ManageToken_bookingId_fkey` FOREIGN KEY (`bookingId`) REFERENCES `Booking`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

